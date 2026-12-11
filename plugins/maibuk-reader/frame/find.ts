import { hooks } from "./hooks";

interface PageSearchMatch {
  page: number;
  count: number;
}

interface FlowSearchMatch {
  section: number;
  offset: number;
}

type SearchMatch = PageSearchMatch | FlowSearchMatch;

export interface FindTextItem {
  str?: unknown;
}

export interface FindPdfPage {
  getTextContent(): Promise<{ items: FindTextItem[] }>;
}

export interface FindPdfDocument {
  numPages: number;
  getPage(number: number): Promise<FindPdfPage>;
}

export interface FindSection {
  linear?: string;
  createDocument(): Promise<Document>;
}

export interface FindDocument {
  sections: FindSection[];
}

export interface FindSearchResult {
  range: { startOffset: number };
}

export interface FindFoliate {
  search(
    texts: string[],
    query: string,
    options: { granularity: string; sensitivity: string }
  ): Iterable<FindSearchResult>;
}

export interface FindFlow {
  index: number;
  pageIndex: number;
  pages: number;
  doc: Document;
  shadow: ShadowRoot;
  columns: HTMLElement;
  content: HTMLElement;
  pageWidth: number;
  gap: number;
}

export interface FindRenderedPage {
  textLayer: HTMLElement;
}

export interface FrameFindDeps {
  bar(): HTMLElement | null;
  input(): HTMLInputElement | null;
  status(): HTMLElement | null;
  toggle(): HTMLElement | null;
  nextButton(): HTMLElement | null;
  previousButton(): HTMLElement | null;
  closeButton(): HTMLElement | null;
  t(key: string, values?: Record<string, string | number>): string;
  flowing(): boolean;
  destroyed(): boolean;
  pdf(): FindPdfDocument | null;
  document(): FindDocument | null;
  foliate(): FindFoliate | null;
  flow(): FindFlow | null;
  pages(): Iterable<[number, FindRenderedPage]>;
  stage(): HTMLElement | null;
  textNodes(root: ParentNode): Text[];
  now(): number;
  goToPage(index: number): void;
  loadFlowSection(index: number, page?: number): Promise<void>;
  applyFlowPage(page: number): void;
  pageForCharOffset(doc: Document, offset: number): number;
  schedulePosition(): void;
}

export interface FrameFind {
  open(query?: string): void;
  close(restoreFocus: boolean): void;
  next(backwards: boolean): void;
  updateStatus(): void;
  reset(): void;
  invalidate(): void;
  highlightFlow(): void;
  clearFlowHighlights(): void;
  clearHighlights(): void;
  paintPdfMatches(container: HTMLElement, index: number): void;
  repaintPdfMatches(): void;
  revealPdfMatch(): void;
  bind(): void;
}

export function countMatches(text: string, query: string): number {
  if (query === "") return 0;
  const haystack = text.toLocaleLowerCase();
  const needle = query.toLocaleLowerCase();
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function yieldToLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function createFind(deps: FrameFindDeps): FrameFind {
  const state = {
    query: "",
    matches: [] as SearchMatch[],
    index: -1,
    generation: 0,
    running: false,
  };

  function open(query?: string): void {
    const bar = deps.bar();
    if (!bar) return;
    bar.hidden = false;
    const input = deps.input();
    if (input) {
      input.focus();
      input.select();
      input.value = query ?? state.query;
    }
    if (query !== undefined && query.trim() !== "") {
      nextOrRun(false);
      return;
    }
    updateStatus();
  }

  function close(restoreFocus: boolean): void {
    const bar = deps.bar();
    if (!bar) return;
    bar.hidden = true;
    state.query = "";
    state.matches = [];
    state.index = -1;
    state.generation += 1;
    const status = deps.status();
    if (status) status.textContent = "";
    clearHighlights();
    if (restoreFocus !== false) {
      const toggle = deps.toggle();
      if (toggle) toggle.focus();
    }
  }

  function reset(): void {
    state.query = "";
    state.matches = [];
    state.index = -1;
    state.generation += 1;
    const status = deps.status();
    if (status) status.textContent = "";
  }

  function invalidate(): void {
    state.generation += 1;
  }

  async function runFlowSearch(query: string): Promise<void> {
    const doc = deps.document();
    const foliate = deps.foliate();
    if (!doc || !foliate) return;
    const generation = ++state.generation;
    state.query = query;
    state.matches = [];
    state.index = -1;
    state.running = true;
    const status = deps.status();
    if (status) status.textContent = "";
    let sliceStart = deps.now();
    for (let index = 0; index < doc.sections.length; index += 1) {
      if (generation !== state.generation || deps.destroyed()) return;
      const section = doc.sections[index];
      if (section.linear === "no") continue;
      let text = "";
      try {
        const sectionDoc = await section.createDocument();
        const body =
          sectionDoc.body || sectionDoc.querySelector("body") || sectionDoc.documentElement;
        text = deps
          .textNodes(body)
          .map((node) => node.nodeValue || "")
          .join("");
      } catch {
        text = "";
      }
      for (const result of foliate.search([text], query, {
        granularity: "grapheme",
        sensitivity: "base",
      })) {
        state.matches.push({ section: index, offset: result.range.startOffset });
      }
      if (deps.now() - sliceStart > 16) {
        if (hooks && typeof hooks.onSearchSlice === "function") hooks.onSearchSlice();
        await yieldToLoop();
        sliceStart = deps.now();
      }
    }
    if (generation !== state.generation || deps.destroyed()) return;
    state.running = false;
    if (state.matches.length === 0) {
      const none = deps.status();
      if (none) none.textContent = deps.t("searchNoMatches");
      return;
    }
    state.index = 0;
    updateStatus();
    await showFlowMatch(state.matches[0] as FlowSearchMatch);
  }

  async function showFlowMatch(match: FlowSearchMatch): Promise<void> {
    if (!deps.document()) return;
    const loaded = deps.flow();
    if (!loaded || loaded.index !== match.section) {
      await deps.loadFlowSection(match.section, 0);
    }
    const flow = deps.flow();
    if (flow && flow.index === match.section) {
      deps.applyFlowPage(deps.pageForCharOffset(flow.doc, match.offset));
      highlightFlow();
      revealFlowHit();
      deps.schedulePosition();
    }
  }

  function currentFlowOffset(): number {
    const flow = deps.flow();
    if (!flow || state.index < 0) return -1;
    const match = state.matches[state.index] as FlowSearchMatch | undefined;
    return match && match.section === flow.index ? match.offset : -1;
  }

  function revealFlowHit(): void {
    const flow = deps.flow();
    if (!flow) return;
    const hit = flow.shadow.querySelector(".reader-search-hit.is-current");
    const columns = flow.columns.getBoundingClientRect();
    if (!hit || columns.width === 0) return;
    const column = hit.getBoundingClientRect().left - columns.left;
    const stride = flow.pageWidth + flow.gap;
    const page = clamp(Math.floor(column / stride), 0, Math.max(0, flow.pages - 1));
    if (page !== flow.pageIndex) deps.applyFlowPage(page);
  }

  function stepFlowMatch(backwards: boolean): void {
    if (state.matches.length === 0) return;
    const length = state.matches.length;
    state.index = (state.index + (backwards ? -1 : 1) + length) % length;
    updateStatus();
    void showFlowMatch(state.matches[state.index] as FlowSearchMatch);
  }

  function highlightFlow(): void {
    clearFlowHighlights();
    const flow = deps.flow();
    if (!flow || state.query === "") return;
    const needle = state.query.toLocaleLowerCase();
    const current = currentFlowOffset();
    let base = 0;
    for (const node of deps.textNodes(flow.content)) {
      const text = node.nodeValue || "";
      const haystack = text.toLocaleLowerCase();
      let index = haystack.indexOf(needle);
      if (index === -1) {
        base += text.length;
        continue;
      }
      const fragment = document.createDocumentFragment();
      let last = 0;
      while (index !== -1) {
        fragment.append(text.slice(last, index));
        const mark = document.createElement("mark");
        mark.className =
          base + index === current ? "reader-search-hit is-current" : "reader-search-hit";
        mark.textContent = text.slice(index, index + needle.length);
        fragment.append(mark);
        last = index + needle.length;
        index = haystack.indexOf(needle, last);
      }
      fragment.append(text.slice(last));
      node.parentNode?.replaceChild(fragment, node);
      base += text.length;
    }
  }

  function clearFlowHighlights(): void {
    const flow = deps.flow();
    if (!flow) return;
    for (const hit of Array.from(flow.shadow.querySelectorAll(".reader-search-hit")) as Element[]) {
      const parent = hit.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(hit.textContent || ""), hit);
      parent.normalize();
    }
  }

  function highlightText(container: HTMLElement, query: string, current: number = -1): void {
    if (!query) return;
    const needle = query.toLocaleLowerCase();
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      if (walker.currentNode.nodeValue && walker.currentNode.nodeValue.trim() !== "") {
        nodes.push(walker.currentNode as Text);
      }
    }
    let ordinal = 0;
    for (const node of nodes) {
      const text = node.nodeValue || "";
      const haystack = text.toLocaleLowerCase();
      let index = haystack.indexOf(needle);
      if (index === -1) continue;
      const fragment = document.createDocumentFragment();
      let last = 0;
      while (index !== -1) {
        fragment.append(text.slice(last, index));
        const mark = document.createElement("span");
        mark.className = ordinal === current ? "reader-search-hit is-current" : "reader-search-hit";
        mark.textContent = text.slice(index, index + needle.length);
        fragment.append(mark);
        ordinal += 1;
        last = index + needle.length;
        index = haystack.indexOf(needle, last);
      }
      fragment.append(text.slice(last));
      node.parentNode?.replaceChild(fragment, node);
    }
  }

  function unwrapHits(root: ParentNode): void {
    for (const hit of Array.from(root.querySelectorAll(".reader-search-hit"))) {
      const parent = hit.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(hit.textContent || ""), hit);
      parent.normalize();
    }
  }

  function clearHighlights(): void {
    unwrapHits(document);
    clearFlowHighlights();
  }

  function pdfMatchTotal(): number {
    let total = 0;
    for (const match of state.matches as PageSearchMatch[]) total += match.count;
    return total;
  }

  function pdfMatchAt(index: number): { page: number; ordinal: number } | null {
    let first = 0;
    for (const match of state.matches as PageSearchMatch[]) {
      if (index < first + match.count) return { page: match.page, ordinal: index - first };
      first += match.count;
    }
    return null;
  }

  function paintPdfMatches(container: HTMLElement, index: number): void {
    unwrapHits(container);
    const at = state.index >= 0 ? pdfMatchAt(state.index) : null;
    highlightText(container, state.query, at && at.page === index ? at.ordinal : -1);
  }

  function repaintPdfMatches(): void {
    for (const [index, rendered] of deps.pages()) paintPdfMatches(rendered.textLayer, index);
    revealPdfMatch();
  }

  function revealPdfMatch(): void {
    const stage = deps.stage();
    const hit = stage ? stage.querySelector(".reader-search-hit.is-current") : null;
    if (hit && typeof hit.scrollIntoView === "function") {
      hit.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  async function runSearch(query: string): Promise<void> {
    if (deps.flowing() && deps.document()) {
      await runFlowSearch(query);
      return;
    }
    const pdf = deps.pdf();
    if (!pdf) return;
    const generation = ++state.generation;
    state.query = query;
    state.matches = [];
    state.index = -1;
    state.running = true;
    const status = deps.status();
    if (status) status.textContent = "";
    let sliceStart = performance.now();
    for (let index = 0; index < pdf.numPages; index += 1) {
      if (generation !== state.generation || deps.destroyed()) return;
      const page = await pdf.getPage(index + 1);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => (typeof item.str === "string" ? item.str : ""))
        .join(" ");
      const count = countMatches(text, query);
      if (count > 0) state.matches.push({ page: index, count });
      if (performance.now() - sliceStart > 16) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        sliceStart = performance.now();
      }
    }
    if (generation !== state.generation || deps.destroyed()) return;
    state.running = false;
    if (state.matches.length === 0) {
      const none = deps.status();
      if (none) none.textContent = deps.t("searchNoMatches");
      return;
    }
    state.index = 0;
    updateStatus();
    deps.goToPage((state.matches[0] as PageSearchMatch).page);
    repaintPdfMatches();
  }

  function nextOrRun(backwards: boolean): void {
    const input = deps.input();
    const query = input ? input.value.trim() : "";
    if (query === "") {
      const status = deps.status();
      if (status) status.textContent = "";
      return;
    }
    if (query !== state.query || state.matches.length === 0) {
      void runSearch(query);
      return;
    }
    stepMatch(backwards);
  }

  function stepMatch(backwards: boolean): void {
    if (state.matches.length === 0) return;
    if (deps.flowing()) {
      stepFlowMatch(backwards);
      return;
    }
    const length = pdfMatchTotal();
    if (length === 0) return;
    state.index = (state.index + (backwards ? -1 : 1) + length) % length;
    updateStatus();
    const at = pdfMatchAt(state.index);
    if (at) deps.goToPage(at.page);
    repaintPdfMatches();
  }

  function updateStatus(): void {
    const status = deps.status();
    const bar = deps.bar();
    if (!status || !bar || bar.hidden) return;
    if (state.matches.length === 0) {
      if (state.query === "" && status.textContent === deps.t("searchNoMatches")) {
        status.textContent = "";
      }
      return;
    }
    if (state.index < 0) return;
    if (deps.flowing()) {
      status.textContent = deps.t("searchMatches", {
        current: state.index + 1,
        total: state.matches.length,
      });
      return;
    }
    status.textContent = deps.t("searchMatches", {
      current: state.index + 1,
      total: pdfMatchTotal(),
    });
  }

  function bind(): void {
    const previous = deps.previousButton();
    if (previous) previous.addEventListener("click", () => nextOrRun(true));
    const nextButton = deps.nextButton();
    if (nextButton) nextButton.addEventListener("click", () => nextOrRun(false));
    const closeButton = deps.closeButton();
    if (closeButton) closeButton.addEventListener("click", () => close(true));
    const input = deps.input();
    if (!input) return;
    input.addEventListener("keydown", (event: KeyboardEvent) => {
      // deprecated-api: Safari's IME-commit Enter has isComposing false; keyCode 229 is its only tell.
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") {
        event.preventDefault();
        nextOrRun(event.shiftKey);
      }
    });
    input.addEventListener("input", () => {
      if (input.value.trim() !== state.query) {
        state.matches = [];
        state.index = -1;
        state.generation += 1;
        const status = deps.status();
        if (status) status.textContent = "";
      }
    });
  }

  return {
    open,
    close,
    next: nextOrRun,
    updateStatus,
    reset,
    invalidate,
    highlightFlow,
    clearFlowHighlights,
    clearHighlights,
    paintPdfMatches,
    repaintPdfMatches,
    revealPdfMatch,
    bind,
  };
}
