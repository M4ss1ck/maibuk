import type { FrameZoom, ReadingPosition } from "./types";

export interface FlowPositionGeometry {
  index: number;
  pageIndex: number;
  pages: number;
}

export interface FramePositionMessage {
  kind: "position";
  position: ReadingPosition;
  progress: { fraction: number } | { page: number; pageCount: number };
  words?: number;
}

export interface FramePositionDeps {
  post(message: unknown): void;
  debounceMs: number;
  hasDocument(): boolean;
  flowing(): boolean;
  flow(): FlowPositionGeometry | null;
  flowCfi(): string | null;
  sections(): number | null;
  pageIndex(): number;
  zoom(): FrameZoom;
  pdfPageCount(): number | null;
  sectionWords(index: number): number | null;
  pageWords(index: number): number | null;
}

export interface FramePosition {
  schedule(): void;
  flush(): void;
  message(): FramePositionMessage;
  stop(): void;
  begin(): void;
  reset(): void;
}

type Shown =
  | { flowing: true; index: number; pageIndex: number; pages: number }
  | { flowing: false; page: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function flowPageFraction(flow: FlowPositionGeometry | null | undefined): number {
  if (!flow || flow.pages <= 1) return 0;
  return flow.pageIndex / flow.pages;
}

export function flowFraction(
  flow: FlowPositionGeometry | null | undefined,
  sections: number | null | undefined
): number {
  if (!flow || sections == null) return 0;
  const total = Math.max(1, sections);
  return clamp((flow.index + flowPageFraction(flow)) / total, 0, 1);
}

export function createPosition(deps: FramePositionDeps): FramePosition {
  let timer = 0;
  let dirty = false;
  let shown: Shown | null = null;

  function current(): Shown | null {
    if (!deps.hasDocument()) return null;
    const flow = deps.flow();
    if (deps.flowing()) {
      return flow
        ? { flowing: true, index: flow.index, pageIndex: flow.pageIndex, pages: flow.pages }
        : null;
    }
    return { flowing: false, page: deps.pageIndex() };
  }

  function same(a: Shown, b: Shown): boolean {
    if (a.flowing && b.flowing) return a.index === b.index && a.pageIndex === b.pageIndex;
    return !a.flowing && !b.flowing && a.page === b.page;
  }

  function wordsOn(page: Shown): number | null {
    if (!page.flowing) return deps.pageWords(page.page);
    const words = deps.sectionWords(page.index);
    return words === null ? null : words / Math.max(1, page.pages);
  }

  function message(): FramePositionMessage {
    const flow = deps.flow();
    if (deps.flowing() && flow) {
      const cfi = deps.flowCfi();
      return {
        kind: "position",
        position: cfi
          ? { kind: "cfi", cfi }
          : { kind: "section", index: flow.index, fraction: flowPageFraction(flow) },
        progress: { fraction: flowFraction(flow, deps.sections()) },
      };
    }
    const page = deps.pageIndex();
    const zoom = deps.zoom();
    const sections = deps.sections();
    return {
      kind: "position",
      position: {
        kind: "page",
        page,
        zoom: typeof zoom === "number" ? Math.round(zoom * 1000) / 1000 : zoom,
      },
      progress: {
        page: page + 1,
        pageCount: sections != null ? sections : (deps.pdfPageCount() ?? 0),
      },
    };
  }

  function schedule(): void {
    if (!deps.hasDocument()) return;
    dirty = true;
    clearTimeout(timer);
    timer = window.setTimeout(flush, deps.debounceMs);
  }

  function flush(): void {
    if (!dirty || !deps.hasDocument()) return;
    dirty = false;
    clearTimeout(timer);
    const report = message();
    const now = current();
    const words = shown && now && !same(shown, now) ? wordsOn(shown) : null;
    if (now) shown = now;
    deps.post(words === null ? report : { ...report, words });
  }

  function stop(): void {
    clearTimeout(timer);
  }

  function begin(): void {
    shown = current();
  }

  function reset(): void {
    shown = null;
  }

  return { schedule, flush, message, stop, begin, reset };
}
