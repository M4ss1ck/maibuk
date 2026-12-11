import { unpaintHighlights } from "./highlights";
import { hooks } from "./hooks";
import { shownWords } from "./reading-time";
import type {
  CodeViewSource,
  CustomStyleResult,
  FrameZoom,
  ReaderSettings,
  ReadingPosition,
} from "./types";
import { WIDE_MIN_WIDTH } from "./use-layout-mode";

export const FLOW_GAP = 40;

export interface FlowSection {
  id?: string;
  cfi?: string;
  createDocument(): Promise<Document>;
}

export type FlowAnchor = (doc: Document) => Range | null;

export interface FlowResolvedCfi {
  index: number;
  anchor?: FlowAnchor | null;
}

export interface FlowDocument {
  sections: FlowSection[];
  rendition?: { layout?: string };
  resolveCFI?(cfi: string): FlowResolvedCfi | null | undefined;
}

export interface FlowFoliate {
  CFI?: {
    fake: { fromIndex(index: number): string };
    fromRange(range: Range): string;
    joinIndir(base: string, cfi: string): string;
  } | null;
}

export interface FlowSanitizer {
  sanitizeDocument(doc: Document, purify: unknown): void;
  resolvePath(base: string, reference: string): string | null;
  rewriteDocument(
    doc: Document,
    options: {
      base: string;
      assetUrl(path: string, type: string): Promise<string | null>;
      assetText(name: string): Promise<string | null>;
    }
  ): Promise<void>;
  readingCss(settings: ReaderSettings, base?: number, family?: string | null): string;
  customStyle(source: string): CustomStyleResult;
  LINE_WIDTHS: Record<string, string>;
}

export interface FlowContainer {
  readonly clientWidth: number;
  readonly clientHeight: number;
  textContent: string | null;
  hidden: boolean;
  style: { width: string; height: string };
  append(node: Node): void;
}

export interface FlowState {
  index: number;
  pageIndex: number;
  pages: number;
  doc: Document;
  body: HTMLElement;
  host: HTMLElement;
  shadow: ShadowRoot;
  columns: HTMLElement;
  content: HTMLElement;
  pageWidth: number;
  height: number;
  gap: number;
  sectionCfi: string | null;
}

export interface FlowStart {
  index: number;
  page: number;
  anchor?: FlowAnchor;
}

export interface FrameFlowDeps {
  stage(): FlowContainer;
  viewer(): FlowContainer;
  document(): FlowDocument | null;
  foliate(): FlowFoliate | null;
  format(): string;
  settings(): ReaderSettings;
  fontFamily?(): string | null;
  saveSettings(settings: ReaderSettings): void;
  sanitizer: FlowSanitizer;
  purify(): unknown;
  archive: {
    revoke(): void;
    assetUrl(path: string, type: string): Promise<string | null>;
    text(name: string): Promise<string | null>;
  };
  hasDocument(): boolean;
  flowing(): boolean;
  destroyed(): boolean;
  generation(): number;
  beginGeneration(): number;
  pageIndex(): number;
  zoom(): FrameZoom;
  setScale(scale: number): void;
  updateIndicator(): void;
  updateFindStatus(): void;
  highlightFlow(): void;
  schedulePosition(): void;
  showZoom(percent: number): void;
}

export interface FrameFlow {
  state(): FlowState | null;
  loadFlowSection(index: number, targetPage?: number, anchor?: FlowAnchor | null): Promise<void>;
  applyFlowPage(page: number): void;
  nextFlowPage(): void;
  previousFlowPage(): void;
  goToFlowSection(index: number, anchor?: FlowAnchor | null): Promise<void>;
  flowCfi(): string | null;
  rangeForFlowPage(): Range | null;
  pageForDocRange(range: Range): number;
  pageForCharOffset(doc: Document, offset: number): number;
  flowStart(saved: ReadingPosition | null): FlowStart;
  repaginateFlow(cfi: string | null, sectionIndex: number, page: number): Promise<void>;
  stepFontSize(delta: number): void;
  renderFixedPage(): Promise<void>;
  codeSource(): Promise<CodeViewSource | null>;
  sectionWords(index: number): number | null;
  reset(): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function textNodes(root: ParentNode): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if ((node.nodeValue || "").trim() !== "") nodes.push(node);
  }
  return nodes;
}

export function textLength(nodes: Text[]): number {
  let total = 0;
  for (const node of nodes) total += (node.nodeValue || "").length;
  return total;
}

export function flowPageCountForWidth(scrollWidth: number, pageWidth: number, gap: number): number {
  const scroll = scrollWidth || 0;
  if (scroll <= pageWidth) return 1;
  return Math.max(1, Math.round((scroll + gap) / (pageWidth + gap)));
}

export function rangeForCharOffset(doc: Document, body: HTMLElement, offset: number): Range | null {
  const nodes = textNodes(body);
  let remaining = Math.max(0, offset);
  for (const node of nodes) {
    const length = (node.nodeValue || "").length;
    if (remaining <= length) {
      const range = doc.createRange();
      range.setStart(node, Math.min(length, remaining));
      range.collapse(true);
      return range;
    }
    remaining -= length;
  }
  if (nodes.length === 0) return null;
  const range = doc.createRange();
  const last = nodes[nodes.length - 1];
  range.setStart(last, (last.nodeValue || "").length);
  range.collapse(true);
  return range;
}

export function createFlow(deps: FrameFlowDeps): FrameFlow {
  let flow: FlowState | null = null;
  const sectionWordCounts: Map<number, number> = new Map();

  function fixedViewport(doc: Document): { width: number; height: number } {
    const meta = doc.querySelector('meta[name="viewport"]');
    const content = meta ? meta.getAttribute("content") || "" : "";
    const width = /(?:^|,)\s*width\s*=\s*([\d.]+)/i.exec(content);
    const height = /(?:^|,)\s*height\s*=\s*([\d.]+)/i.exec(content);
    return {
      width: width ? Math.max(1, Number.parseFloat(width[1])) : 1200,
      height: height ? Math.max(1, Number.parseFloat(height[1])) : 1600,
    };
  }

  async function renderSection(section: FlowSection, options?: { fixed?: boolean }) {
    const doc = await section.createDocument();
    const viewport = fixedViewport(doc);
    deps.sanitizer.sanitizeDocument(doc, deps.purify());
    await deps.sanitizer.rewriteDocument(doc, {
      base: typeof section.id === "string" ? section.id : "",
      assetUrl: deps.archive.assetUrl,
      assetText: deps.archive.text,
    });
    const body = doc.body || doc.querySelector("body") || doc.documentElement;

    const host = document.createElement("div");
    host.className = "reader-document";
    const owner = deps.document();
    host.dataset.section = String(owner && owner.sections ? owner.sections.indexOf(section) : 0);
    const shadow = host.attachShadow({ mode: "open" });
    const fixed = Boolean(options && options.fixed);
    const settings = deps.settings();
    const style = document.createElement("style");
    style.textContent = deps.sanitizer.readingCss(
      settings,
      fixed ? undefined : textBase(),
      deps.fontFamily?.() ?? null
    );
    if (fixed) {
      style.textContent +=
        "\n:host { display: block; width: 100%; height: 100%; overflow: hidden; }" +
        "\n.reader-flow { max-width: none; width: 100%; height: 100%; margin: 0; }";
    }
    shadow.append(style);
    const custom = fixed ? "" : deps.sanitizer.customStyle(settings.customStyle ?? "").css;
    if (custom) {
      const element = document.createElement("style");
      element.dataset.customStyle = "";
      element.textContent = custom;
      shadow.append(element);
    }
    const publisher = fixed || settings.publisherStyles !== false;
    if (publisher) {
      for (const element of Array.from(doc.querySelectorAll("style")) as HTMLElement[]) {
        const clone = element.cloneNode(true) as HTMLElement;
        clone.dataset.publisher = "";
        shadow.append(clone);
      }
    }

    const content = document.createElement("div");
    content.className = "reader-flow";
    for (const child of Array.from(body.childNodes) as ChildNode[])
      content.append(child.cloneNode(true));
    if (!publisher) {
      for (const element of Array.from(content.querySelectorAll("[style]")))
        element.removeAttribute("style");
    }
    shadow.append(content);
    return { doc, body, host, shadow, content, viewport };
  }

  function textBase(): number {
    return window.innerWidth < WIDE_MIN_WIDTH ? 19 : 20;
  }

  function flowGeometry() {
    const settings = deps.settings();
    const viewer = deps.viewer();
    const margins = typeof settings.margins === "number" ? settings.margins : 24;
    const availableWidth =
      ((hooks && typeof hooks.viewportWidth === "number" ? hooks.viewportWidth : 0) ||
        (viewer.clientWidth > 32 ? viewer.clientWidth : 848)) -
      2 * margins;
    const availableHeight =
      (hooks && typeof hooks.viewportHeight === "number" ? hooks.viewportHeight : 0) ||
      (viewer.clientHeight > 32 ? viewer.clientHeight - 32 : 600);
    const em = Number.parseFloat(deps.sanitizer.LINE_WIDTHS[settings.lineWidth]) || 38;
    const scale = Math.max(0.6, Math.min(2, settings.fontSize / 100));
    const lineWidth = 16 * scale * em;
    return {
      width: Math.max(200, Math.min(availableWidth, lineWidth)),
      height: Math.max(200, availableHeight),
    };
  }

  function flowPageCount(columns: HTMLElement, pageWidth: number, sectionIndex: number): number {
    if (hooks && typeof hooks.measureFlow === "function") {
      return Math.max(1, Math.floor(hooks.measureFlow({ columns, pageWidth, sectionIndex })));
    }
    return flowPageCountForWidth(columns.scrollWidth, pageWidth, FLOW_GAP);
  }

  async function loadFlowSection(
    index: number,
    targetPage?: number,
    anchor?: FlowAnchor | null
  ): Promise<void> {
    const owner = deps.document();
    if (!owner) return;
    const section = owner.sections[index];
    if (!section) return;
    const generation = deps.beginGeneration();
    deps.archive.revoke();
    const geometry = flowGeometry();
    const stale = () => deps.destroyed() || generation !== deps.generation();
    let rendered: Awaited<ReturnType<typeof renderSection>>;
    try {
      rendered = await renderSection(section);
    } catch (error) {
      if (stale()) return;
      throw error;
    }
    if (stale()) return;

    const columns = document.createElement("div");
    columns.className = "reader-columns";
    columns.style.columnWidth = `${geometry.width}px`;
    columns.style.width = `${geometry.width}px`;
    columns.style.height = `${geometry.height}px`;
    columns.style.columnGap = `${FLOW_GAP}px`;
    columns.append(rendered.content);
    const viewport = document.createElement("div");
    viewport.className = "reader-viewport";
    viewport.style.width = `${geometry.width}px`;
    viewport.style.height = `${geometry.height}px`;
    viewport.style.overflow = "hidden";
    viewport.append(columns);
    rendered.shadow.append(viewport);

    const stage = deps.stage();
    stage.textContent = "";
    stage.style.width = `${geometry.width}px`;
    stage.style.height = `${geometry.height}px`;
    stage.hidden = false;
    stage.append(rendered.host);

    const pages = flowPageCount(columns, geometry.width, index);
    if (!sectionWordCounts.has(index)) sectionWordCounts.set(index, shownWords(rendered.content));
    flow = {
      index,
      pageIndex: 0,
      pages,
      doc: rendered.doc,
      body: rendered.body,
      host: rendered.host,
      shadow: rendered.shadow,
      columns,
      content: rendered.content,
      pageWidth: geometry.width,
      height: geometry.height,
      gap: FLOW_GAP,
      sectionCfi: typeof section.cfi === "string" ? section.cfi : null,
    };

    let page = typeof targetPage === "number" ? targetPage : 0;
    if (anchor) {
      try {
        const range = anchor(rendered.doc);
        if (range) page = pageForDocRange(range);
      } catch {}
    }
    applyFlowPage(page);
    deps.updateIndicator();
    deps.schedulePosition();
    deps.highlightFlow();
  }

  function applyFlowPage(page: number): void {
    if (!flow) return;
    flow.pageIndex = clamp(Math.floor(page), 0, Math.max(0, flow.pages - 1));
    flow.columns.style.transform = `translateX(-${flow.pageIndex * (flow.pageWidth + flow.gap)}px)`;
    deps.updateIndicator();
    deps.updateFindStatus();
  }

  function nextFlowPage(): void {
    if (!flow) return;
    if (flow.pageIndex + 1 < flow.pages) {
      applyFlowPage(flow.pageIndex + 1);
      deps.schedulePosition();
      return;
    }
    const owner = deps.document();
    if (owner && flow.index + 1 < owner.sections.length) {
      void loadFlowSection(flow.index + 1, 0);
      deps.schedulePosition();
    }
  }

  function previousFlowPage(): void {
    if (!flow) return;
    if (flow.pageIndex > 0) {
      applyFlowPage(flow.pageIndex - 1);
      deps.schedulePosition();
      return;
    }
    if (flow.index > 0) {
      void loadFlowSection(flow.index - 1, Number.MAX_SAFE_INTEGER);
      deps.schedulePosition();
    }
  }

  async function goToFlowSection(index: number, anchor?: FlowAnchor | null): Promise<void> {
    if (!flow || flow.index !== index) {
      await loadFlowSection(index, 0, anchor || null);
      return;
    }
    if (anchor) {
      try {
        const range = anchor(flow.doc);
        if (range) applyFlowPage(pageForDocRange(range));
      } catch {}
    } else {
      applyFlowPage(0);
    }
    deps.schedulePosition();
  }

  function flowCfi(): string | null {
    const foliate = deps.foliate();
    if (!foliate || !flow || deps.format() !== "epub") return null;
    const cfi = foliate.CFI || null;
    const base = flow.sectionCfi || (cfi ? cfi.fake.fromIndex(flow.index) : null);
    if (!base) return null;
    const range = rangeForFlowPage();
    if (!range || !cfi) return base;
    try {
      return cfi.joinIndir(base, cfi.fromRange(range));
    } catch {
      return base;
    }
  }

  function rangeForFlowPage(): Range | null {
    if (!flow) return null;
    const nodes = textNodes(flow.body);
    if (nodes.length === 0) return null;
    const fraction = flow.pages > 1 ? flow.pageIndex / flow.pages : 0;
    return rangeForCharOffset(flow.doc, flow.body, Math.floor(textLength(nodes) * fraction));
  }

  function pageForDocRange(range: Range): number {
    if (!flow) return 0;
    const nodes = textNodes(flow.body);
    const total = textLength(nodes);
    if (total === 0) return 0;
    let offset = 0;
    const start = range.startContainer;
    if (start.nodeType === Node.TEXT_NODE) {
      for (const node of nodes) {
        if (node === start) {
          offset += Math.min(range.startOffset, (node.nodeValue || "").length);
          break;
        }
        offset += (node.nodeValue || "").length;
      }
    }
    return clamp(Math.floor((offset / total) * flow.pages), 0, Math.max(0, flow.pages - 1));
  }

  function pageForCharOffset(doc: Document, offset: number): number {
    if (!flow) return 0;
    const range = rangeForCharOffset(doc, flow.body, offset);
    return range ? pageForDocRange(range) : 0;
  }

  function flowStart(saved: ReadingPosition | null): FlowStart {
    const owner = deps.document();
    if (saved && saved.kind === "cfi" && owner && typeof owner.resolveCFI === "function") {
      try {
        const resolved = owner.resolveCFI(saved.cfi);
        if (resolved && typeof resolved.index === "number" && resolved.index >= 0) {
          return { index: resolved.index, page: 0, anchor: resolved.anchor || undefined };
        }
      } catch {}
    }
    if (saved && saved.kind === "section") {
      const sections = owner ? owner.sections.length : 0;
      return {
        index: clamp(Math.floor(saved.index), 0, Math.max(0, sections - 1)),
        page: 0,
      };
    }
    return { index: 0, page: 0 };
  }

  async function repaginateFlow(
    cfi: string | null,
    sectionIndex: number,
    page: number
  ): Promise<void> {
    const owner = deps.document();
    if (!owner) return;
    let index = typeof sectionIndex === "number" ? sectionIndex : 0;
    let anchor: FlowAnchor | null = null;
    if (cfi && typeof owner.resolveCFI === "function") {
      try {
        const resolved = owner.resolveCFI(cfi);
        if (resolved && typeof resolved.index === "number" && resolved.index >= 0) {
          index = resolved.index;
          anchor = resolved.anchor || null;
        }
      } catch {}
    }
    await loadFlowSection(index, typeof page === "number" ? page : 0, anchor);
  }

  function stepFontSize(delta: number): void {
    if (!deps.hasDocument()) return;
    const settings = deps.settings();
    const next = clamp(Math.round((settings.fontSize + delta) / 10) * 10, 60, 200);
    if (next === settings.fontSize) return;
    deps.saveSettings({ ...settings, fontSize: next });
    if (deps.flowing() && flow) {
      const cfi = flowCfi();
      const index = flow.index;
      const page = flow.pageIndex;
      void repaginateFlow(cfi, index, page);
    } else {
      deps.showZoom(next);
    }
  }

  function fixedScale(width: number, height: number): number {
    const viewer = deps.viewer();
    const availableWidth = viewer.clientWidth > 32 ? viewer.clientWidth - 32 : 800;
    const availableHeight = viewer.clientHeight > 32 ? viewer.clientHeight - 32 : 600;
    const fit = Math.min(availableWidth / width, availableHeight / height);
    const zoom = deps.zoom();
    if (typeof zoom === "number") return clamp(zoom, 0.25, 4);
    if (zoom === "width") return clamp(availableWidth / width, 0.1, 4);
    return clamp(fit, 0.1, 4);
  }

  async function renderFixedPage(): Promise<void> {
    const owner = deps.document();
    if (!owner) return;
    const index = deps.pageIndex();
    const section = owner.sections[index];
    if (!section) return;
    const generation = deps.beginGeneration();
    deps.archive.revoke();
    const rendered = await renderSection(section, { fixed: true });
    if (deps.destroyed() || generation !== deps.generation()) return;
    if (!sectionWordCounts.has(index)) sectionWordCounts.set(index, shownWords(rendered.content));
    const viewport = rendered.viewport || fixedViewport(rendered.doc);
    const scale = fixedScale(viewport.width, viewport.height);
    rendered.host.style.width = `${viewport.width}px`;
    rendered.host.style.height = `${viewport.height}px`;
    rendered.host.style.transform = `scale(${scale})`;
    rendered.host.style.transformOrigin = "top left";

    const stage = deps.stage();
    stage.textContent = "";
    stage.style.width = `${Math.round(viewport.width * scale)}px`;
    stage.style.height = `${Math.round(viewport.height * scale)}px`;
    stage.hidden = false;
    stage.append(rendered.host);
    deps.setScale(scale);
    deps.updateIndicator();
    deps.schedulePosition();
    deps.showZoom(Math.round(scale * 100));
  }

  function reset(): void {
    flow = null;
    sectionWordCounts.clear();
  }

  async function codeSource(): Promise<CodeViewSource | null> {
    const current = flow;
    const section = current ? deps.document()?.sections?.[current.index] : undefined;
    if (!current || !section) return null;
    const path = typeof section.id === "string" ? section.id : "";
    const original = await section.createDocument();
    const raw = path ? await deps.archive.text(path) : null;
    const sheets: string[] = [];
    let stylesPath = "";
    for (const element of Array.from(
      original.querySelectorAll('link[rel~="stylesheet"], style')
    ) as Element[]) {
      if (element.localName === "style") {
        sheets.push((element.textContent ?? "").trim());
        continue;
      }
      const href = element.getAttribute("href");
      const target = href === null ? null : deps.sanitizer.resolvePath(path, href);
      const css = target === null ? null : await deps.archive.text(target);
      if (target === null || css === null) continue;
      if (!stylesPath) stylesPath = target;
      sheets.push(`/* ${target} */\n${css.trim()}`);
    }
    const shown = current.content.cloneNode(true) as HTMLElement;
    for (const hit of Array.from(shown.querySelectorAll(".reader-search-hit")))
      hit.replaceWith(...Array.from(hit.childNodes));
    unpaintHighlights(shown);
    const published = Array.from(
      current.shadow.querySelectorAll("style[data-publisher]"),
      (element) => (element.textContent ?? "").trim()
    );
    return {
      markupPath: path,
      stylesPath: stylesPath || path,
      markupFile: (raw ?? new XMLSerializer().serializeToString(original)).trim(),
      markupShown: shown.outerHTML,
      stylesFile: sheets.filter(Boolean).join("\n\n"),
      stylesShown: published.filter(Boolean).join("\n\n"),
    };
  }

  return {
    state: () => flow,
    loadFlowSection,
    applyFlowPage,
    nextFlowPage,
    previousFlowPage,
    goToFlowSection,
    flowCfi,
    rangeForFlowPage,
    pageForDocRange,
    pageForCharOffset,
    flowStart,
    repaginateFlow,
    stepFontSize,
    renderFixedPage,
    sectionWords: (index) => sectionWordCounts.get(index) ?? null,
    reset,
    codeSource,
  };
}
