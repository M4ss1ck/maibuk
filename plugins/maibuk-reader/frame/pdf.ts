import type { OutlineItem } from "./contents";
import { hooks } from "./hooks";
import { countWords } from "./reading-time";
import type { FramePdf, FrameZoom, ReaderSettings, ReadingPosition } from "./types";

const INITIAL_CHUNK_BYTES = 1 << 20;
export const RANGE_CHUNK_BYTES = 1 << 20;
export const PDF_CHUNK_BYTES = 1 << 16;
export const MAX_CACHED_PAGES = 5;
const PDF_LOAD_TIMEOUT_MS = 30000;

export interface PdfViewport {
  width: number;
  height: number;
}

export interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
}

export interface PdfTextContent {
  items: PdfTextItem[];
}

export interface PdfRenderTask {
  promise?: Promise<unknown>;
}

export interface PdfPage {
  getViewport(options: { scale: number }): PdfViewport;
  render(options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
  }): PdfRenderTask | null | undefined;
  getTextContent(): Promise<PdfTextContent>;
}

export interface PdfDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPage>;
  getPageLabels(): Promise<string[] | null>;
  getOutline(): Promise<OutlineItem[] | null>;
  getMetadata(): Promise<unknown>;
  getDestination(name: string): Promise<unknown>;
  getPageIndex?(ref: unknown): Promise<number>;
  destroy?(): Promise<void> | void;
}

export interface PdfRangeTransport {
  onDataRange(begin: number, bytes: Uint8Array): void;
  requestDataRange?: (begin: number, end: number) => void;
  abort?: () => void;
}

export interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  onProgress?: (progress: { loaded: number; total: number }) => void;
  onPassword?: (updatePassword: (password: string) => void, reason: number) => void;
  destroy?(): Promise<void> | void;
}

export interface PdfWorker {
  destroy?(): void;
}

export interface PdfTextLayer {
  render(): Promise<void>;
}

export interface PdfJsModule {
  PDFWorker: new (options: { port: MessagePort }) => PdfWorker;
  PDFDataRangeTransport: new (length: number, initial: Uint8Array) => PdfRangeTransport;
  TextLayer?: new (options: {
    textContentSource: PdfTextContent;
    container: HTMLElement;
    viewport: PdfViewport;
  }) => PdfTextLayer;
  PasswordException?: new (...args: never[]) => Error;
  getDocument(params: Record<string, unknown>): PdfLoadingTask;
}

export interface RenderedPage {
  index: number;
  canvas: HTMLCanvasElement;
  textLayer: HTMLDivElement;
  page: PdfPage;
  scale: number;
  bitmap: ImageBitmap | null;
}

export interface FramePdfDeps {
  stage(): HTMLElement;
  viewer(): HTMLElement;
  settings(): ReaderSettings;
  saveSettings(settings: ReaderSettings): void;
  requestBytes(offset: number, length: number): Promise<Uint8Array>;
  abortReads(reason: string): void;
  fileSize(): number;
  destroyed(): boolean;
  generation(): number;
  beginGeneration(): number;
  pageIndex(): number;
  setPage(index: number): void;
  zoom(): FrameZoom;
  setZoomSetting(zoom: FrameZoom): void;
  setScale(scale: number): void;
  updateIndicator(): void;
  updateControls(): void;
  updateFindStatus(): void;
  revealPdfMatch(): void;
  paintPdfMatches(container: HTMLElement, index: number): void;
  paintHighlights(container: HTMLElement, index: number): void;
  schedulePosition(): void;
  showZoom(percent: number): void;
  showOutline(outline: OutlineItem[] | null): void;
  setPageLabels(labels: string[] | null): void;
  showStage(): void;
  sendMeta(): void;
  passwordOpen(): boolean;
  requestPassword(wrong: boolean): Promise<string | undefined>;
  handleLoadError(error: unknown): void;
}

export interface FramePdfEngine {
  open(pdf: FramePdf, pdfPort: MessagePort, saved: ReadingPosition | null): Promise<void>;
  isOpen(): boolean;
  document(): PdfDocument | null;
  pageCount(): number;
  isContinuous(): boolean;
  pages(): Iterable<[number, RenderedPage]>;
  pageWords(index: number): number | null;
  rebuild(): Promise<void>;
  goToPage(index: number, options?: { atEnd?: boolean }): void;
  toggleContinuous(): void;
  handleScroll(): void;
  retry(password: string): void;
  clearCache(): void;
  destroy(): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isErrorLike(value: unknown): value is { name?: unknown; message?: unknown } {
  return typeof value === "object" && value !== null;
}

function savedZoom(saved: ReadingPosition | null, fallback: FrameZoom): FrameZoom {
  if (!saved || saved.kind !== "page") return fallback;
  const zoom = saved.zoom;
  if (typeof zoom === "number" || zoom === "width" || zoom === "page") return zoom;
  return fallback;
}

export async function importPdfjs(displaySource: string): Promise<PdfJsModule> {
  if (hooks && typeof hooks.importPdfjs === "function") {
    return (await hooks.importPdfjs(displaySource)) as PdfJsModule;
  }
  const url = URL.createObjectURL(new Blob([displaySource], { type: "text/javascript" }));
  try {
    const module: unknown = await import(/* @vite-ignore */ url);
    return module as PdfJsModule;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createPdf(deps: FramePdfDeps): FramePdfEngine {
  let pdfjs: PdfJsModule | null = null;
  let pdfDoc: PdfDocument | null = null;
  let loadingTask: PdfLoadingTask | null = null;
  let pdfWorker: PdfWorker | null = null;
  let transport: PdfRangeTransport | null = null;
  let activePdfPort: MessagePort | null = null;
  let savedPosition: ReadingPosition | null = null;

  const pageCache: Map<number, RenderedPage> = new Map();
  const pageWordCounts: Map<number, number> = new Map();
  const renderingPages: Map<number, Promise<RenderedPage>> = new Map();
  let slots: HTMLElement[] = [];
  let pdfBase: { width: number; height: number } | null = null;
  let slotObserver: IntersectionObserver | null = null;
  const visiblePages = new Set<number>();
  let scrollTarget: number | null = null;

  function pdfLoadTimeoutMs(): number {
    return hooks && typeof hooks.loadTimeoutMs === "number"
      ? hooks.loadTimeoutMs
      : PDF_LOAD_TIMEOUT_MS;
  }

  function withPdfLoadTimeout<T>(promise: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error("pdf.js did not answer in time");
        (error as { name?: string }).name = "LoadTimeoutError";
        reject(error);
      }, pdfLoadTimeoutMs());
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        }
      );
    });
  }

  function isPasswordError(error: unknown): boolean {
    if (!isErrorLike(error)) return false;
    if (error.name === "PasswordException") return true;
    return Boolean(pdfjs && pdfjs.PasswordException && error instanceof pdfjs.PasswordException);
  }

  function injectCss(css: string) {
    const previous = document.getElementById("reader-pdf-css");
    if (previous) previous.remove();
    const style = document.createElement("style");
    style.id = "reader-pdf-css";
    style.textContent = css;
    document.head.append(style);
  }

  async function open(
    pdf: FramePdf,
    pdfPort: MessagePort,
    saved: ReadingPosition | null
  ): Promise<void> {
    savedPosition = saved;
    try {
      pdfjs = await withPdfLoadTimeout(importPdfjs(pdf.displaySource));
      injectCss(pdf.css);
      activePdfPort = pdfPort;
      pdfPort.start();
      pdfWorker = new pdfjs.PDFWorker({ port: pdfPort });
      deps.setZoomSetting(savedZoom(saved, deps.settings().pdfFit));
      const size = deps.fileSize();
      const initialLength = Math.min(size > 0 ? size : 0, INITIAL_CHUNK_BYTES);
      const initial = await withPdfLoadTimeout(deps.requestBytes(0, initialLength));
      const rangeTransport = new pdfjs.PDFDataRangeTransport(size, initial);
      transport = rangeTransport;
      rangeTransport.requestDataRange = (begin: number, end: number) => {
        void deps
          .requestBytes(begin, Math.min(end - begin, RANGE_CHUNK_BYTES))
          .then((bytes) => rangeTransport.onDataRange(begin, bytes))
          .catch(() => {});
      };
      rangeTransport.abort = () => {
        deps.abortReads("Reader stopped reading");
      };
      await loadDocument(undefined);
    } catch (error) {
      if (!deps.destroyed()) deps.handleLoadError(error);
    }
  }

  async function loadDocument(password: string | undefined): Promise<void> {
    if (!pdfjs || !transport) return;
    const range = transport;
    const params: Record<string, unknown> = {
      range,
      worker: pdfWorker,
      isEvalSupported: false,
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: PDF_CHUNK_BYTES,
    };
    if (typeof password === "string") params.password = password;
    const task = pdfjs.getDocument(params);
    loadingTask = task;
    let timer = 0;
    let done = false;
    let rejectTimeout = () => {};
    const timeout = new Promise<PdfDocument>((_resolve, reject) => {
      rejectTimeout = () => {
        const error = new Error("pdf.js did not answer in time");
        (error as { name?: string }).name = "LoadTimeoutError";
        reject(error);
      };
    });
    const armTimeout = () => {
      if (done) return;
      clearTimeout(timer);
      timer = window.setTimeout(rejectTimeout, pdfLoadTimeoutMs());
    };
    armTimeout();
    task.onProgress = () => {
      if (deps.passwordOpen()) return;
      armTimeout();
    };
    task.onPassword = (updatePassword: (password: string) => void, reason: number) => {
      clearTimeout(timer);
      void deps.requestPassword(reason === 2).then((value) => {
        if (value === undefined) return;
        armTimeout();
        updatePassword(value);
      });
    };
    let passwordError: unknown = null;
    try {
      pdfDoc = await Promise.race([task.promise, timeout]);
    } catch (error) {
      if (isPasswordError(error)) passwordError = error;
      else throw error;
    } finally {
      done = true;
      clearTimeout(timer);
    }
    if (passwordError) {
      const value = await deps.requestPassword(typeof password === "string");
      if (value !== undefined) await loadDocument(value);
      return;
    }
    await onOpened();
  }

  async function onOpened(): Promise<void> {
    const doc = pdfDoc;
    if (!doc) return;
    let labels: string[] | null = null;
    try {
      labels = await doc.getPageLabels();
    } catch {
      labels = null;
    }
    deps.setPageLabels(labels);
    let outline: OutlineItem[] | null = null;
    try {
      outline = await doc.getOutline();
    } catch {
      outline = null;
    }
    deps.showOutline(outline);
    const savedIndex = savedPosition && savedPosition.kind === "page" ? savedPosition.page : 0;
    deps.setPage(clamp(Math.floor(savedIndex), 0, Math.max(0, doc.numPages - 1)));
    deps.showStage();
    try {
      const first = await doc.getPage(1);
      pdfBase = first.getViewport({ scale: 1 });
    } catch {
      pdfBase = null;
    }
    if (deps.destroyed() || !pdfDoc) return;
    deps.updateIndicator();
    await rebuild();
    deps.sendMeta();
  }

  function scaleFor(base: { width: number; height: number }): number {
    const viewer = deps.viewer();
    const zoomSetting = deps.zoom();
    if (typeof zoomSetting === "number") return clamp(zoomSetting, 0.5, 4);
    const width = viewer.clientWidth > 0 ? viewer.clientWidth - 32 : base.width;
    const height = viewer.clientHeight > 0 ? viewer.clientHeight - 32 : base.height;
    const byWidth = width / Math.max(1, base.width);
    if (zoomSetting === "page") return Math.min(byWidth, height / Math.max(1, base.height));
    return byWidth;
  }

  function isContinuous(): boolean {
    return pdfDoc !== null && deps.settings().pdfLayout === "continuous";
  }

  function buildSlots() {
    if (!pdfDoc) return;
    deps.beginGeneration();
    stopObserving();
    clearCache();
    const stage = deps.stage();
    const base = pdfBase || { width: 612, height: 792 };
    const scale = scaleFor(base);
    const continuous = isContinuous();
    stage.textContent = "";
    stage.className = "pdf-pages";
    stage.style.width = "";
    stage.style.height = "";
    slots = [];
    for (let index = 0; index < pdfDoc.numPages; index += 1) {
      const slot = document.createElement("div");
      slot.className = "pdf-page";
      slot.dataset.page = String(index);
      slot.style.width = `${Math.round(base.width * scale)}px`;
      slot.style.height = `${Math.round(base.height * scale)}px`;
      slot.hidden = !continuous && index !== deps.pageIndex();
      slots.push(slot);
    }
    stage.append(...slots);
    stage.hidden = false;
    deps.setScale(scale);
    deps.showZoom(Math.round(scale * 100));
  }

  function rebuild(): Promise<void> {
    if (!pdfDoc) return Promise.resolve();
    buildSlots();
    deps.updateControls();
    const index = deps.pageIndex();
    if (isContinuous()) {
      observeSlots();
      scrollToSlot(index);
      return renderPage(index)
        .then(() => deps.revealPdfMatch())
        .catch((error) => {
          if (!deps.destroyed()) deps.handleLoadError(error);
        });
    }
    deps.viewer().scrollTop = 0;
    const shown = renderCurrent();
    renderNeighbors();
    return shown;
  }

  function showSlot(index: number) {
    for (const slot of slots) {
      const shown = Number(slot.dataset.page) === index;
      if (slot.hidden === shown) slot.hidden = !shown;
    }
  }

  async function renderCurrent() {
    if (!pdfDoc) return;
    if (slots.length !== pdfDoc.numPages) buildSlots();
    const generation = deps.generation();
    const index = deps.pageIndex();
    if (!isContinuous()) showSlot(index);
    try {
      const rendered = await renderPage(index);
      if (deps.destroyed() || generation !== deps.generation() || index !== deps.pageIndex())
        return;
      showRendered(rendered);
    } catch (error) {
      if (!deps.destroyed() && generation === deps.generation()) deps.handleLoadError(error);
    }
  }

  function renderPage(index: number): Promise<RenderedPage> {
    const cached = pageCache.get(index);
    if (cached) {
      pageCache.delete(index);
      pageCache.set(index, cached);
      return Promise.resolve(cached);
    }
    const pending = renderingPages.get(index);
    if (pending) return pending;
    const promise = drawPage(index, deps.generation()).finally(() => {
      if (renderingPages.get(index) === promise) renderingPages.delete(index);
    });
    renderingPages.set(index, promise);
    return promise;
  }

  async function drawPage(index: number, generation: number): Promise<RenderedPage> {
    const doc = pdfDoc;
    if (!doc) throw new Error("No Document open");
    const page = await doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const scale = scaleFor(base);
    const ratio = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: scale * ratio });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    canvas.style.width = `${base.width * scale}px`;
    canvas.style.height = `${base.height * scale}px`;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This device cannot draw the page");
    const task = page.render({ canvasContext: context, viewport });
    if (task && task.promise) await task.promise;
    const textLayer = document.createElement("div");
    textLayer.className = "textLayer";
    textLayer.style.width = `${base.width * scale}px`;
    textLayer.style.height = `${base.height * scale}px`;
    textLayer.style.setProperty("--scale-factor", String(scale));
    textLayer.style.setProperty("--total-scale-factor", String(scale));
    textLayer.style.setProperty("--scale-round-x", "1px");
    textLayer.style.setProperty("--scale-round-y", "1px");
    try {
      const textContent = await page.getTextContent();
      if (!deps.destroyed() && generation === deps.generation()) {
        pageWordCounts.set(
          index,
          countWords(
            textContent.items
              .map(
                (item) => (typeof item.str === "string" ? item.str : "") + (item.hasEOL ? "\n" : "")
              )
              .join("")
          )
        );
      }
      if (pdfjs && pdfjs.TextLayer) {
        const layer = new pdfjs.TextLayer({
          textContentSource: textContent,
          container: textLayer,
          viewport: page.getViewport({ scale }),
        });
        await layer.render();
      }
    } catch {}
    let bitmap: ImageBitmap | null = null;
    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(canvas);
      } catch {
        bitmap = null;
      }
    }
    const rendered: RenderedPage = { index, canvas, textLayer, page, scale, bitmap };
    if (deps.destroyed() || generation !== deps.generation()) return rendered;
    deps.paintHighlights(textLayer, index);
    deps.paintPdfMatches(textLayer, index);
    placeRendered(rendered);
    pageCache.set(index, rendered);
    trimCache();
    return rendered;
  }

  function placeRendered(rendered: RenderedPage) {
    const slot = slots[rendered.index];
    if (!slot) return;
    const viewer = deps.viewer();
    const before = slot.offsetHeight;
    const above = isContinuous() && deps.stage().offsetTop + slot.offsetTop < viewer.scrollTop;
    slot.textContent = "";
    slot.style.width = rendered.canvas.style.width;
    slot.style.height = rendered.canvas.style.height;
    slot.append(rendered.canvas, rendered.textLayer);
    const delta = slot.offsetHeight - before;
    if (above && delta !== 0) {
      viewer.scrollTop += delta;
      scrollTarget = viewer.scrollTop;
    }
  }

  function repaint(rendered: RenderedPage) {
    if (!rendered.bitmap) return;
    const context = rendered.canvas.getContext("2d");
    if (!context || typeof context.drawImage !== "function") return;
    context.clearRect(0, 0, rendered.canvas.width, rendered.canvas.height);
    context.drawImage(rendered.bitmap, 0, 0);
  }

  function showRendered(rendered: RenderedPage) {
    repaint(rendered);
    deps.setScale(rendered.scale);
    deps.showZoom(Math.round(rendered.scale * 100));
    deps.updateIndicator();
    deps.revealPdfMatch();
  }

  function renderNeighbors() {
    if (!pdfDoc) return;
    const count = pdfDoc.numPages;
    const pageIndex = deps.pageIndex();
    for (const offset of [1, -1]) {
      const index = pageIndex + offset;
      if (index < 0 || index >= count) continue;
      if (pageCache.has(index) || renderingPages.has(index)) continue;
      void renderPage(index).catch(() => {});
    }
  }

  function evict(rendered: RenderedPage) {
    if (rendered.bitmap && typeof rendered.bitmap.close === "function") rendered.bitmap.close();
    rendered.bitmap = null;
    rendered.canvas.remove();
    rendered.textLayer.remove();
    rendered.canvas.width = 0;
    rendered.canvas.height = 0;
  }

  function trimCache() {
    const pageIndex = deps.pageIndex();
    for (const [index, rendered] of pageCache) {
      if (pageCache.size <= MAX_CACHED_PAGES) break;
      if (index === pageIndex || visiblePages.has(index)) continue;
      pageCache.delete(index);
      evict(rendered);
    }
  }

  function clearCache() {
    for (const rendered of pageCache.values()) evict(rendered);
    pageCache.clear();
    renderingPages.clear();
  }

  function observeSlots() {
    stopObserving();
    if (typeof IntersectionObserver !== "function") {
      renderNeighbors();
      return;
    }
    slotObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.page);
          if (entry.isIntersecting) visiblePages.add(index);
          else visiblePages.delete(index);
        }
        for (const index of visiblePages) {
          void renderPage(index).catch(() => {});
        }
      },
      { root: deps.viewer(), rootMargin: "50% 0px" }
    );
    for (const slot of slots) slotObserver.observe(slot);
  }

  function stopObserving() {
    if (slotObserver) slotObserver.disconnect();
    slotObserver = null;
    visiblePages.clear();
  }

  function scrollToSlot(index: number) {
    const slot = slots[index];
    if (!slot) return;
    const viewer = deps.viewer();
    viewer.scrollTop = Math.max(0, deps.stage().offsetTop + slot.offsetTop - 16);
    scrollTarget = viewer.scrollTop;
  }

  function pageAtScroll() {
    const viewer = deps.viewer();
    const line = viewer.scrollTop + viewer.clientHeight / 3 - deps.stage().offsetTop;
    let low = 0;
    let high = slots.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (slots[middle].offsetTop <= line) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  function handleScroll() {
    if (!isContinuous() || slots.length === 0) return;
    const viewer = deps.viewer();
    if (scrollTarget !== null) {
      if (Math.abs(viewer.scrollTop - scrollTarget) < 2) return;
      scrollTarget = null;
    }
    const next = pageAtScroll();
    if (next === deps.pageIndex()) return;
    deps.setPage(next);
    deps.updateIndicator();
    deps.schedulePosition();
    deps.updateFindStatus();
  }

  function setPdfLayout(layout: "single" | "continuous") {
    if (!pdfDoc || deps.settings().pdfLayout === layout) return;
    deps.saveSettings({ ...deps.settings(), pdfLayout: layout });
    void rebuild();
  }

  function toggleContinuous() {
    setPdfLayout(isContinuous() ? "single" : "continuous");
  }

  function goToPage(index: number, options: { atEnd?: boolean } = {}) {
    if (!pdfDoc) return;
    const next = clamp(Math.floor(index), 0, Math.max(0, pdfDoc.numPages - 1));
    if (isContinuous()) {
      deps.setPage(next);
      deps.updateIndicator();
      deps.schedulePosition();
      scrollToSlot(next);
      void renderPage(next)
        .then(() => {
          if (next === deps.pageIndex()) deps.revealPdfMatch();
        })
        .catch(() => {});
      deps.updateFindStatus();
      return;
    }
    if (next === deps.pageIndex()) return;
    deps.setPage(next);
    deps.updateIndicator();
    deps.schedulePosition();
    showSlot(next);
    const viewer = deps.viewer();
    viewer.scrollTop = options.atEnd ? viewer.scrollHeight : 0;
    void renderCurrent();
    renderNeighbors();
    deps.updateFindStatus();
  }

  function retry(password: string): void {
    void loadDocument(password).catch((error) => {
      if (!deps.destroyed()) deps.handleLoadError(error);
    });
  }

  function destroy() {
    if (loadingTask && typeof loadingTask.destroy === "function") {
      try {
        void loadingTask.destroy();
      } catch {}
    }
    loadingTask = null;
    if (pdfDoc && typeof pdfDoc.destroy === "function") {
      try {
        void pdfDoc.destroy();
      } catch {}
    }
    pdfDoc = null;
    pageWordCounts.clear();
    if (pdfWorker && typeof pdfWorker.destroy === "function") {
      try {
        pdfWorker.destroy();
      } catch {}
    }
    pdfWorker = null;
    if (transport && typeof transport.abort === "function") {
      try {
        transport.abort();
      } catch {}
    }
    transport = null;
    if (activePdfPort) {
      try {
        activePdfPort.close();
      } catch {}
      activePdfPort = null;
    }
    deps.setScale(1);
    stopObserving();
    slots = [];
    pdfBase = null;
  }

  return {
    open,
    isOpen: () => pdfDoc !== null,
    document: () => pdfDoc,
    pageCount: () => (pdfDoc ? pdfDoc.numPages : 0),
    isContinuous,
    pages: () => pageCache,
    pageWords: (index) => pageWordCounts.get(index) ?? null,
    rebuild,
    goToPage,
    toggleContinuous,
    handleScroll,
    retry,
    clearCache,
    destroy,
  };
}
