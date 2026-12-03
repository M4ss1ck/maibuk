// @vitest-environment jsdom
/**
 * The Reader Frame's Page view (#653) in jsdom: the real `assets/ui/reader.js`
 * loaded against the real `assets/ui/reader.html` markup, a stand-in
 * `window.maibuk.port`, and a stub pdf.js module injected through the
 * `globalThis.__readerTestHooks` seam the script exposes for tests. The stub
 * never parses anything: it reports pages, labels, an outline, metadata, or the
 * error the test asks for, so each behavior can be driven by `user-event` key
 * presses and asserted by what the Frame drew and posted to the Worker.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterPreactCleanups } from "./test-support";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { fill } from "./frame/shelf-query";

const HTML = readFileSync(join(__dirname, "assets/ui/reader.html"), "utf8");
const SCRIPT = readFileSync(join(__dirname, "assets/ui/reader.js"), "utf8");

/** The `labels` map the Worker builds from its runtime catalogs. */
function labelsFrom(catalog: Record<string, string>): Record<string, string> & {
  stats: Record<string, string>;
} {
  const labels: Record<string, string> = {};
  const stats: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (key.startsWith("viewer.stats.")) stats[key.slice("viewer.stats.".length)] = value;
    else if (key.startsWith("viewer.")) labels[key.slice("viewer.".length)] = value;
  }
  return Object.assign(labels, { stats });
}

const LABELS = labelsFrom(en as Record<string, string>);
const LABELS_ES = labelsFrom(es as Record<string, string>);

/** The `shelfLabels` map the Worker builds from its runtime catalog. */
function shelfLabelsFrom(catalog: Record<string, string>) {
  return {
    shelf: catalog["page.shelf"],
    import: catalog["shelf.frame.import"],
    importFiles: catalog["shelf.frame.importFiles"],
    emptyTitle: catalog["shelf.emptyTitle"],
    emptyDescription: catalog["shelf.frame.emptyDescription"],
    loading: catalog["shelf.loading"],
    error: catalog["shelf.frame.error"],
    documentsCountOne: catalog["shelf.frame.documentsCount.one"],
    documentsCountOther: catalog["shelf.frame.documentsCount.other"],
    open: catalog["shelf.open"],
    remove: catalog["shelf.frame.remove"],
    locate: catalog["shelf.frame.locate"],
    missing: catalog["shelf.frame.missing"],
    moreFor: catalog["shelf.frame.moreFor"],
    removeConfirm: catalog["shelf.frame.removeConfirm"],
    cancel: catalog["shelf.frame.cancel"],
    newLabel: catalog["shelf.frame.newLabel"],
    finishedLabel: catalog["shelf.frame.finishedLabel"],
    documentActions: catalog["shelf.frame.documentActions"],
    dismiss: catalog["shelf.frame.dismiss"],
    allDocuments: catalog["shelf.frame.allDocuments"],
    shownOf: catalog["shelf.frame.shownOf"],
    searchLabel: catalog["shelf.frame.searchLabel"],
    searchPlaceholder: catalog["shelf.frame.searchPlaceholder"],
    closeSearch: catalog["shelf.frame.closeSearch"],
    clearSearch: catalog["shelf.frame.clearSearch"],
    searchMatchesOne: catalog["shelf.frame.searchMatches.one"],
    searchMatchesOther: catalog["shelf.frame.searchMatches.other"],
    gridView: catalog["shelf.frame.gridView"],
    listView: catalog["shelf.frame.listView"],
    compactView: catalog["shelf.frame.compactView"],
    viewOptions: catalog["shelf.frame.viewOptions"],
    viewOptionsTitle: catalog["shelf.frame.viewOptionsTitle"],
    reset: catalog["shelf.frame.reset"],
    done: catalog["shelf.frame.done"],
    layout: catalog["shelf.frame.layout"],
    layoutLabel: catalog["shelf.frame.layoutLabel"],
    layoutGrid: catalog["shelf.frame.layoutGrid"],
    layoutList: catalog["shelf.frame.layoutList"],
    layoutCompact: catalog["shelf.frame.layoutCompact"],
    coverSize: catalog["shelf.frame.coverSize"],
    coverSmall: catalog["shelf.frame.coverSmall"],
    coverMedium: catalog["shelf.frame.coverMedium"],
    coverLarge: catalog["shelf.frame.coverLarge"],
    coverSmallShort: catalog["shelf.frame.coverSmallShort"],
    coverMediumShort: catalog["shelf.frame.coverMediumShort"],
    coverLargeShort: catalog["shelf.frame.coverLargeShort"],
    sortBy: catalog["shelf.frame.sortBy"],
    sortRecent: catalog["shelf.frame.sort.recent"],
    sortTitle: catalog["shelf.frame.sort.title"],
    sortAuthor: catalog["shelf.frame.sort.author"],
    sortProgress: catalog["shelf.frame.sort.progress"],
    sortAdded: catalog["shelf.frame.sort.added"],
    reverseOrder: catalog["shelf.frame.reverseOrder"],
    reverseOrderValue: catalog["shelf.frame.reverseOrderValue"],
    sortSummary: catalog["shelf.frame.sortSummary"],
    sortByValue: catalog["shelf.frame.sortByValue"],
    newestFirst: catalog["shelf.frame.newestFirst"],
    oldestFirst: catalog["shelf.frame.oldestFirst"],
    aToZ: catalog["shelf.frame.aToZ"],
    zToA: catalog["shelf.frame.zToA"],
    mostReadFirst: catalog["shelf.frame.mostReadFirst"],
    leastReadFirst: catalog["shelf.frame.leastReadFirst"],
    recentFirst: catalog["shelf.frame.recentFirst"],
    filters: catalog["shelf.frame.filters"],
    status: catalog["shelf.frame.status"],
    format: catalog["shelf.frame.format"],
    all: catalog["shelf.frame.all"],
    statusNew: catalog["shelf.frame.status.new"],
    statusReading: catalog["shelf.frame.status.reading"],
    statusFinished: catalog["shelf.frame.status.finished"],
    statusChip: catalog["shelf.frame.statusChip"],
    formatChip: catalog["shelf.frame.formatChip"],
    removeFilter: catalog["shelf.frame.removeFilter"],
    clearFilters: catalog["shelf.frame.clearFilters"],
    noMatch: catalog["shelf.frame.noMatch"],
    remembered: catalog["shelf.frame.remembered"],
  };
}

const SHELF_LABELS = shelfLabelsFrom(en as Record<string, string>);
const SHELF_LABELS_ES = shelfLabelsFrom(es as Record<string, string>);

/** One Shelf row the Worker hands the Frame. */
const SHELF_ENTRY = {
  id: "doc-1",
  title: "Dune",
  author: "",
  format: "pdf",
  state: "ok",
  progressText: "New",
  progressPercent: null,
  statusText: null,
  tone: 3,
};

/** One page label set: roman prelims, then 1..10, as the fixture carries. */
const LABELS_WITH_PRELIMS = ["i", "ii", ...Array.from({ length: 10 }, (_, i) => String(i + 1))];

/** A page's viewport in the stub: US Letter at 72 dpi. */
function viewport(scale: number): { width: number; height: number } {
  return { width: 612 * scale, height: 792 * scale };
}

interface StubOptions {
  pages?: number;
  labels?: string[] | null;
  outline?: { title: string; dest: unknown[]; items?: unknown[] }[] | null;
  metadata?: { Title?: string; Author?: string };
  /** When set, the first open rejects until this password arrives. */
  password?: string;
  /** When set, the document waits for `onPassword` like pdf.js does. */
  pendingPassword?: boolean;
  /** When set, opening fails with this error name. */
  failWith?: string;
  /** When set, `getDocument().promise` never settles. */
  hang?: boolean;
  /** With `hang`, send this many `onProgress` events this far apart. */
  progressEveryMs?: number;
  progressCount?: number;
  text?: (pageNumber: number) => string;
}

/** The stub pdf.js display module the Frame imports instead of the blob. */
function createPdfStub(options: StubOptions = {}) {
  const pages = options.pages ?? 12;
  const documents: { password?: string; rangeChunkSize?: number }[] = [];
  const openedIndices: number[] = [];
  let progressCalls = 0;

  class StubPage {
    constructor(private readonly number: number) {}
    getViewport({ scale }: { scale: number }) {
      return viewport(scale);
    }
    render() {
      return { promise: Promise.resolve() };
    }
    async getTextContent() {
      const text = options.text ? options.text(this.number) : `Page ${this.number}`;
      return { items: [{ str: text }] };
    }
  }

  class StubDocument {
    readonly numPages = pages;
    async getPage(number: number) {
      openedIndices.push(number);
      return new StubPage(number);
    }
    async getPageLabels() {
      return options.labels ?? null;
    }
    async getOutline() {
      return options.outline ?? null;
    }
    async getMetadata() {
      return { info: options.metadata ?? {} };
    }
    async getDestination(name: string) {
      if (name === "chapter-3") return [{}, { name: "Page" }, 3];
      return null;
    }
    async getPageIndex(ref: unknown) {
      // A numeric destination is the page index itself, as pdf.js reads it.
      return typeof ref === "number" ? ref : 0;
    }
    async destroy() {}
  }

  class StubRangeTransport {
    requestDataRange = () => {};
    onDataRange = () => {};
    abort = () => {};
    constructor(
      readonly length: number,
      readonly initial: Uint8Array
    ) {}
  }

  class StubWorker {
    constructor(readonly options?: { port: MessagePort }) {
      pdfWorkers.push(this);
    }
    destroy() {}
  }
  const pdfWorkers: StubWorker[] = [];

  class StubTextLayer {
    constructor(readonly options: Record<string, unknown>) {}
    /** Like pdf.js, one span per text item, so search marks have text to land in. */
    async render() {
      const source = this.options.textContentSource as { items: { str: string }[] };
      const container = this.options.container as HTMLElement;
      for (const item of source.items) {
        const span = document.createElement("span");
        span.textContent = item.str;
        container.append(span);
      }
    }
  }

  class PasswordException extends Error {
    constructor(message: string) {
      super(message);
      this.name = "PasswordException";
    }
  }

  function getDocument(params: { password?: string; rangeChunkSize?: number }) {
    const task = {
      onPassword: null as null | ((update: (password: string) => void, reason: number) => void),
      onProgress: null as null | ((progress: { loaded: number; total: number }) => void),
      promise: Promise.resolve() as Promise<unknown>,
    };
    if (options.hang) {
      task.promise = new Promise(() => {});
      if (options.progressEveryMs) {
        const every = options.progressEveryMs;
        const count = options.progressCount ?? 1;
        let sent = 0;
        const report = () => {
          if (sent >= count) return;
          sent += 1;
          progressCalls += 1;
          task.onProgress?.({ loaded: sent, total: count });
          setTimeout(report, every);
        };
        setTimeout(report, every);
      }
      return task;
    }
    if (options.failWith) {
      const error = new Error(`stub ${options.failWith}`);
      error.name = options.failWith;
      task.promise = Promise.reject(error);
      return task;
    }
    if (options.password !== undefined && params.password !== options.password) {
      if (options.pendingPassword) {
        task.promise = new Promise((resolve, reject) => {
          const update = (value: string) => {
            if (value === options.password) resolve(new StubDocument());
            else reject(new PasswordException("No password given"));
          };
          queueMicrotask(() => task.onPassword?.(update, 1));
        });
        return task;
      }
      task.promise = Promise.reject(new PasswordException("No password given"));
      return task;
    }
    documents.push({ password: params.password, rangeChunkSize: params.rangeChunkSize });
    task.promise = Promise.resolve(new StubDocument());
    return task;
  }

  return {
    module: {
      PDFWorker: StubWorker,
      PDFDataRangeTransport: StubRangeTransport,
      TextLayer: StubTextLayer,
      PasswordException,
      getDocument,
    },
    documents,
    openedIndices,
    pdfWorkers,
    get progressCalls() {
      return progressCalls;
    },
  };
}

/** One `window.maibuk.port`: records what the Frame posts, answers reads. */
class FakePort {
  onmessage: ((event: MessageEvent) => void) | null = null;
  readonly messages: Record<string, unknown>[] = [];
  /** When false, a `read` gets no answer, the way a stalled provider behaves. */
  answerReads = true;
  constructor(private readonly fileSize: number) {}
  start(): void {}
  close(): void {}
  postMessage(message: Record<string, unknown>): void {
    this.messages.push(message);
    if (message.kind !== "read" || !this.answerReads) return;
    const offset = Number(message.offset);
    const length = Math.min(Number(message.length), Math.max(0, this.fileSize - offset));
    const buffer = new ArrayBuffer(length);
    queueMicrotask(() => this.deliver({ kind: "bytes", id: message.id, buffer }));
  }
  /** Hands the Frame one Worker -> Frame message. */
  deliver(message: Record<string, unknown>): void {
    this.onmessage?.({ data: message } as MessageEvent);
  }
}

/** A stand-in for the pdf.js core port transferred inside `open`. */
class FakePdfPort {
  readonly start = vi.fn();
  readonly close = vi.fn();
}

interface Frame {
  port: FakePort;
  pdfPort: FakePdfPort;
  cleanups: (() => void)[];
  open(options?: Record<string, unknown>): void;
}

/** Loads the Frame's markup and script with the stub pdf.js. */
function loadFrame(
  stub: ReturnType<typeof createPdfStub>,
  fileSize = 4096,
  hookOverrides: Record<string, unknown> = {}
): Frame {
  document.documentElement.innerHTML = HTML.replace(/^<!doctype html>\s*/i, "");
  const port = new FakePort(fileSize);
  (window as unknown as { maibuk: unknown }).maibuk = { port };
  const cleanups: (() => void)[] = [];
  const pdfPort = new FakePdfPort();
  (globalThis as Record<string, unknown>).__readerTestHooks = {
    importPdfjs: async () => stub.module,
    onReady: (cleanup: () => void) => cleanups.push(cleanup),
    ...hookOverrides,
  };
  try {
    new Function(SCRIPT)();
  } finally {
    delete (globalThis as Record<string, unknown>).__readerTestHooks;
  }
  return {
    port,
    pdfPort,
    cleanups,
    open(options: Record<string, unknown> = {}) {
      port.deliver({
        kind: "open",
        entry: { id: "doc-1", title: "Dune", author: "", format: "pdf" },
        position: null,
        settings: { fontSize: 100, lineWidth: "medium", pdfFit: "width" },
        size: fileSize,
        labels: LABELS,
        language: "en",
        appearance: { colorScheme: "light", eink: false },
        pdf: { displaySource: "export {};", css: ".textLayer { position: absolute; }" },
        pdfPort,
        ...options,
      });
    },
  };
}

/** The element with `id`, which the loaded markup always carries. */
function el(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`missing #${id}`);
  return element;
}

/** Shows the reading bars (#950) if they are hidden, the way M does. */
async function showBars(user: ReturnType<typeof userEvent.setup>) {
  if (!document.querySelector('.reading-bar--top[data-shown="true"]')) await user.keyboard("m");
}

/** Opens More reading options from the shown bars. */
async function openReadingMenu(user: ReturnType<typeof userEvent.setup>) {
  await showBars(user);
  await user.click(el("reading-more"));
}

/** The zoom level the reading menu's Zoom in row shows; leaves the menu closed. */
async function zoomShown(user: ReturnType<typeof userEvent.setup>): Promise<string> {
  await openReadingMenu(user);
  const row = within(document.body).getByRole("menuitem", { name: new RegExp(LABELS.zoomIn) });
  const text = row.textContent ?? "";
  await user.keyboard("{Escape}");
  return text;
}

let frame: Frame | null = null;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/jpeg;base64,COVER"
  );
});

afterEach(() => {
  for (const cleanup of frame?.cleanups ?? []) cleanup();
  frame = null;
  delete (window as unknown as { maibuk?: unknown }).maibuk;
  document.documentElement.innerHTML = "";
  vi.restoreAllMocks();
});

afterAll(afterPreactCleanups);

describe("Page view", () => {
  it("turns pages with the keyboard and labels them from the Document", async () => {
    const stub = createPdfStub({
      labels: LABELS_WITH_PRELIMS,
      metadata: { Title: "Dune", Author: "Frank Herbert" },
    });
    frame = loadFrame(stub);
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("i (1 of 12)"));

    const user = userEvent.setup();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("ii (2 of 12)"));
    await user.keyboard("{PageDown}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 (3 of 12)"));
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("ii (2 of 12)"));
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("10 (12 of 12)"));
    await user.keyboard("{Home}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("i (1 of 12)"));

    await vi.waitFor(() =>
      expect(frame?.port.messages.find((message) => message.kind === "meta")).toMatchObject({
        kind: "meta",
        title: "Dune",
        author: "Frank Herbert",
        pageCount: 12,
        coverDataUrl: "data:image/jpeg;base64,COVER",
      })
    );
  });

  it("answers a Worker Command without a key press", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    frame.port.deliver({ kind: "command", id: "lastPage" });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("12 of 12"));
    frame.port.deliver({ kind: "command", id: "nextPage" });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("12 of 12"));
    frame.port.deliver({ kind: "command", id: "previousPage" });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("11 of 12"));
  });

  it("keeps the page when fit width and zoom steps change the scale", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    const user = userEvent.setup();
    const before = await zoomShown(user);
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("=");
    await vi.waitFor(async () => expect(await zoomShown(user)).not.toBe(before));
  });
});

describe("leaving", () => {
  it("debounces the Reading Position and flushes it when the page is hidden", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
    expect(frame.port.messages.some((message) => message.kind === "position")).toBe(false);

    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => {
      expect(frame?.port.messages.filter((message) => message.kind === "position")).toEqual([
        {
          kind: "position",
          position: { kind: "page", page: 1, zoom: "width" },
          progress: { page: 2, pageCount: 12 },
          // "Page 1", the page the turn left.
          words: 2,
        },
      ]);
    });
  });

  it("reports the words on the page a turn leaves, from the page the PDF opened at (#964)", async () => {
    const stub = createPdfStub({
      text: (page) => (page === 1 ? "Call me Ishmael. Some years ago" : ""),
    });
    frame = loadFrame(stub);
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => {
      expect(frame?.port.messages.filter((message) => message.kind === "position")).toEqual([
        {
          kind: "position",
          position: { kind: "page", page: 1, zoom: "width" },
          progress: { page: 2, pageCount: 12 },
          words: 6,
        },
      ]);
    });
  });

  it("tells the Worker the Frame closed when the page is hidden, without asking to leave", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    window.dispatchEvent(new Event("pagehide"));

    await vi.waitFor(() => {
      expect(frame?.port.messages.filter((message) => message.kind === "closed")).toHaveLength(1);
    });
    expect(frame?.port.messages.some((message) => message.kind === "back")).toBe(false);
  });

  it("flushes the Reading Position before it asks to leave", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
    await userEvent.setup().click(el("back"));

    await vi.waitFor(() =>
      expect(frame?.port.messages.map((message) => message.kind).slice(-2)).toEqual([
        "position",
        "back",
      ])
    );
    const position = frame.port.messages.at(-2);
    expect(position).toMatchObject({
      position: { kind: "page", page: 1, zoom: "width" },
      progress: { page: 2, pageCount: 12 },
    });
  });
});

describe("search", () => {
  it("closes the search bar on Escape, and a further Escape never leaves the Document", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    expect((el("search-bar") as HTMLElement).hidden).toBe(false);
    expect(document.activeElement).toBe(el("search-input"));

    await user.keyboard("{Escape}");
    expect(el("search-bar").hidden).toBe(true);
    expect(frame.port.messages.some((message) => message.kind === "back")).toBe(false);

    await user.keyboard("{Escape}");
    expect(frame.port.messages.some((message) => message.kind === "back")).toBe(false);
  });

  it("finds text and jumps to the matching page", async () => {
    const stub = createPdfStub({
      pages: 4,
      text: (page) => (page === 3 ? "the spice must flow" : `Page ${page}`),
    });
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 4"));

    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "spice");
    // An Enter the IME owns searches nothing: still composing, and Safari's
    // commit Enter that only `keyCode` 229 tells apart.
    // The search handler claims its Enter with preventDefault, synchronously,
    // so an unclaimed event proves it ran nothing.
    expect(fireEvent.keyDown(el("search-input"), { key: "Enter", isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(el("search-input"), { key: "Enter", keyCode: 229 })).toBe(true);
    expect(el("search-status").textContent).toBe("");
    expect(el("page-indicator").textContent).toBe("1 of 4");

    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("3 of 4"));
    expect(el("search-status").textContent).toBe("1 of 1");
  });

  it("marks the current match in the text layer and moves it match by match", async () => {
    const stub = createPdfStub({
      pages: 4,
      text: (page) => {
        if (page === 1) return "spice and spice";
        if (page === 3) return "the spice must flow";
        return `Page ${page}`;
      },
    });
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 4"));

    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "spice");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    // Page 1 holds two matches; the first is current and page 3 waits its turn.
    // The shown page's marks: the neighbors drawn ahead wait in hidden slots.
    const marks = () =>
      Array.from(
        el("stage").querySelectorAll<HTMLElement>(".pdf-page:not([hidden]) .reader-search-hit")
      );
    const current = () =>
      marks().flatMap((mark, index) => (mark.classList.contains("is-current") ? [index] : []));
    await vi.waitFor(() => expect(current()).toEqual([0]));
    expect(marks()).toHaveLength(2);

    await user.click(el("search-next"));
    await vi.waitFor(() => expect(current()).toEqual([1]));
    expect(el("search-status").textContent).toBe("2 of 3");
    expect(el("page-indicator").textContent).toBe("1 of 4");

    await user.click(el("search-next"));
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("3 of 4"));
    await vi.waitFor(() => expect(current()).toEqual([0]));
    expect(el("search-status").textContent).toBe("3 of 3");

    await user.click(el("search-previous"));
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 4"));
    await vi.waitFor(() => expect(current()).toEqual([1]));
    expect(el("search-status").textContent).toBe("2 of 3");
  });

  it("leaves no native text selection after search, Next, and paging", async () => {
    const stub = createPdfStub({
      pages: 4,
      text: (page) => (page === 3 ? "the spice must flow" : `Page ${page}`),
    });
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 4"));

    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "spice");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("3 of 4"));
    await user.click(el("search-next"));
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 4"));

    const selection = window.getSelection();
    expect(selection === null || selection.rangeCount === 0 || selection.isCollapsed).toBe(true);
  });
});

describe("contents", () => {
  it("draws the outline, navigates it by keyboard, and returns focus to its toggle", async () => {
    const outline = [
      { title: "Chapter One", dest: [3] },
      { title: "Chapter Two", dest: [4], items: [{ title: "Section", dest: [3] }] },
    ];
    frame = loadFrame(createPdfStub({ outline }));
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    const user = userEvent.setup();
    await user.click(el("contents-toggle"));
    expect(el("contents").hidden).toBe(false);
    await vi.waitFor(() =>
      expect(el("contents-toggle").getAttribute("aria-expanded")).toBe("true")
    );

    const items = () =>
      Array.from(el("contents-tree").querySelectorAll<HTMLElement>('[role="treeitem"]'));
    await vi.waitFor(() => expect(items()).toHaveLength(3));
    expect(document.activeElement).toBe(items()[0]);

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items()[1]);
    // Chapter Two is expanded, so Right enters its child.
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(items()[2]);
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(items()[0]);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(items()[2]);
    // Enter on a focused entry activates it like a click does.
    await user.keyboard("{Home}");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("4 of 12"));
    // Selecting an entry lands on its destination and keeps focus on it.
    await user.click(items()[0]);
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("4 of 12"));
    expect(document.activeElement).toBe(items()[0]);

    // Escape inside the tree closes only the panel and returns focus.
    await user.keyboard("{Escape}");
    expect(el("contents").hidden).toBe(true);
    await vi.waitFor(() =>
      expect(el("contents-toggle").getAttribute("aria-expanded")).toBe("false")
    );
    await vi.waitFor(() => expect(document.activeElement).toBe(el("contents-toggle")));
  });
});

describe("find focus", () => {
  it("returns focus to the Find toggle when Escape closes the bar over the shown bars", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    const user = userEvent.setup();
    await user.keyboard("m");
    await vi.waitFor(() => expect(el("find-toggle").closest("[inert]")).toBeNull());
    await user.keyboard("{Control>}f{/Control}");
    expect(el("search-bar").hidden).toBe(false);
    expect(document.activeElement).toBe(el("search-input"));

    await user.keyboard("{Escape}");
    expect(el("search-bar").hidden).toBe(true);
    await vi.waitFor(() => expect(document.activeElement).toBe(el("find-toggle")));
  });

  it("puts focus on the page when Escape closes the bar while the bars are hidden, so reading keys work (#961)", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    expect(el("find-toggle").closest("[inert]")).not.toBeNull();
    await user.keyboard("{Escape}");
    expect(el("search-bar").hidden).toBe(true);
    // The inert toolbar's toggle cannot take focus; the page does.
    await vi.waitFor(() => expect(document.activeElement).toBe(el("viewer")));
    await user.keyboard("{Shift>}H{/Shift}");
    await vi.waitFor(() => expect(el("contents").hidden).toBe(false));
  });
});

describe("pdf.js failures", () => {
  it("asks for the password, then opens the Document, and never posts it", async () => {
    const stub = createPdfStub({ password: "hunter2" });
    frame = loadFrame(stub);
    frame.open();
    const form = el("password-form");
    await vi.waitFor(() => expect(form.hidden).toBe(false));

    const user = userEvent.setup();
    await user.type(el("password-input"), "wrong");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("password-error").hidden).toBe(false));
    expect(el("password-error").textContent).toBe(LABELS.passwordWrong);

    await user.clear(el("password-input"));
    await user.type(el("password-input"), "hunter2");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(form.hidden).toBe(true);

    const posted = JSON.stringify(frame.port.messages);
    expect(posted).not.toContain("hunter2");
    expect(posted).not.toContain("wrong");
  });

  it("keeps waiting for the password without running the load deadline", async () => {
    const stub = createPdfStub({ password: "hunter2", pendingPassword: true });
    frame = loadFrame(stub, 4096, { loadTimeoutMs: 20 });
    frame.open();
    const form = el("password-form");
    await vi.waitFor(() => expect(form.hidden).toBe(false));
    // Run the clock well past the 20ms deadline while the form is open.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await vi.advanceTimersByTimeAsync(100);
    } finally {
      vi.useRealTimers();
    }
    expect(form.hidden).toBe(false);
    expect(el("message").hidden).toBe(true);

    const user = userEvent.setup();
    await user.type(el("password-input"), "hunter2");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(form.hidden).toBe(true);
  });

  it("opens a password PDF by Enter and by the Open button without submitting a form", async () => {
    // The Frame sandbox has no `allow-forms`, so a real browser blocks every
    // form submission: the password must travel without one.
    const submits: Event[] = [];
    const onSubmit = (event: Event) => submits.push(event);
    document.addEventListener("submit", onSubmit, true);
    try {
      const stub = createPdfStub({ password: "hunter2" });
      frame = loadFrame(stub);
      frame.open();
      const form = el("password-form");
      await vi.waitFor(() => expect(form.hidden).toBe(false));

      const user = userEvent.setup();
      await user.type(el("password-input"), "hunter2");
      // An Enter the IME owns sends nothing: still composing, and Safari's
      // commit Enter that only `keyCode` 229 tells apart.
      fireEvent.keyDown(el("password-input"), { key: "Enter", isComposing: true });
      fireEvent.keyDown(el("password-input"), { key: "Enter", keyCode: 229 });
      expect(form.hidden).toBe(false);
      expect(el("password-error").hidden).toBe(true);

      await user.clear(el("password-input"));
      await user.type(el("password-input"), "wrong");
      await user.keyboard("{Enter}");
      await vi.waitFor(() => expect(el("password-error").hidden).toBe(false));

      await user.clear(el("password-input"));
      await user.type(el("password-input"), "hunter2");
      await user.click(el("password-submit"));
      await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
      expect(submits).toEqual([]);
    } finally {
      document.removeEventListener("submit", onSubmit, true);
    }
  });

  it("says why a damaged PDF will not open and tells the Worker", async () => {
    const stub = createPdfStub({ failWith: "InvalidPDFException" });
    frame = loadFrame(stub);
    frame.open();
    const message = el("message");
    await vi.waitFor(() => expect(message.hidden).toBe(false));
    expect(message.textContent).toBe(LABELS.errorCorrupt);
    expect(message.dataset.error).toBe("true");
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "corrupt",
      reason: LABELS.errorCorrupt,
    });
  });

  it("offers Back to Shelf from the error", async () => {
    const stub = createPdfStub({ failWith: "InvalidPDFException" });
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    await userEvent.setup().click(el("back"));
    await vi.waitFor(() =>
      expect(frame?.port.messages.some((message) => message.kind === "back")).toBe(true)
    );
  });

  it("reports a load that never settles instead of leaving the stage hidden", async () => {
    const stub = createPdfStub({ hang: true });
    frame = loadFrame(stub, 4096, { loadTimeoutMs: 20 });
    frame.open();
    const message = el("message");
    await vi.waitFor(() => expect(message.hidden).toBe(false));
    expect(message.textContent).toBe(LABELS.errorTimeout);
    expect(message.dataset.error).toBe("true");
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "timeout",
      reason: LABELS.errorTimeout,
    });
  });

  it("reports a first read that never answers, instead of spinning forever", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub, 4096, { loadTimeoutMs: 20 });
    frame.port.answerReads = false;
    frame.open();
    const message = el("message");
    await vi.waitFor(() => expect(message.hidden).toBe(false));
    expect(message.textContent).toBe(LABELS.errorTimeout);
    expect(message.dataset.error).toBe("true");
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "timeout",
      reason: LABELS.errorTimeout,
    });
    expect(stub.openedIndices).toEqual([]);
  });

  it("keeps waiting while the load reports progress, even past one deadline", async () => {
    const stub = createPdfStub({ hang: true, progressEveryMs: 40, progressCount: 4 });
    frame = loadFrame(stub, 4096, { loadTimeoutMs: 100 });
    frame.open();
    const message = el("message");
    await vi.waitFor(() => expect(stub.progressCalls).toBeGreaterThanOrEqual(4));
    expect(message.hidden).toBe(true);
    expect(frame.port.messages.some((entry) => entry.kind === "load-error")).toBe(false);
  });
});

describe("labels", () => {
  it("follows a language change and keeps the Document's page numbers", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    frame.port.deliver({ kind: "language", language: "es", labels: LABELS_ES });
    expect(el("back").getAttribute("aria-label")).toBe("Volver al estante");
    expect(el("page-indicator").textContent).toBe("1 de 12");
  });

  it("names the side panel toggle and panel after all three tabs, in English and Spanish (#998)", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    await showBars(userEvent.setup());
    const bar = () =>
      within(
        within(document.body).getByRole("banner", { name: LABELS.readingToolbar }) as HTMLElement
      );
    expect(bar().getByRole("button", { name: "Contents, Bookmarks and Highlights" })).toBeTruthy();
    expect(el("contents").getAttribute("aria-label")).toBe("Contents, Bookmarks and Highlights");
    frame.port.deliver({ kind: "language", language: "es", labels: LABELS_ES });
    const barEs = within(
      within(document.body).getByRole("banner", { name: LABELS_ES.readingToolbar }) as HTMLElement
    );
    expect(barEs.getByRole("button", { name: "Contenido, marcadores y subrayados" })).toBeTruthy();
    expect(el("contents").getAttribute("aria-label")).toBe("Contenido, marcadores y subrayados");
  });

  it("re-labels the view-dependent toolbar controls on a language change", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    frame.port.deliver({ kind: "language", language: "es", labels: LABELS_ES });
    // Zoom, fit, and full screen are named from the live view state rather
    // than once at boot, so the port must recompute them in Spanish too.
    const user = userEvent.setup();
    await openReadingMenu(user);
    const body = within(document.body);
    expect(body.getByRole("menu", { name: LABELS_ES.moreOptions })).toBeTruthy();
    expect(body.getByRole("menuitem", { name: LABELS_ES.zoomOut })).toBeTruthy();
    expect(body.getByRole("menuitemcheckbox", { name: LABELS_ES.fitPage })).toBeTruthy();
    expect(el("fullscreen-toggle").getAttribute("aria-label")).toBe(LABELS_ES.fullScreen);
  });

  it("hands the Shelf's labels to the Frame on a language change", async () => {
    frame = loadFrame(createPdfStub());
    frame.open({
      view: "shelf",
      entry: null,
      shelf: { status: "ready", entries: [SHELF_ENTRY] },
      shelfLabels: SHELF_LABELS,
    });
    await vi.waitFor(() => expect(el("shelf-root").textContent).toContain("All Documents"));

    frame.port.deliver({
      kind: "language",
      language: "es",
      labels: LABELS_ES,
      shelfLabels: SHELF_LABELS_ES,
    });
    await vi.waitFor(() => expect(el("shelf-root").textContent).toContain("Todos los documentos"));
    expect(el("shelf-root").textContent).toContain("Importar");
  });
});

describe("appearance", () => {
  /** The div the Preact app draws inside the Frame's `#app-root`. */
  function drawnRoot(): HTMLElement {
    const drawn = el("app-root").firstElementChild;
    if (!(drawn instanceof HTMLElement)) throw new Error("the app root drew nothing");
    return drawn;
  }

  it("draws the appearance Maibuk opened with, then follows a change without reopening", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open({ appearance: { colorScheme: "dark", eink: true } });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(drawnRoot().dataset.colorScheme).toBe("dark");
    expect(drawnRoot().dataset.eink).toBe("true");

    // The author turns to page 2; the change must redraw the app, not the Document.
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 12"));

    frame.port.deliver({ kind: "appearance", appearance: { colorScheme: "light", eink: false } });
    await vi.waitFor(() => expect(drawnRoot().dataset.colorScheme).toBe("light"));
    expect(drawnRoot().dataset.eink).toBe("false");
    expect(el("page-indicator").textContent).toBe("2 of 12");
    expect(stub.documents).toHaveLength(1);
    expect(frame.port.messages.filter((message) => message.kind === "ready")).toHaveLength(1);
  });
});

describe("PDF range reads", () => {
  // #1004: pdf.js reads every top-level page dict to find the last page of a
  // flat page tree, one range chunk each; at 1 MB a 50 MB scan read the whole
  // file before its first page. pdf.js's own 64 KB default reads a tenth of it.
  it("asks pdf.js for chunks no larger than its 64 KB default", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(stub.documents[0].rangeChunkSize).toBe(65536);
  });
});

describe("toolbar and paging", () => {
  /** The canvas drawn into a page's slot, once it has rendered. */
  const slotCanvas = (index: number) =>
    document.querySelector<HTMLCanvasElement>(`.pdf-page[data-page="${index}"] canvas`);

  it("names every reading bar button for screen readers, drawing the shared kit, with no text", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    await showBars(userEvent.setup());
    // The Reading Theme swatches ("A") and Text settings ("Aa") draw text (#953).
    const buttons = Array.from(
      document.querySelectorAll(
        '.reading-bar button:not([role="radio"]):not(#text-settings-toggle)'
      )
    );
    expect(buttons.length).toBeGreaterThan(5);
    for (const button of buttons) {
      expect(button.getAttribute("aria-label"), button.id).toBeTruthy();
      expect(button.classList.contains("kit-icon-button__button"), button.id).toBe(true);
      expect(button.textContent?.trim(), button.id).toBe("");
    }
  });

  it("turns pages by tapping the page's edges, and the first page's Previous does nothing", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    vi.spyOn(el("viewer"), "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 800 })
    );
    const user = userEvent.setup();
    const tap = (clientX: number) =>
      user.pointer([{ keys: "[TouchA]", target: el("viewer"), coords: { clientX, clientY: 400 } }]);
    await tap(10);
    expect(indicator.textContent).toBe("1 of 12");
    await tap(390);
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
    await tap(390);
    await vi.waitFor(() => expect(indicator.textContent).toBe("3 of 12"));
    await tap(10);
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
  });

  it("keeps a drawn page in the document while another page shows, so going back is never blank", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(slotCanvas(0)).not.toBeNull());
    const first = slotCanvas(0);
    const user = userEvent.setup();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 12"));
    expect(first?.isConnected).toBe(true);
    expect(first?.closest(".pdf-page")?.hasAttribute("hidden")).toBe(true);
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(slotCanvas(0)).toBe(first);
    expect(first?.closest(".pdf-page")?.hasAttribute("hidden")).toBe(false);
  });

  it("does not turn the page when the mouse clicks the edge of the page", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    vi.spyOn(el("viewer"), "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 800 })
    );
    await userEvent
      .setup()
      .pointer([
        { keys: "[MouseLeft]", target: el("viewer"), coords: { clientX: 980, clientY: 400 } },
      ]);
    expect(el("page-indicator").textContent).toBe("1 of 12");
  });

  it("turns one page per wheel gesture at the page's edge, and zooms with Ctrl", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    frame = loadFrame(createPdfStub());
    frame.open();
    const indicator = el("page-indicator");
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    const wheel = (init: WheelEventInit) => {
      const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
      el("viewer").dispatchEvent(event);
      return event;
    };
    expect(wheel({ deltaY: 100 }).defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(indicator.textContent).toBe("2 of 12"));
    now += 16;
    wheel({ deltaY: 100 });
    expect(indicator.textContent).toBe("2 of 12");
    now += 1000;
    wheel({ deltaY: -100 });
    await vi.waitFor(() => expect(indicator.textContent).toBe("1 of 12"));
    now += 1000;
    const user = userEvent.setup();
    const zoom = await zoomShown(user);
    expect(wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true);
    await vi.waitFor(async () => expect(await zoomShown(user)).not.toBe(zoom));
    expect(indicator.textContent).toBe("1 of 12");
  });

  it("switches to Continuous scroll and back, remembering the choice", async () => {
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    const shown = () => document.querySelectorAll(".pdf-page:not([hidden])").length;
    expect(shown()).toBe(1);
    const user = userEvent.setup();
    await openReadingMenu(user);
    const continuous = () =>
      within(document.body).getByRole("menuitemcheckbox", { name: LABELS.continuousScroll });
    await user.click(continuous());
    await vi.waitFor(() => expect(shown()).toBe(12));
    expect(continuous().getAttribute("aria-checked")).toBe("true");
    expect(frame.port.messages).toContainEqual(
      expect.objectContaining({
        kind: "settings",
        settings: expect.objectContaining({ pdfLayout: "continuous" }),
      })
    );
    frame.port.deliver({ kind: "command", id: "lastPage" });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("12 of 12"));
    expect(shown()).toBe(12);
    frame.port.deliver({ kind: "command", id: "toggleContinuousScroll" });
    await vi.waitFor(() => expect(shown()).toBe(1));
    expect(el("page-indicator").textContent).toBe("12 of 12");
    expect(continuous().getAttribute("aria-checked")).toBe("false");
  });

  it("opens in Continuous scroll when the settings say so", async () => {
    frame = loadFrame(createPdfStub());
    frame.open({
      settings: { fontSize: 100, lineWidth: "medium", pdfFit: "width", pdfLayout: "continuous" },
    });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(document.querySelectorAll(".pdf-page:not([hidden])")).toHaveLength(12);
  });

  it("asks the host for full screen from the button and F, and follows the host's answer", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    frame = loadFrame(createPdfStub());
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    const user = userEvent.setup();
    await showBars(user);
    const toggle = el("fullscreen-toggle");
    expect(toggle.getAttribute("aria-label")).toBe(LABELS.fullScreen);
    await user.click(toggle);
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: true }, "*");
    // Nothing changes until the host answers.
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    const answer = (on: boolean) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { kind: "frame-fullscreen-state", on },
          source: window,
        })
      );
    answer(true);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe(LABELS.exitFullScreen);
    // Escape hides the bars first, then leaves full screen, never the Document.
    await user.keyboard("{Escape}");
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: true }, "*");
    await user.keyboard("{Escape}");
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: false }, "*");
    expect(frame.port.messages.some((message) => message.kind === "back")).toBe(false);
    answer(false);
    await user.keyboard("f");
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: true }, "*");
  });
});

describe("reading chrome (#950)", () => {
  const OUTLINE = [
    { title: "Chapter I", dest: [0] },
    { title: "Chapter II", dest: [3] },
    { title: "Chapter III", dest: [6] },
  ];
  // `loadFrame` replaces the body, so queries go through the live one.
  const page = () => within(document.body);
  const toolbar = () => page().queryByRole("banner", { name: LABELS.readingToolbar });
  const controls = () => page().queryByRole("region", { name: LABELS.readingControls });
  const status = () => page().queryByRole("status", { name: LABELS.readingStatus });

  async function openWithChapters(options: Record<string, unknown> = {}) {
    frame = loadFrame(createPdfStub({ outline: OUTLINE }));
    frame.open(options);
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    await vi.waitFor(() => expect(status()?.textContent).toContain("Chapter I"));
  }

  function setWidth(width: number) {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    window.dispatchEvent(new Event("resize"));
  }

  afterEach(() => setWidth(1024));

  it("opens a Document with only the page and the status bar", async () => {
    await openWithChapters();
    expect(toolbar()).toBeNull();
    expect(controls()).toBeNull();
    const bar = status();
    expect(bar).not.toBeNull();
    expect(bar?.textContent).toContain("Chapter I");
    expect(bar?.textContent).toContain("p. 1 of 12");

    // With the bars hidden the page itself takes focus, named for the chapter.
    // (jsdom ignores `inert`, so Tab may stop on hidden bar buttons first here.)
    const main = page().getByRole("main", { name: "Dune, Chapter I" });
    const tabber = userEvent.setup();
    for (let step = 0; step < 20 && document.activeElement !== main; step += 1) await tabber.tab();
    expect(document.activeElement).toBe(main);
  });

  it("toggles the bars by a center tap, Enter on the page, and M", async () => {
    await openWithChapters();
    vi.spyOn(el("viewer"), "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 800 })
    );
    const user = userEvent.setup();
    const tap = (clientX: number, clientY: number) =>
      user.pointer([{ keys: "[TouchA]", target: el("viewer"), coords: { clientX, clientY } }]);
    await tap(200, 400);
    expect(toolbar()).not.toBeNull();
    expect(controls()).not.toBeNull();
    await tap(200, 400);
    expect(toolbar()).toBeNull();
    // The top band and the side columns are not the center cell.
    await tap(200, 40);
    expect(toolbar()).toBeNull();
    await tap(390, 400);
    expect(toolbar()).toBeNull();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 12"));

    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("{Enter}");
    expect(toolbar()).not.toBeNull();
    await user.keyboard("{Enter}");
    expect(toolbar()).toBeNull();
    await user.keyboard("m");
    expect(toolbar()).not.toBeNull();
    await user.keyboard("M");
    expect(toolbar()).toBeNull();

    frame?.port.deliver({ kind: "command", id: "toggleReadingBars" });
    expect(toolbar()).not.toBeNull();
  });

  it("closes the top layer on Escape, then hides the bars, and never leaves the Document", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.sidePanelToggle })
    );
    await vi.waitFor(() =>
      expect(page().getByRole("treeitem", { name: "Chapter I" })).toBeTruthy()
    );
    await user.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(page().queryByRole("treeitem", { name: "Chapter I" })).toBeNull()
    );
    expect(toolbar()).not.toBeNull();

    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.moreOptions })
    );
    expect(page().getByRole("menu", { name: LABELS.moreOptions })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(page().queryByRole("menu", { name: LABELS.moreOptions })).toBeNull();
    expect(toolbar()).not.toBeNull();

    await user.keyboard("{Escape}");
    expect(toolbar()).toBeNull();
    await user.keyboard("{Escape}");
    expect(toolbar()).toBeNull();
    expect(status()).not.toBeNull();
    expect(frame?.port.messages.some((message) => message.kind === "back")).toBe(false);
  });

  it("draws chapter ticks on the scrubber and moves the Reading Position by keys and by dragging", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    const region = controls() as HTMLElement;
    const ticks = Array.from(region.querySelectorAll<HTMLElement>(".reading-scrubber__tick"));
    expect(ticks.map((tick) => tick.style.left)).toEqual(["0%", "25%", "50%"]);

    const slider = within(region).getByRole("slider", { name: LABELS.scrubber });
    expect(slider.getAttribute("aria-valuetext")).toBe("Page 1 of 12, Chapter I");
    slider.focus();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 12"));
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("12 of 12"));
    expect(slider.getAttribute("aria-valuetext")).toBe("Page 12 of 12, Chapter III");
    await user.keyboard("{Home}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));

    fireEvent.input(slider, { target: { value: "5" } });
    expect(within(region).getByText("p. 5 of 12")).toBeTruthy();
    fireEvent.change(slider, { target: { value: "5" } });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("5 of 12"));
    expect(within(region).getByText("Chapter II")).toBeTruthy();

    await user.click(within(region).getByRole("button", { name: LABELS.nextChapter }));
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("7 of 12"));
    await user.click(within(region).getByRole("button", { name: LABELS.previousChapter }));
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("4 of 12"));
    frame?.port.deliver({ kind: "command", id: "previousChapter" });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
  });

  it("shows the bars when a mouse nears the top or bottom edge on Wide, never on Narrow", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    const height = window.innerHeight;
    await user.pointer({ target: el("viewer"), coords: { clientX: 500, clientY: height - 20 } });
    expect(controls()).not.toBeNull();
    expect(toolbar()).not.toBeNull();

    // Hover only shows them: a mouse that moves away or leaves the Frame leaves
    // them up, and they hide when the author dismisses them.
    await user.pointer({ target: el("viewer"), coords: { clientX: 500, clientY: height / 2 } });
    expect(toolbar()).not.toBeNull();
    fireEvent.mouseLeave(document.documentElement);
    expect(toolbar()).not.toBeNull();
    await user.keyboard("{Escape}");
    expect(toolbar()).toBeNull();

    setWidth(390);
    await user.pointer({ target: el("viewer"), coords: { clientX: 200, clientY: 30 } });
    expect(toolbar()).toBeNull();
  });

  it("keeps hover-shown bars up while Find or Contents is open and the mouse moves away", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    const height = window.innerHeight;
    await user.pointer({ target: el("viewer"), coords: { clientX: 500, clientY: 20 } });
    const top = within(toolbar() as HTMLElement);

    await user.click(top.getByRole("button", { name: LABELS.find }));
    expect(el("search-bar").hidden).toBe(false);
    await user.pointer({ target: el("viewer"), coords: { clientX: 500, clientY: height / 2 } });
    expect(toolbar()).not.toBeNull();
    // The search bar stays where it opened, so its close button is still under the mouse.
    await user.click(el("search-close"));
    expect(el("search-bar").hidden).toBe(true);
    expect(toolbar()).not.toBeNull();

    await user.click(el("contents-toggle"));
    expect(el("contents").hidden).toBe(false);
    await user.pointer({ target: el("viewer"), coords: { clientX: 500, clientY: height / 2 } });
    expect(toolbar()).not.toBeNull();
    await user.click(el("contents-toggle"));
    expect(el("contents").hidden).toBe(true);
    expect(toolbar()).not.toBeNull();
  });

  it("switches the status bar off from the reading menu and remembers it", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.moreOptions })
    );
    const item = page().getByRole("menuitemcheckbox", { name: LABELS.statusBar });
    expect(item.getAttribute("aria-checked")).toBe("true");
    await user.click(item);
    expect(status()).toBeNull();
    const saved = frame?.port.messages.filter((message) => message.kind === "settings").at(-1);
    expect(saved).toMatchObject({ settings: { statusBar: false } });

    for (const cleanup of frame?.cleanups ?? []) cleanup();
    frame = loadFrame(createPdfStub({ outline: OUTLINE }));
    frame.open({
      settings: { fontSize: 100, lineWidth: "medium", pdfFit: "width", statusBar: false },
    });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    expect(status()).toBeNull();

    // The keyboard switches it back on: End reaches Document stats, the last row;
    // the status bar sits above it, and Enter checks it.
    const again = userEvent.setup();
    await again.keyboard("m");
    await again.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.moreOptions })
    );
    await again.keyboard("{End}{ArrowUp}");
    expect(document.activeElement).toBe(
      page().getByRole("menuitemcheckbox", { name: LABELS.statusBar })
    );
    await again.keyboard("{Enter}");
    await vi.waitFor(() => expect(status()).not.toBeNull());
  });

  it("zooms, fits, and switches Continuous scroll from the reading menu", async () => {
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    const more = () =>
      user.click(
        within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.moreOptions })
      );
    await more();
    await user.click(page().getByRole("menuitemcheckbox", { name: LABELS.continuousScroll }));
    await vi.waitFor(() =>
      expect(
        frame?.port.messages.filter((message) => message.kind === "settings").at(-1)
      ).toMatchObject({ settings: { pdfLayout: "continuous" } })
    );
    // A checkbox row keeps the menu open, so the next row is right there.
    await user.click(page().getByRole("menuitemcheckbox", { name: LABELS.fitPage }));
    expect(
      page().getByRole("menuitemcheckbox", { name: LABELS.fitPage }).getAttribute("aria-checked")
    ).toBe("true");
  });

  it("asks the host for full screen from the bars, and labels the button from the host's answer", async () => {
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.fullScreen })
    );
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: true }, "*");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { kind: "frame-fullscreen-state", on: true },
        source: window,
      })
    );
    expect(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.exitFullScreen })
    ).toBeTruthy();
    frame?.port.deliver({ kind: "command", id: "toggleFullScreen" });
    expect(post).toHaveBeenLastCalledWith({ kind: "frame-fullscreen", on: false }, "*");
  });

  it("draws the Narrow bars as the phone artboard does: Full screen in the bottom bar", async () => {
    setWidth(390);
    await openWithChapters();
    const user = userEvent.setup();
    await user.keyboard("m");
    const top = within(toolbar() as HTMLElement);
    expect(top.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      LABELS.back,
      LABELS.contents,
      LABELS.find,
      LABELS.bookmarkAdd,
      LABELS.moreOptions,
    ]);
    expect(
      within(controls() as HTMLElement).getByRole("button", { name: LABELS.fullScreen })
    ).toBeTruthy();
  });
});

describe("Reading Sessions and time left (#963)", () => {
  const OUTLINE = [
    { title: "Chapter I", dest: [0] },
    { title: "Chapter II", dest: [3] },
    { title: "Chapter III", dest: [6] },
  ];
  const MIN = 60_000;
  const port = () => (frame as Frame).port;
  // A quarter of the twelve pages, one chapter, in nine minutes.
  const SPEED = 0.25 / (9 * MIN);
  const status = () => within(document.body).queryByRole("status", { name: LABELS.readingStatus });

  async function openAt(options: Record<string, unknown> = {}) {
    frame = loadFrame(createPdfStub({ outline: OUTLINE }));
    frame.open(options);
    await vi.waitFor(() => expect(status()?.textContent).toContain("p. "));
  }

  afterEach(() => vi.restoreAllMocks());

  it("shows time left in the chapter from the author's own speed", async () => {
    await openAt({ speed: SPEED });
    await vi.waitFor(() =>
      expect(status()?.textContent).toContain("p. 1 of 12 · 9 min left in chapter")
    );
    // Reading Stats learn a faster speed; the estimate follows.
    port().deliver({ kind: "reading-speed", documentId: "doc-1", speed: SPEED * 2 });
    await vi.waitFor(() => expect(status()?.textContent).toContain("5 min left in chapter"));
    // Another Document's speed changes nothing here.
    port().deliver({ kind: "reading-speed", documentId: "doc-2", speed: SPEED / 10 });
    await Promise.resolve();
    expect(status()?.textContent).toContain("5 min left in chapter");
  });

  it("counts to the end of the book in the last chapter", async () => {
    await openAt({ speed: SPEED, position: { kind: "page", page: 6, zoom: "width" } });
    await vi.waitFor(() =>
      expect(status()?.textContent).toContain("p. 7 of 12 · 18 min left in book")
    );
  });

  it("shows no estimate until Reading Stats know a speed", async () => {
    await openAt();
    expect(status()?.textContent).toContain("p. 1 of 12");
    expect(status()?.textContent).not.toContain("left");
  });

  it("tells the Worker when Reader stops and starts being the part in use", async () => {
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await openAt();
    const activity = () => port().messages.filter((m) => m.kind === "activity");
    await vi.waitFor(() => expect(activity().at(-1)).toEqual({ kind: "activity", active: true }));
    // Focus moves to a Chapter beside the Frame.
    focused.mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    await vi.waitFor(() => expect(activity().at(-1)).toEqual({ kind: "activity", active: false }));
    focused.mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(activity().at(-1)).toEqual({ kind: "activity", active: true }));
  });

  it("reports input to the Worker, a few seconds apart at most", async () => {
    await openAt();
    const inputs = () => port().messages.filter((m) => m.kind === "reading-input").length;
    const before = inputs();
    const user = userEvent.setup();
    await user.keyboard("{Shift}");
    await user.keyboard("{Shift}");
    expect(inputs()).toBe(before + 1);
  });
});

describe("Tap Zone Layouts (#951)", () => {
  const page = () => within(document.body);
  const toolbar = () => page().queryByRole("banner", { name: LABELS.readingToolbar });
  const indicator = () => el("page-indicator").textContent;
  const SETTINGS = { fontSize: 100, lineWidth: "medium", pdfFit: "width" };

  async function openAt(tapZones: string | undefined, height = 800) {
    // A second open in one test first tears down the Frame before it.
    for (const cleanup of frame?.cleanups ?? []) cleanup();
    frame = loadFrame(createPdfStub());
    frame.open({ settings: { ...SETTINGS, tapZones } });
    await vi.waitFor(() => expect(indicator()).toBe("1 of 12"));
    vi.spyOn(el("viewer"), "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 300, height })
    );
  }

  function setWidth(width: number) {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    window.dispatchEvent(new Event("resize"));
  }

  afterEach(() => setWidth(1024));

  const tap = (user: ReturnType<typeof userEvent.setup>, clientX: number, clientY: number) =>
    user.pointer([{ keys: "[TouchA]", target: el("viewer"), coords: { clientX, clientY } }]);

  const swipe = (user: ReturnType<typeof userEvent.setup>, from: number, to: number) =>
    user.pointer([
      { keys: "[TouchA>]", target: el("viewer"), coords: { clientX: from, clientY: 400 } },
      { pointerName: "TouchA", target: el("viewer"), coords: { clientX: to, clientY: 400 } },
      { keys: "[/TouchA]", target: el("viewer"), coords: { clientX: to, clientY: 400 } },
    ]);

  /** What a tap did: the page moved back or forward, or the bars came up. */
  async function tapResult(user: ReturnType<typeof userEvent.setup>, x: number, y: number) {
    const before = Number(indicator()?.split(" ")[0]);
    await tap(user, x, y);
    if (toolbar() !== null) {
      await user.keyboard("{Escape}");
      return "M";
    }
    const after = Number(indicator()?.split(" ")[0]);
    return after > before ? "F" : after < before ? "B" : "-";
  }

  const PRESETS: Array<[string | undefined, string]> = [
    [undefined, "BBF BMF BFF"],
    ["sides", "BBF BMF BFF"],
    ["updown", "BBB BMF FFF"],
    ["right", "FFB FMB FFF"],
    ["left", "BFF BMF FFF"],
    ["off", "--- -M- ---"],
  ];

  it.each(PRESETS)("sends each of the nine cells' action in %s", async (layout, expected) => {
    await openAt(layout);
    const user = userEvent.setup();
    // Start mid-Document so a Back tap has somewhere to go.
    for (let step = 0; step < 5; step += 1) await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator()).toBe("6 of 12"));
    const rows = [];
    for (const y of [40, 400, 760]) {
      let row = "";
      for (const x of [50, 150, 250]) row += await tapResult(user, x, y);
      rows.push(row);
    }
    expect(rows.join(" ")).toBe(expected);
  });

  it.each([400, 800, 1600])("keeps the bands 96 px on a %i px page", async (height) => {
    await openAt("sides", height);
    const user = userEvent.setup();
    for (let step = 0; step < 5; step += 1) await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(indicator()).toBe("6 of 12"));
    // The middle column: Back in the top band, the menu in the middle row,
    // Forward in the bottom band.
    expect(await tapResult(user, 150, 95)).toBe("B");
    expect(await tapResult(user, 150, 97)).toBe("M");
    expect(await tapResult(user, 150, height - 97)).toBe("M");
    expect(await tapResult(user, 150, height - 95)).toBe("F");
  });

  it("turns pages by swiping, and Off turns none while the center still opens the menu", async () => {
    await openAt("sides");
    const user = userEvent.setup();
    await swipe(user, 250, 50);
    await vi.waitFor(() => expect(indicator()).toBe("2 of 12"));
    await swipe(user, 50, 250);
    await vi.waitFor(() => expect(indicator()).toBe("1 of 12"));

    await openAt("off");
    const off = userEvent.setup();
    await swipe(off, 250, 50);
    await tap(off, 280, 400);
    await tap(off, 280, 780);
    expect(indicator()).toBe("1 of 12");
    await tap(off, 150, 400);
    expect(toolbar()).not.toBeNull();
  });

  it("shows the volume-key note after the swipes note, in every layout, where the keys turn pages (Android)", async () => {
    await openAt(undefined);
    frame?.port.deliver({ kind: "volume-keys", delivered: true });
    frame?.port.deliver({ kind: "command", id: "chooseTapZoneLayout" });
    const dialog = page().getByRole("dialog", { name: LABELS.tapZoneLayout });
    const notes = Array.from(dialog.querySelectorAll(".tap-zone-picker__notes li"), (li) =>
      li.textContent?.trim()
    );
    expect(notes).toEqual([LABELS.tapZoneSwipes, LABELS.tapZoneVolumeKeys]);

    const user = userEvent.setup();
    within(dialog).getByRole("radio", { name: LABELS.tapZoneSides }).focus();
    await user.keyboard("{End}");
    expect(page().getByRole("dialog").textContent).toContain(LABELS.tapZoneOffNote);
    expect(page().getByRole("dialog").textContent).toContain(LABELS.tapZoneVolumeKeys);
  });

  it("leaves the volume-key note out where the keys only change the volume (web and desktop)", async () => {
    await openAt(undefined);
    frame?.port.deliver({ kind: "volume-keys", delivered: false });
    frame?.port.deliver({ kind: "command", id: "chooseTapZoneLayout" });
    const dialog = page().getByRole("dialog", { name: LABELS.tapZoneLayout });
    expect(dialog.textContent).toContain(LABELS.tapZoneSwipes);
    expect(dialog.textContent).not.toContain(LABELS.tapZoneVolumeKeys);
  });

  it("picks a layout by keyboard over the preview, remembers it, and opens from its Command", async () => {
    await openAt(undefined);
    const user = userEvent.setup();
    await tap(user, 150, 400);
    setWidth(390);
    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.moreOptions })
    );
    await user.click(page().getByRole("menuitem", { name: new RegExp(LABELS.tapZoneLayout) }));
    const sheet = page().getByRole("dialog", { name: LABELS.tapZoneLayout });
    const group = within(sheet).getByRole("radiogroup", { name: LABELS.tapZoneLayout });
    const sides = within(group).getByRole("radio", { name: LABELS.tapZoneSides });
    expect(sides.getAttribute("aria-checked")).toBe("true");
    const preview = page().getByRole("img", { name: LABELS.tapZonePreview });
    expect(preview.textContent).toBe(
      [LABELS.tapZoneBack, LABELS.tapZoneBack, LABELS.tapZoneForward]
        .concat([LABELS.tapZoneBack, LABELS.tapZoneMenu, LABELS.tapZoneForward])
        .concat([LABELS.tapZoneBack, LABELS.tapZoneForward, LABELS.tapZoneForward])
        .join("")
    );
    expect(sheet.textContent).toContain(LABELS.tapZoneSwipes);

    sides.focus();
    await user.keyboard("{ArrowRight}");
    const updown = within(group).getByRole("radio", { name: LABELS.tapZoneUpDown });
    expect(document.activeElement).toBe(updown);
    expect(updown.getAttribute("aria-checked")).toBe("true");
    expect(page().getByRole("img", { name: LABELS.tapZonePreview }).textContent).toContain(
      LABELS.tapZoneBack.repeat(4)
    );
    await user.keyboard("{End}");
    expect(
      within(group).getByRole("radio", { name: LABELS.tapZoneOff }).getAttribute("aria-checked")
    ).toBe("true");
    expect(page().getByRole("dialog").textContent).toContain(LABELS.tapZoneOffNote);
    await user.keyboard("{Home}{ArrowRight}");
    const saved = frame?.port.messages.filter((message) => message.kind === "settings").at(-1);
    expect(saved).toMatchObject({ settings: { tapZones: "updown" } });

    await user.keyboard("{Escape}");
    expect(page().queryByRole("dialog")).toBeNull();
    expect(page().queryByRole("img", { name: LABELS.tapZonePreview })).toBeNull();

    // The choice is remembered: the next open taps by it, and the Command
    // brings the picker back with it checked, here as a Wide Dialog.
    await openAt("updown");
    setWidth(1024);
    frame?.port.deliver({ kind: "command", id: "chooseTapZoneLayout" });
    const dialog = page().getByRole("dialog", { name: LABELS.tapZoneLayout });
    expect(
      within(dialog).getByRole("radio", { name: LABELS.tapZoneUpDown }).getAttribute("aria-checked")
    ).toBe("true");
    await user.click(within(dialog).getByRole("button", { name: LABELS.done }));
    expect(page().queryByRole("dialog")).toBeNull();
  });
});

describe("a page shown again", () => {
  it("paints its saved bitmap back, since WebKit can drop a hidden canvas's pixels", async () => {
    const bitmap = { close: vi.fn() };
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => bitmap)
    );
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    try {
      frame = loadFrame(createPdfStub());
      frame.open();
      await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
      const user = userEvent.setup();
      await user.keyboard("{ArrowRight}");
      await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 12"));
      drawImage.mockClear();
      await user.keyboard("{ArrowLeft}");
      await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
      await vi.waitFor(() => expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("cover jobs on the Shelf (#948)", () => {
  /** Opens the Frame on the Shelf, as the Worker does while an Import adds Documents. */
  function openShelf(current: Frame): void {
    current.port.deliver({
      kind: "open",
      view: "shelf",
      entry: null,
      position: null,
      settings: { fontSize: 100, lineWidth: "medium", pdfFit: "width" },
      size: 0,
      labels: LABELS,
      language: "en",
      appearance: { colorScheme: "light", eink: false },
      shelf: { status: "ready", entries: [] },
      shelfLabels: null,
    });
  }

  it("draws a PDF's first page for a cover job, reading that Document by its id", async () => {
    const stub = createPdfStub();
    frame = loadFrame(stub);
    openShelf(frame);
    const pdfPort = new FakePdfPort();
    frame.port.deliver({
      kind: "cover-job",
      documentId: "doc-7",
      format: "pdf",
      size: 4096,
      pdf: { displaySource: "export {};", css: "" },
      pdfPort,
    });
    await vi.waitFor(() =>
      expect(frame?.port.messages.find((message) => message.kind === "cover")).toEqual({
        kind: "cover",
        documentId: "doc-7",
        coverDataUrl: "data:image/jpeg;base64,COVER",
      })
    );
    const reads = frame.port.messages.filter((message) => message.kind === "read");
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((read) => read.documentId === "doc-7")).toBe(true);
    expect(pdfPort.start).toHaveBeenCalled();
    // #1004: a cover reads small chunks too, or a flat page tree reads the whole file.
    expect(stub.documents[0].rangeChunkSize).toBe(65536);
  });
});

describe("Reading Themes and E-ink reading (#953)", () => {
  const SETTINGS = { fontSize: 100, lineWidth: "medium", pdfFit: "width" };
  const root = () => document.documentElement;
  const controls = () =>
    within(within(document.body).getByRole("region", { name: LABELS.readingControls }));
  const themes = () => controls().getByRole("radiogroup", { name: LABELS.readingTheme });
  const checked = () =>
    within(themes())
      .getAllByRole("radio")
      .find((radio) => radio.getAttribute("aria-checked") === "true");
  const storedThemes = () =>
    frame?.port.messages
      .filter((message) => message.kind === "settings")
      .map((message) => (message.settings as { readingTheme?: string }).readingTheme) ?? [];
  const name = (theme: string) => LABELS.readingThemeName.replace("{{theme}}", theme);

  async function openWith(readingTheme: string | undefined, eink = false) {
    frame = loadFrame(createPdfStub());
    frame.open({
      settings: { ...SETTINGS, readingTheme },
      appearance: { colorScheme: "light", eink },
    });
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
  }

  it("offers four swatches and switches the theme by arrow keys, remembering it", async () => {
    await openWith("light");
    expect(root().dataset.readingTheme).toBe("light");
    const user = userEvent.setup();
    await showBars(user);
    expect(
      within(themes())
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label"))
    ).toEqual([name("Light"), name("Sepia"), name("Dark"), name("Black")]);
    await user.click(within(themes()).getByRole("radio", { name: name("Light") }));
    await user.keyboard("{ArrowRight}");
    expect(checked()?.getAttribute("aria-label")).toBe(name("Sepia"));
    expect(document.activeElement).toBe(checked());
    expect(root().dataset.readingTheme).toBe("sepia");
    await user.keyboard("{End}");
    expect(root().dataset.readingTheme).toBe("black");
    expect(storedThemes().at(-1)).toBe("black");
  });

  it("opens the text settings sheet from Aa, its Command, and Escape closes it", async () => {
    await openWith("dark");
    const user = userEvent.setup();
    await showBars(user);
    await user.click(controls().getByRole("button", { name: LABELS.textSettings }));
    const sheet = within(document.body).getByRole("dialog", { name: LABELS.textSettings });
    expect(within(sheet).getByText(LABELS.readingThemeScope)).not.toBeNull();
    const row = within(sheet).getByRole("radiogroup", { name: LABELS.readingTheme });
    await user.click(within(row).getByRole("radio", { name: name("Sepia") }));
    expect(root().dataset.readingTheme).toBe("sepia");
    expect(storedThemes().at(-1)).toBe("sepia");
    await user.keyboard("{Escape}");
    expect(within(document.body).queryByRole("dialog", { name: LABELS.textSettings })).toBeNull();
    frame?.port.deliver({ kind: "command", id: "textSettings" });
    await vi.waitFor(() =>
      expect(
        within(document.body).queryByRole("dialog", { name: LABELS.textSettings })
      ).not.toBeNull()
    );
  });

  it.each([
    ["light", "light", LABELS.readingThemeLight],
    ["sepia", "light", LABELS.readingThemeLight],
    ["dark", "black", LABELS.readingThemeBlack],
    ["black", "black", LABELS.readingThemeBlack],
  ])("in E-ink Mode shows a stored %s as %s and keeps the stored choice", async (stored, shown, label) => {
    await openWith(stored, true);
    expect(root().dataset.readingTheme).toBe(shown);
    const user = userEvent.setup();
    await showBars(user);
    expect(
      within(themes())
        .getAllByRole("radio")
        .map((radio) => radio.textContent)
    ).toEqual([LABELS.readingThemeLight, LABELS.readingThemeBlack]);
    expect(checked()?.textContent).toBe(label);
    expect(storedThemes()).toEqual([]);
    // E-ink Mode goes off: the stored Reading Theme comes back.
    frame?.port.deliver({ kind: "appearance", appearance: { colorScheme: "light", eink: false } });
    await vi.waitFor(() => expect(root().dataset.readingTheme).toBe(stored));
    expect(within(themes()).getAllByRole("radio")).toHaveLength(4);
  });

  it("chooses Black in E-ink Mode by keyboard", async () => {
    await openWith("sepia", true);
    const user = userEvent.setup();
    await showBars(user);
    await user.click(within(themes()).getByRole("radio", { name: LABELS.readingThemeLight }));
    await user.keyboard("{ArrowRight}");
    expect(root().dataset.readingTheme).toBe("black");
    expect(storedThemes().at(-1)).toBe("black");
  });

  it("leaves the Shelf in Maibuk's Light or Dark", async () => {
    await openWith("sepia");
    frame?.open({ view: "shelf", entry: null, shelf: { status: "ready", entries: [] } });
    await vi.waitFor(() => expect(root().dataset.readingTheme).toBeUndefined());
  });
});

describe("Bookmarks in a PDF (#958)", () => {
  const stored = () =>
    (frame?.port.messages.filter((message) => message.kind === "bookmarks").at(-1)?.bookmarks ??
      null) as { id: string; position: unknown; where: string; text: string }[] | null;
  const toggle = () => el("bookmark-toggle") as HTMLButtonElement;
  const rows = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>("#bookmarks-panel .bookmark__jump"));

  async function openPdf(options: Record<string, unknown> = {}) {
    frame = loadFrame(createPdfStub({ outline: [{ title: "Chapter One", dest: [0] }] }));
    frame.open(options);
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 12"));
    return userEvent.setup();
  }

  it("B adds a Bookmark at the page, stored with the page locator, and B again removes it", async () => {
    const user = await openPdf();
    expect(toggle().getAttribute("aria-label")).toBe(LABELS.bookmarkAdd);
    await user.keyboard("{ArrowRight}{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("3 of 12"));
    await user.keyboard("b");
    expect(stored()).toHaveLength(1);
    expect(stored()?.[0]).toMatchObject({ position: { kind: "page", page: 2 }, text: "" });
    expect(stored()?.[0].where).toContain("p. 3");
    await vi.waitFor(() => expect(toggle().getAttribute("aria-pressed")).toBe("true"));
    expect(toggle().getAttribute("aria-label")).toBe(LABELS.bookmarkRemove);

    await user.keyboard("b");
    expect(stored()).toEqual([]);
    await vi.waitFor(() => expect(toggle().getAttribute("aria-pressed")).toBe("false"));
  });

  it("Shift+B lists the Bookmarks; a row jumps to its page and its button removes it", async () => {
    const user = await openPdf({
      bookmarks: [
        {
          id: "b1",
          position: { kind: "page", page: 6, zoom: "width" },
          createdAt: Date.now(),
          where: "p. 7",
          text: "",
        },
        {
          id: "b2",
          position: { kind: "page", page: 0, zoom: "width" },
          createdAt: 1,
          where: "p. 1",
          text: "",
        },
      ],
    });
    await user.keyboard("{Shift>}B{/Shift}");
    expect(el("contents").hidden).toBe(false);
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    expect(
      within(document.body)
        .getByRole("tab", { name: LABELS.bookmarks })
        .getAttribute("aria-selected")
    ).toBe("true");
    expect(
      within(document.body).getByText(fill(LABELS.bookmarksCountOther, { count: 2 }))
    ).not.toBeNull();
    expect(within(document.body).getByText(LABELS.bookmarkToday)).not.toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(rows()[0]));
    // The page on screen is b2's: its row says "here".
    expect(rows()[1].textContent).toContain(fill(LABELS.bookmarkHere, { where: "p. 1" }));

    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("7 of 12"));

    await user.click(
      within(document.body).getByRole("button", {
        name: fill(LABELS.bookmarkRemoveNamed, { where: "p. 7" }),
      })
    );
    expect(stored()?.map((bookmark) => bookmark.id)).toEqual(["b2"]);
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(
      within(document.body).getByRole("button", {
        name: fill(LABELS.bookmarkRemoveNamed, { where: "p. 1" }),
      })
    );
    await vi.waitFor(() =>
      expect(within(document.body).getByText(LABELS.bookmarksEmpty)).not.toBeNull()
    );
  });

  it("T shows Contents, Shift+B switches to Bookmarks, and the same key again closes the panel", async () => {
    const user = await openPdf();
    await user.keyboard("t");
    expect(el("contents").hidden).toBe(false);
    await vi.waitFor(() =>
      expect(
        within(document.body)
          .getByRole("tab", { name: LABELS.contents })
          .getAttribute("aria-selected")
      ).toBe("true")
    );
    await user.keyboard("{Shift>}B{/Shift}");
    await vi.waitFor(() =>
      expect(within(document.body).getByText(LABELS.bookmarksEmpty)).not.toBeNull()
    );
    expect(el("contents").hidden).toBe(false);
    await user.keyboard("{Shift>}B{/Shift}");
    expect(el("contents").hidden).toBe(true);
    await user.keyboard("t");
    await user.keyboard("t");
    expect(el("contents").hidden).toBe(true);
  });

  it("says the Bookmarks could not be loaded, and B adds none, when the Worker sends null", async () => {
    const user = await openPdf({ bookmarks: null });
    await user.keyboard("b");
    expect(stored()).toBeNull();
    await user.keyboard("{Shift>}B{/Shift}");
    await vi.waitFor(() =>
      expect(within(document.body).getByRole("alert").textContent).toBe(LABELS.bookmarksError)
    );
  });
});

describe("Highlights in a PDF with a text layer (#960)", () => {
  /** The range the test selected, handed to the Frame through its test hook. */
  let pick: Range | null = null;
  const hooks = { selectionRange: () => pick?.cloneRange() ?? null };
  const shownLayer = () =>
    el("stage").querySelector(".pdf-page:not([hidden]) .textLayer") as HTMLElement;
  const menu = () => within(document.body).queryByRole("toolbar", { name: LABELS.selectionMenu });
  const swatch = (color: string) =>
    within(menu() as HTMLElement).getByRole("button", {
      name: fill(LABELS.highlightWith, { color: color.toLocaleLowerCase() }),
    });
  const stored = () =>
    (frame?.port.messages.filter((message) => message.kind === "highlights").at(-1)?.highlights ??
      null) as Record<string, unknown>[] | null;
  const marked = (root: ParentNode = el("stage")) =>
    Array.from(root.querySelectorAll(".reader-hl"))
      .map((mark) => mark.textContent)
      .join("");
  const SAVED = {
    id: "h1",
    section: 0,
    start: 4,
    end: 9,
    color: "green",
    note: "",
    text: "spice",
    where: "p. 1",
    createdAt: 1,
  };

  function select(needle: string) {
    const layer = shownLayer();
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const at = node.data.indexOf(needle);
      if (at === -1) continue;
      pick = document.createRange();
      pick.setStart(node, at);
      pick.setEnd(node, at + needle.length);
      return;
    }
    throw new Error(`no "${needle}" on the page`);
  }

  async function openPdf(options: Record<string, unknown> = {}, text = "the spice must flow") {
    pick = null;
    frame = loadFrame(createPdfStub({ pages: 4, text: () => text }), 4096, hooks);
    frame.open(options);
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 4"));
    await vi.waitFor(() => expect(shownLayer()?.textContent).toBe(text));
    return userEvent.setup();
  }

  it("highlights a selection from the menu, then notes and deletes it from a tap", async () => {
    const user = await openPdf();
    select("spice");
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await vi.waitFor(() => expect(document.activeElement).toBe(swatch(LABELS.colorYellow)));
    await user.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(stored()).toEqual([
        expect.objectContaining({ section: 0, start: 4, end: 9, color: "yellow", text: "spice" }),
      ])
    );
    expect(menu()).toBeNull();
    expect(marked(shownLayer())).toBe("spice");

    pick = null;
    const mark = shownLayer().querySelector(".reader-hl") as HTMLElement;
    await user.click(mark);
    const dialog = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
    );
    await user.type(within(dialog).getByLabelText(LABELS.highlightNote), "Melange.");
    await user.click(within(dialog).getByRole("button", { name: LABELS.highlightSave }));
    await vi.waitFor(() =>
      expect(stored()).toEqual([expect.objectContaining({ note: "Melange." })])
    );
    expect(shownLayer().querySelector(".reader-hl-dot")).not.toBeNull();

    await user.click(shownLayer().querySelector(".reader-hl") as HTMLElement);
    const again = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
    );
    await user.click(within(again).getByRole("button", { name: LABELS.highlightDelete }));
    await vi.waitFor(() => expect(stored()).toEqual([]));
    expect(marked()).toBe("");
  });

  it("highlights Find's current match by keyboard alone", async () => {
    const user = await openPdf();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "must");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 4"));
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await vi.waitFor(() => expect(document.activeElement).toBe(swatch(LABELS.colorYellow)));
    await user.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(stored()).toEqual([expect.objectContaining({ section: 0, start: 10, end: 14 })])
    );
  });

  it("redraws a saved Highlight after a zoom, a fit change, and Continuous scroll", async () => {
    const user = await openPdf({ highlights: [SAVED] });
    await vi.waitFor(() => expect(marked(shownLayer())).toBe("spice"));
    // pdf.js sizes the layer's text from the scale, so the marks sit on the drawn glyphs.
    const scaleOf = () => Number(shownLayer().style.getPropertyValue("--total-scale-factor"));
    expect(scaleOf()).toBeGreaterThan(0);
    const before = scaleOf();
    await user.keyboard("=");
    await vi.waitFor(() => expect(scaleOf()).toBeGreaterThan(before));
    expect(marked(shownLayer())).toBe("spice");
    frame?.port.deliver({ kind: "command", id: "toggleContinuousScroll" });
    await vi.waitFor(() =>
      expect(document.querySelectorAll(".pdf-page:not([hidden])").length).toBe(4)
    );
    // Only the first page carries it, at the same words.
    await vi.waitFor(() => expect(marked()).toBe("spice"));
    expect(marked(el("stage").querySelector('.pdf-page[data-page="0"]') as HTMLElement)).toBe(
      "spice"
    );
    await openReadingMenu(user);
    await user.click(within(document.body).getByRole("menuitemcheckbox", { name: LABELS.fitPage }));
    await vi.waitFor(() => expect(marked()).toBe("spice"));
  });

  it("offers no selection menu on a scanned PDF, which has no text layer", async () => {
    const user = await openPdf({}, "");
    pick = document.createRange();
    pick.selectNodeContents(shownLayer());
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(menu()).toBeNull();
    frame?.port.deliver({ kind: "command", id: "highlightSelection" });
    expect(stored()).toBeNull();
  });

  describe("the Highlights list (#961)", () => {
    const NOTED = {
      ...SAVED,
      id: "h2",
      section: 2,
      start: 0,
      end: 3,
      color: "pink",
      text: "the",
      note: "Opening.",
      where: "p. 3",
    };
    const panel = () => el("highlights-panel") as HTMLElement;
    const jumps = () =>
      Array.from(panel().querySelectorAll<HTMLButtonElement>(".highlights__jump"));
    const exports = () =>
      frame?.port.messages.filter((message) => message.kind === "highlights-export") ?? [];

    it("Shift+H lists every Highlight with its note in Document order, and Shift+H again closes", async () => {
      const user = await openPdf({ highlights: [NOTED, SAVED] });
      await user.keyboard("{Shift>}H{/Shift}");
      expect(el("contents").hidden).toBe(false);
      await vi.waitFor(() => expect(jumps()).toHaveLength(2));
      expect(
        within(document.body)
          .getByRole("tab", { name: LABELS.highlights })
          .getAttribute("aria-selected")
      ).toBe("true");
      expect(jumps().map((row) => row.textContent)).toEqual(["spicep. 1", "theOpening.p. 3"]);
      expect(
        within(panel()).getByText(fill(LABELS.highlightsCountOther, { count: 2, notes: 1 }))
      ).not.toBeNull();
      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() => expect(el("contents").hidden).toBe(true));
    });

    it("says how to add one when the Document has none", async () => {
      const user = await openPdf();
      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() =>
        expect(within(panel()).getByText(LABELS.highlightsEmpty)).not.toBeNull()
      );
      expect(
        within(panel()).queryByRole("button", { name: LABELS.highlightsSendToNote })
      ).toBeNull();
    });

    it("filters by color", async () => {
      const user = await openPdf({ highlights: [NOTED, SAVED] });
      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() => expect(jumps()).toHaveLength(2));
      await user.click(within(panel()).getByRole("button", { name: LABELS.colorPink }));
      expect(jumps().map((row) => row.textContent)).toEqual(["theOpening.p. 3"]);
      await user.click(within(panel()).getByRole("button", { name: LABELS.colorBlue }));
      expect(
        within(panel()).getByText(fill(LABELS.highlightsNoMatch, { color: LABELS.colorBlue }))
      ).not.toBeNull();
      await user.click(within(panel()).getByRole("button", { name: LABELS.highlightsAll }));
      expect(jumps()).toHaveLength(2);
    });

    it("a row jumps to its page and opens the note editor, which edits and deletes it", async () => {
      const user = await openPdf({ highlights: [NOTED, SAVED] });
      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() => expect(jumps()).toHaveLength(2));
      await user.click(jumps()[1]);
      await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("3 of 4"));
      const dialog = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
      );
      const note = within(dialog).getByLabelText(LABELS.highlightNote);
      await user.clear(note);
      await user.type(note, "Changed.");
      await user.click(within(dialog).getByRole("button", { name: LABELS.highlightSave }));
      await vi.waitFor(() =>
        expect(stored()).toEqual([
          expect.objectContaining({ id: "h1" }),
          expect.objectContaining({ id: "h2", note: "Changed." }),
        ])
      );

      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() => expect(jumps()).toHaveLength(2));
      await user.click(jumps()[0]);
      const again = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
      );
      await user.click(within(again).getByRole("button", { name: LABELS.highlightDelete }));
      await vi.waitFor(() => expect(stored()).toEqual([expect.objectContaining({ id: "h2" })]));
    });

    it("Send to Note and Export Markdown hand the Worker the Highlights in the drawn format", async () => {
      const user = await openPdf({ highlights: [NOTED, SAVED] });
      await user.keyboard("{Shift>}H{/Shift}");
      await vi.waitFor(() => expect(jumps()).toHaveLength(2));
      await user.click(within(panel()).getByRole("button", { name: LABELS.highlightsSendToNote }));
      await user.click(within(panel()).getByRole("button", { name: LABELS.highlightsExport }));
      expect(exports().map((message) => message.target)).toEqual(["note", "markdown"]);
      const [sent] = exports();
      expect(sent.markdown).toContain("> spice");
      expect(sent.markdown).toMatch(/> the\n\nOpening\.\n$/);
      expect(sent.html).toContain("<blockquote><p>the</p></blockquote><p>Opening.</p>");
      frame?.port.deliver({ kind: "command", id: "exportHighlights" });
      expect(exports()).toHaveLength(3);
    });
  });
});
