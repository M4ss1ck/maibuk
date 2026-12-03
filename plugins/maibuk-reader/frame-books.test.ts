// @vitest-environment jsdom
/**
 * Reader's Flowing view and Page view for books (#653) in jsdom: the real
 * `assets/ui/reader.js` and `assets/ui/sanitizer.js` against the real markup,
 * foliate's real bundled parsers, the real DOMPurify build, and a stand-in
 * Worker that answers `read`, `zip-list`, and `zip-entry` from a committed
 * fixture. Layout is the one seam: jsdom lays nothing out, so each test supplies
 * a section page count through `__readerTestHooks.measureFlow`. Every behavior
 * is driven by key presses or Commands and asserted on what the Frame drew or
 * posted.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error -- vendored plain JavaScript, no type declarations
import purify from "./vendor/dompurify/purify.es.mjs";
// @ts-expect-error -- vendored plain JavaScript, no type declarations
import * as foliate from "./vendor/foliate/foliate-parsers.min.mjs";
import type {
  FrameShelfEntry,
  FrameShelfLabels,
  FrameShelfState,
  ShelfViewSettings,
} from "./frame/types";
import { afterPreactCleanups, deflatedArchive } from "./test-support";
import { ZipError, openZip } from "./zip";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { fill } from "./frame/shelf-query";

const HERE = __dirname;
const HTML = readFileSync(join(HERE, "assets/ui/reader.html"), "utf8");
const SCRIPT = readFileSync(join(HERE, "assets/ui/reader.js"), "utf8");
const SANITIZER = readFileSync(join(HERE, "assets/ui/sanitizer.js"), "utf8");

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
function shelfLabelsFrom(catalog: Record<string, string>): FrameShelfLabels {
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
    collections: catalog["shelf.frame.collections"],
    newCollection: catalog["shelf.frame.newCollection"],
    newCollectionName: catalog["shelf.frame.newCollectionName"],
    add: catalog["shelf.frame.add"],
    railHint: catalog["shelf.frame.railHint"],
    collection: catalog["shelf.frame.collection"],
    anyCollection: catalog["shelf.frame.anyCollection"],
    collectionChip: catalog["shelf.frame.collectionChip"],
    moreForCollection: catalog["shelf.frame.moreForCollection"],
    collectionName: catalog["shelf.frame.collectionName"],
    create: catalog["shelf.frame.create"],
    renameCollection: catalog["shelf.frame.renameCollection"],
    renameAction: catalog["shelf.frame.renameAction"],
    rename: catalog["shelf.frame.rename"],
    deleteAction: catalog["shelf.frame.deleteAction"],
    deleteCollectionTitle: catalog["shelf.frame.deleteCollectionTitle"],
    deleteCollectionBody: catalog["shelf.frame.deleteCollectionBody"],
    delete: catalog["shelf.frame.delete"],
    duplicateCollection: catalog["shelf.frame.duplicateCollection"],
    noCollections: catalog["shelf.frame.noCollections"],
    importDescription: catalog["shelf.frame.importDescription"],
    importFilesOption: catalog["shelf.frame.importFilesOption"],
    importFilesHint: catalog["shelf.frame.importFilesHint"],
    importFolderOption: catalog["shelf.frame.importFolderOption"],
    importFolderHint: catalog["shelf.frame.importFolderHint"],
    importFolder: catalog["shelf.frame.importFolder"],
    importClose: catalog["shelf.frame.importClose"],
    importProgressLabel: catalog["shelf.frame.importProgressLabel"],
    importCancel: catalog["shelf.frame.importCancel"],
    importViewReport: catalog["shelf.frame.importViewReport"],
    importDismiss: catalog["shelf.frame.importDismiss"],
    importKeepReading: catalog["shelf.frame.importKeepReading"],
    reportTitle: catalog["shelf.frame.reportTitle"],
    reportAdded: catalog["shelf.frame.reportAdded"],
    reportAlreadyOnShelf: catalog["shelf.frame.reportAlreadyOnShelf"],
    reportRelinked: catalog["shelf.frame.reportRelinked"],
    reportRelinkedShort: catalog["shelf.frame.reportRelinkedShort"],
    reportUnreadable: catalog["shelf.frame.reportUnreadable"],
    reportUnreadableHint: catalog["shelf.frame.reportUnreadableHint"],
    reportDetails: catalog["shelf.frame.reportDetails"],
    reportNone: catalog["shelf.frame.reportNone"],
    reportCollisionsTile: catalog["shelf.frame.reportCollisionsTile"],
    reportCollisions: catalog["shelf.frame.reportCollisions"],
    reportCollisionsHint: catalog["shelf.frame.reportCollisionsHint"],
    applyToAll: catalog["shelf.frame.applyToAll"],
    applyToAllLabel: catalog["shelf.frame.applyToAllLabel"],
    keepBoth: catalog["shelf.frame.keepBoth"],
    replace: catalog["shelf.frame.replace"],
    skip: catalog["shelf.frame.skip"],
    onTheShelf: catalog["shelf.frame.onTheShelf"],
    newFile: catalog["shelf.frame.newFile"],
    closeDecideLater: catalog["shelf.frame.closeDecideLater"],
    applyChoices: catalog["shelf.frame.applyChoices"],
    importCollectFolder: catalog["shelf.frame.importCollectFolder"],
    importCollectFolderHint: catalog["shelf.frame.importCollectFolderHint"],
  };
}

const SHELF_LABELS = shelfLabelsFrom(en as Record<string, string>);
const SHELF_LABELS_ES = shelfLabelsFrom(es as Record<string, string>);

/**
 * One Shelf row as the Worker sends it, plus the fields the Frame must never
 * draw: the File Grant, the Fingerprint, and the storage key stay in the Worker.
 */
type WireShelfRow = FrameShelfEntry & {
  grant: string;
  fingerprint: string;
  storageKey: string;
};

/**
 * Each wire row is read a moment before the one built ahead of it: the Worker
 * sends its rows most recently read first, so the Frame's default Recent sort
 * keeps the order a test builds them in.
 */
let nextReadAt = 1_000_000;

/** A wire row with every drawn field, and the three the Frame never sees. */
function wireRow(overrides: Partial<FrameShelfEntry> & { id: string }): WireShelfRow {
  return {
    title: "A Document",
    author: "",
    format: "epub",
    state: "ok",
    progressText: "New",
    progressPercent: null,
    statusText: null,
    sizeText: null,
    timeLeftText: null,
    tone: 0,
    status: "reading",
    lastReadAt: nextReadAt--,
    addedAt: 0,
    progress: 0.42,
    grant: `grant-${overrides.id}`,
    fingerprint: `fingerprint-${overrides.id}`,
    storageKey: `reader.shelf.${overrides.id}`,
    ...overrides,
  };
}

const READABLE_ROW = wireRow({
  id: "doc-1",
  title: "Dune",
  author: "Frank Herbert",
  format: "epub",
  progressText: "42%",
  progressPercent: 42,
});

const MISSING_ROW = wireRow({
  id: "doc-2",
  title: "Emma",
  author: "Jane Austen",
  format: "pdf",
  state: "missing",
  statusText: "Missing",
  tone: 1,
});

const UNREADABLE_ROW = wireRow({
  id: "doc-3",
  title: "Broken Spine",
  format: "mobi",
  state: "unreadable",
  statusText: "Can't open this file",
  tone: 2,
});

/** A ready Shelf holding one readable, one Missing, and one unreadable row. */
const READY_SHELF: FrameShelfState = {
  status: "ready",
  entries: [READABLE_ROW, MISSING_ROW, UNREADABLE_ROW],
};

/** One committed fixture's bytes. */
function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(HERE, "fixtures", name)));
}

/** A ranged read over `bytes`, for opening the same archive in the test. */
function ranged(bytes: Uint8Array) {
  return async (offset: number, length: number) => bytes.subarray(offset, offset + length);
}

/** The fixture archive, opened by the test to build a real content CFI. */
async function archiveOf(bytes: Uint8Array) {
  return openZip(ranged(bytes), bytes.length);
}

/** Every non-empty text node under `root`, in document order. */
function textNodes(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if ((node.nodeValue || "").trim() !== "") nodes.push(node);
  }
  return nodes;
}

/**
 * A CFI for the first character of `needle` in `entry` of `bytes`, the way the
 * Frame writes one after a page turn: the section's CFI joined to a range
 * inside that section's parsed document.
 */
async function savedCfi(bytes: Uint8Array, entry: string, needle: string): Promise<string> {
  const archive = await archiveOf(bytes);
  const markup = await archive.readText(entry);
  if (markup === null) throw new Error(`the fixture has no ${entry}`);
  const doc = new DOMParser().parseFromString(markup, "application/xhtml+xml");
  const node = textNodes(doc.body).find((candidate) =>
    (candidate.nodeValue || "").includes(needle)
  );
  if (!node) throw new Error(`the fixture has no ${needle}`);
  const offset = (node.nodeValue || "").indexOf(needle);
  const range = doc.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const sectionIndex = entry.includes("chapter2") ? 1 : 0;
  return foliate.CFI.joinIndir(
    foliate.CFI.fake.fromIndex(sectionIndex),
    foliate.CFI.fromRange(range)
  );
}

interface OpenOptions {
  format?: string;
  position?: unknown;
  /** The Bookmarks the open carries (#958). */
  bookmarks?: unknown;
  /** The Highlights the open carries (#959). */
  highlights?: unknown;
  settings?: {
    fontSize: number;
    lineWidth: string;
    pdfFit: "width" | "page";
    readingTheme?: string;
  };
  /** Extra `__readerTestHooks` seams, such as a search clock. */
  hooks?: Record<string, unknown>;
  /** Re-zip the fixture with every entry deflated, so the Frame inflates each one. */
  deflated?: boolean;
  /** Garble every deflated entry the port hands over, so none inflates. */
  garbled?: boolean;
  /** Opens the Frame on the Shelf, with these rows, instead of a Document. */
  shelf?: FrameShelfState;
  /** The Shelf's localized strings; a shelf open without them draws nothing. */
  shelfLabels?: FrameShelfLabels;
  /** The language the open message names, so `labels` stay a matching set. */
  language?: string;
  /** The Shelf view settings the Worker remembered; a shelf open sends them with the Shelf. */
  shelfView?: ShelfViewSettings;
}

/** One `window.maibuk.port`: answers reads and archive requests from a fixture. */
class FakeBookPort {
  onmessage: ((event: MessageEvent) => void) | null = null;
  readonly messages: Record<string, unknown>[] = [];
  private opened: ReturnType<typeof openZip> | null = null;

  constructor(
    private readonly bytes: Uint8Array,
    private readonly garbled = false
  ) {}

  start(): void {}
  close(): void {}

  postMessage(message: Record<string, unknown>): void {
    this.messages.push(message);
    if (message.kind === "read") {
      const offset = Math.max(0, Number(message.offset));
      const length = Math.max(0, Number(message.length));
      const slice = this.bytes.slice(offset, offset + length);
      queueMicrotask(() =>
        this.deliver({ kind: "bytes", id: message.id, buffer: slice.buffer.slice(0) })
      );
      return;
    }
    if (message.kind === "zip-list" || message.kind === "zip-entry") {
      void this.answerArchive(message);
    }
  }

  private archive() {
    if (this.opened === null) this.opened = openZip(ranged(this.bytes), this.bytes.length);
    return this.opened;
  }

  private async answerArchive(message: Record<string, unknown>): Promise<void> {
    const id = Number(message.id);
    try {
      const archive = await this.archive();
      if (message.kind === "zip-list") {
        this.deliver({
          kind: "zip-list",
          id,
          entries: archive.entries.map(({ name, size }) => ({ name, size })),
        });
        return;
      }
      const name = String(message.name);
      const { bytes, deflated } = await archive.stored(name);
      const buffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      // A garbled archive keeps its directory but its deflated data will not inflate.
      if (this.garbled && deflated) new Uint8Array(buffer).fill(0xff);
      this.deliver({ kind: "zip-data", id, buffer, deflated });
    } catch (error) {
      const code = error instanceof ZipError ? error.code : "corrupt";
      this.deliver({ kind: "zip-error", id, code });
    }
  }

  /** Hands the Frame one Worker -> Frame message. */
  deliver(message: Record<string, unknown>): void {
    this.onmessage?.({ data: message } as MessageEvent);
  }
}

interface Frame {
  port: FakeBookPort;
  cleanups: (() => void)[];
  open(options?: OpenOptions): void;
  shadowText(): string;
  shadowHits(): HTMLElement[];
}

/** Loads the Frame's markup, sanitizer, script, and stubs, with a fixture port. */
function loadFrame(name: string, options: OpenOptions = {}): Frame {
  const bytes = options.deflated === true ? deflatedArchive(fixture(name)) : fixture(name);
  document.documentElement.innerHTML = HTML.replace(/^<!doctype html>\s*/i, "");
  const port = new FakeBookPort(bytes, options.garbled === true);
  (window as unknown as { maibuk: unknown }).maibuk = { port };
  const cleanups: (() => void)[] = [];
  (globalThis as Record<string, unknown>).__readerTestHooks = {
    importFoliate: async () => foliate,
    importPurify: async () => ({ default: purify }),
    viewportWidth: 800,
    viewportHeight: 600,
    // jsdom has no layout: give each fixture section a stable page count.
    measureFlow: ({ sectionIndex }: { sectionIndex: number }) => (sectionIndex === 0 ? 3 : 2),
    positionDebounceMs: 20,
    onReady: (cleanup: () => void) => cleanups.push(cleanup),
    ...(options.hooks ?? {}),
  };
  try {
    new Function(SANITIZER)();
    new Function(SCRIPT)();
  } finally {
    delete (globalThis as Record<string, unknown>).__readerTestHooks;
  }
  const format = options.format ?? "epub";
  const frame: Frame = {
    port,
    cleanups,
    open(openOptions: OpenOptions = {}) {
      const shelf = openOptions.shelf ?? options.shelf;
      const language = openOptions.language ?? options.language ?? "en";
      const shared = {
        kind: "open",
        position: openOptions.position ?? options.position ?? null,
        bookmarks: openOptions.bookmarks ?? options.bookmarks ?? [],
        highlights: openOptions.highlights ?? options.highlights ?? [],
        settings: openOptions.settings ??
          options.settings ?? { fontSize: 100, lineWidth: "medium", pdfFit: "width" },
        size: bytes.length,
        labels: language === "es" ? LABELS_ES : LABELS,
        language,
        appearance: { colorScheme: "light", eink: false },
      };
      if (shelf !== undefined) {
        port.deliver({
          ...shared,
          view: "shelf",
          entry: null,
          shelf,
          shelfLabels: openOptions.shelfLabels ?? options.shelfLabels ?? null,
          ...(openOptions.shelfView === undefined ? {} : { shelfView: openOptions.shelfView }),
        });
        return;
      }
      port.deliver({
        ...shared,
        entry: { id: "doc-1", title: "Fixture", author: "", format: openOptions.format ?? format },
        foliate: { source: "export {};", purify: "export default {};" },
      });
    },
    shadowText() {
      const host = document.getElementById("stage")?.firstElementChild;
      const shadow = host && (host as HTMLElement).shadowRoot;
      return shadow ? shadow.textContent || "" : "";
    },
    shadowHits() {
      const host = document.getElementById("stage")?.firstElementChild as HTMLElement | null;
      const shadow = host?.shadowRoot;
      return shadow ? Array.from(shadow.querySelectorAll<HTMLElement>(".reader-search-hit")) : [];
    },
  };
  return frame;
}

/** The element with `id`, which the loaded markup always carries. */
function el(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`missing #${id}`);
  return element;
}

/** The Shelf's cells, as the Frame drew them, in grid order. */
function shelfCells(): HTMLElement[] {
  return Array.from(el("shelf-root").querySelectorAll<HTMLElement>('[role="gridcell"]'));
}

/** The title line of one drawn cell, in whichever layout the Shelf draws it. */
function cellTitle(cell: HTMLElement): string {
  return (
    cell.querySelector(".shelf-card__title, .shelf-list__title, .shelf-compact__title")
      ?.textContent ?? ""
  );
}

/** The cell whose title line reads `title`. */
function shelfCell(title: string): HTMLElement {
  const cell = shelfCells().find((candidate) => cellTitle(candidate) === title);
  if (cell === undefined) throw new Error(`no Shelf row titled ${title}`);
  return cell;
}

/** The row index the grid draws `cell` in. */
function shelfRowOf(cell: HTMLElement): number {
  const rows = Array.from(el("shelf-root").querySelectorAll('[role="row"]'));
  const row = cell.closest('[role="row"]');
  return row === null ? -1 : rows.indexOf(row);
}

/** The Shelf's heading text. */
/**
 * Tabs from the Shelf's toolbar into its grid: the search field is the first
 * stop on Wide, then the header and toolbar controls, then the grid's one cell.
 */
async function tabToGrid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 12; step++) {
    await user.tab();
    if ((document.activeElement as HTMLElement | null)?.getAttribute("role") === "gridcell") return;
  }
  throw new Error("Tab never reached the Shelf grid");
}

function shelfHeading(): string {
  return el("shelf-root").querySelector(".shelf__heading")?.textContent ?? "";
}

/** The Shelf's count line. */
function shelfCount(): string {
  return el("shelf-root").querySelector(".shelf__count")?.textContent ?? "";
}

/** The Shelf button carrying `label` as its text, or the More button for a title. */
function shelfButton(label: string): HTMLButtonElement {
  const button = Array.from(el("shelf-root").querySelectorAll("button")).find(
    (candidate) => candidate.textContent === label || candidate.getAttribute("aria-label") === label
  );
  if (button === undefined) throw new Error(`no Shelf button labelled ${label}`);
  return button;
}

/** The labels of the Menu rows currently drawn, in order. */
function menuRows(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')).map(
    (item) => item.textContent ?? ""
  );
}

/** The drawn Menu row carrying `label`. */
function menuRow(label: string): HTMLButtonElement {
  const item = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[role="menu"] [role="menuitem"]')
  ).find((candidate) => candidate.textContent === label);
  if (item === undefined) throw new Error(`no Menu row labelled ${label}`);
  return item;
}

/** Every message the Frame posted with this `kind`. */
function posted(kind: string): Record<string, unknown>[] {
  return frame?.port.messages.filter((message) => message.kind === kind) ?? [];
}

/** The indexes of the marks the Frame has flagged as the current match. */
function currentHitIndexes(current: Frame): number[] {
  return current
    .shadowHits()
    .flatMap((hit, index) => (hit.classList.contains("is-current") ? [index] : []));
}

let frame: Frame | null = null;
let objectUrls = 0;

beforeEach(() => {
  objectUrls = 0;
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => `blob:reader-${++objectUrls}`),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  // jsdom never decodes an image; a rejected bitmap skips the optional cover.
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    writable: true,
    value: vi.fn(async () => {
      throw new Error("no bitmap in jsdom");
    }),
  });
});

afterEach(() => {
  for (const cleanup of frame?.cleanups ?? []) cleanup();
  frame = null;
  delete (window as unknown as { maibuk?: unknown }).maibuk;
  delete (globalThis as Record<string, unknown>).ReaderSanitizer;
  document.documentElement.innerHTML = "";
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
  Reflect.deleteProperty(globalThis, "createImageBitmap");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

afterAll(afterPreactCleanups);

describe("Flowing view", () => {
  it("opens a reflowable EPUB at its saved CFI", async () => {
    const bytes = fixture("flowing.epub");
    const cfi = await savedCfi(bytes, "OEBPS/chapter2.xhtml", "The journey");
    frame = loadFrame("flowing.epub", { position: { kind: "cfi", cfi } });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 2 in this section"));
    expect(frame.shadowText()).toContain("The journey continues past the desert.");
    expect(frame.shadowText()).not.toContain("The spice must flow");
  });

  it("crosses into the next section when the last page turns", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));
    await user.keyboard("{ArrowRight}{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 2 in this section"));
    expect(frame.shadowText()).toContain("The journey continues past the desert.");
  });

  it("reports the words on each page a turn leaves, for words per minute (#964)", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    const positions = () =>
      frame?.port.messages.filter((message) => message.kind === "position") ?? [];
    // The report where the Document opened has no page before it.
    await vi.waitFor(() => expect(positions()).toHaveLength(1));
    expect(positions()[0]).not.toHaveProperty("words");
    const user = userEvent.setup();
    // Chapter One shows 33 words, an image's alt text and the head's title
    // excluded, over 3 pages: 11 words a page.
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(positions()).toHaveLength(2));
    expect(positions()[1]?.words).toBe(11);
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(positions()).toHaveLength(3));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 2 in this section"));
    await vi.waitFor(() => expect(positions()).toHaveLength(4));
    expect(positions()[3]?.words).toBe(11);
    // Chapter Two shows 18 words over 2 pages; its script, form, and frame are
    // not words. Back counts the page it leaves too: Reading Stats decide
    // which turns are reading.
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(positions()).toHaveLength(5));
    expect(positions()[4]?.words).toBe(9);
  });

  it("keeps the Reading Position when the font size changes", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const positions = () =>
      frame?.port.messages.filter((message) => message.kind === "position") ?? [];
    // Let the debounced opening position land, so the page turn's position is
    // not folded into it before the key press.
    await vi.waitFor(() => expect(positions().length).toBeGreaterThanOrEqual(1));
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));
    await vi.waitFor(() => expect(positions().length).toBeGreaterThanOrEqual(2));
    const before = positions().at(-1) as { position: unknown };
    const beforeCount = positions().length;

    frame.port.deliver({ kind: "command", id: "increaseFontSize" });
    await vi.waitFor(() =>
      expect(frame?.port.messages.find((message) => message.kind === "settings")).toEqual({
        kind: "settings",
        settings: { fontSize: 110, lineWidth: "medium", pdfFit: "width" },
      })
    );
    await vi.waitFor(() => expect(positions().length).toBeGreaterThan(beforeCount));
    expect(el("page-indicator").textContent).toBe("2 of 3 in this section");
    const after = positions().at(-1) as { position: unknown };
    expect(after.position).toEqual(before.position);
  });

  it("searches across sections in time slices and counts every match", async () => {
    const slices: number[] = [];
    let clock = 0;
    frame = loadFrame("flowing.epub", {
      hooks: {
        now: () => (clock += 100),
        onSearchSlice: () => slices.push(clock),
      },
    });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    await userEvent.setup().keyboard("{Control>}f{/Control}");

    // The search yields with `setTimeout(0)` once a slice runs over 16 ms; the
    // injected clock crosses that on the first section.
    const input = el("search-input") as HTMLInputElement;
    input.value = "spice";
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    expect(slices.length).toBeGreaterThan(0);
    expect(frame.shadowText()).toContain("The spice must flow");
  });

  it("marks the current match and moves it with Next and Previous", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "spice");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    // Section one reads "The spice must flow", "Spice is life ... The spice is
    // the desert.": three marks, and only the first is current.
    expect(frame.shadowHits().map((hit) => hit.textContent)).toEqual(["spice", "Spice", "spice"]);
    expect(currentHitIndexes(frame)).toEqual([0]);

    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("2 of 3"));
    expect(currentHitIndexes(frame)).toEqual([1]);
    expect(frame.shadowHits()[1]?.textContent).toBe("Spice");

    await user.keyboard("{Shift>}{Enter}{/Shift}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    expect(currentHitIndexes(frame)).toEqual([0]);

    await user.click(el("search-next"));
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("2 of 3"));
    expect(currentHitIndexes(frame)).toEqual([1]);

    await user.click(el("search-previous"));
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    expect(currentHitIndexes(frame)).toEqual([0]);
  });

  it("leaves no native text selection after search, Next, and paging", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "spice");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 3"));
    await user.click(el("search-next"));
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("2 of 3"));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));

    const selection = window.getSelection();
    expect(selection === null || selection.rangeCount === 0 || selection.isCollapsed).toBe(true);
  });
});

describe("Document markup", () => {
  it("never runs an inline script or handler from a section", async () => {
    delete (globalThis as Record<string, unknown>).__readerScriptRan;
    delete (globalThis as Record<string, unknown>).__readerHandlerRan;
    delete (globalThis as Record<string, unknown>).__readerLinkRan;
    frame = loadFrame("flowing.epub", { position: { kind: "section", index: 1, fraction: 0 } });
    frame.open();
    await vi.waitFor(() =>
      expect(frame?.shadowText()).toContain("The journey continues past the desert.")
    );
    expect((globalThis as Record<string, unknown>).__readerScriptRan).toBeUndefined();
    expect((globalThis as Record<string, unknown>).__readerHandlerRan).toBeUndefined();
    expect((globalThis as Record<string, unknown>).__readerLinkRan).toBeUndefined();
  });

  it("drops external images and turns archive images into blob urls", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const host = document.getElementById("stage")?.firstElementChild as HTMLElement;
    const shadow = host.shadowRoot as ShadowRoot;
    const images = Array.from(shadow.querySelectorAll("img"));
    expect(images).toHaveLength(3);
    const sources = images.map((image) => image.getAttribute("src"));
    expect(sources.filter((src) => src?.startsWith("blob:"))).toHaveLength(1);
    expect(sources.some((src) => src?.includes("example.com"))).toBe(false);
    expect(sources.filter((src) => src === null)).toHaveLength(2);
  });

  // Most real EPUBs deflate their entries. The Worker hands them over as stored
  // and the Frame inflates them natively, so the Worker never stalls on them.
  it("inflates a deflated EPUB's sections and images in the Frame", async () => {
    frame = loadFrame("flowing.epub", { deflated: true });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    expect(frame.shadowText()).toContain("The spice must flow");
    const host = document.getElementById("stage")?.firstElementChild as HTMLElement;
    const sources = Array.from((host.shadowRoot as ShadowRoot).querySelectorAll("img")).map(
      (image) => image.getAttribute("src")
    );
    expect(sources.filter((src) => src?.startsWith("blob:"))).toHaveLength(1);
  });
});

describe("Escape order", () => {
  it("closes search, then Contents, then hides the bars, and never leaves the Document", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{Control>}f{/Control}");
    expect(el("search-bar").hidden).toBe(false);
    await user.keyboard("{Escape}");
    expect(el("search-bar").hidden).toBe(true);
    expect(frame.port.messages.some((message) => message.kind === "back")).toBe(false);

    await user.keyboard("m");
    const toolbar = () => within(document.body).queryByRole("banner", { name: "Reading toolbar" });
    await user.click(
      within(toolbar() as HTMLElement).getByRole("button", { name: LABELS.sidePanelToggle })
    );
    expect(el("contents").hidden).toBe(false);
    await user.keyboard("{Escape}");
    expect(el("contents").hidden).toBe(true);
    expect(toolbar()).not.toBeNull();

    await user.keyboard("{Escape}");
    expect(toolbar()).toBeNull();
    await user.keyboard("{Escape}");
    expect(frame.port.messages.some((message) => message.kind === "back")).toBe(false);
  });

  it("never lets an appearance redraw flip a surface the author just opened", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));

    // The author opens Contents: the engine writes the panel's visibility, and
    // the app mirrors it into the toggle's aria-expanded a microtask later. A
    // native click holds the task open across the next two lines, which is the
    // only way to reach the redraw before the mirror lands (user-event flushes
    // microtasks inside every step, and the race never happens there).
    el("contents-toggle").click();
    expect(el("contents").hidden).toBe(false);

    // An appearance change in the same task re-renders the app before that
    // mirror lands. The redraw must never re-impose its stale surfaces state
    // on the DOM: the panel stays open, the toggle reads expanded.
    frame.port.deliver({ kind: "appearance", appearance: { colorScheme: "dark", eink: false } });
    expect(el("contents").hidden).toBe(false);
    await vi.waitFor(() =>
      expect(el("contents-toggle").getAttribute("aria-expanded")).toBe("true")
    );
  });
});

describe("Page view", () => {
  it("turns the pages of a CBZ in natural file-name order", async () => {
    frame = loadFrame("pages.cbz", { format: "cbz" });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    const user = userEvent.setup();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 8"));
    const image = el("stage").querySelector("img");
    expect(image?.getAttribute("src")).toMatch(/^blob:/);
    expect(image?.getAttribute("alt")).toBe("page-2.png");
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("8 of 8"));
    await user.keyboard("{Home}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
  });

  it("pages a fixed-layout EPUB and reports its page count", async () => {
    frame = loadFrame("fixed-layout.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 2"));
    await userEvent.setup().keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 2"));
    const host = el("stage").firstElementChild as HTMLElement;
    expect(host.style.transform).toContain("scale(");
    await vi.waitFor(() =>
      expect(frame?.port.messages.find((message) => message.kind === "meta")).toMatchObject({
        kind: "meta",
        title: "Plates",
        pageCount: 2,
      })
    );
  });
});

describe("the other reflowable formats", () => {
  it("opens a MOBI and draws its single text section", async () => {
    frame = loadFrame("story.mobi", { format: "mobi" });
    frame.open();
    await vi.waitFor(() =>
      expect(frame?.shadowText()).toContain("The desert keeps its own record of the journey.")
    );
    await vi.waitFor(() =>
      expect(frame?.port.messages.find((message) => message.kind === "meta")).toMatchObject({
        kind: "meta",
        title: "Notes",
      })
    );
  });

  it("opens an FB2 and its second section", async () => {
    frame = loadFrame("story.fb2", {
      format: "fb2",
      position: { kind: "section", index: 1, fraction: 0 },
    });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 2 in this section"));
    expect(frame.shadowText()).toContain("The archive keeps every draft.");
    frame.port.deliver({ kind: "command", id: "nextPage" });
    frame.port.deliver({ kind: "command", id: "nextPage" });
    await vi.waitFor(() =>
      expect(frame?.shadowText()).toContain("A second section follows the first.")
    );
  });
});

describe("refusing an unreadable Document", () => {
  it("reports a corrupt EPUB as damaged", async () => {
    frame = loadFrame("corrupt.epub");
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    expect(el("message").textContent).toBe(LABELS.errorDamaged);
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "corrupt",
      reason: LABELS.errorDamaged,
    });
  });

  it("reports an EPUB whose entries will not inflate as damaged", async () => {
    frame = loadFrame("flowing.epub", { deflated: true, garbled: true });
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    expect(el("message").textContent).toBe(LABELS.errorDamaged);
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "corrupt",
      reason: LABELS.errorDamaged,
    });
  });

  it("reports an EPUB whose content is encrypted as DRM", async () => {
    frame = loadFrame("encrypted.epub");
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    expect(el("message").textContent).toBe(LABELS.errorDrm);
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "encrypted",
      reason: LABELS.errorDrm,
    });
  });

  it("reports a MOBI with the DRM flag before reading its text", async () => {
    frame = loadFrame("drm.mobi", { format: "mobi" });
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    expect(el("message").textContent).toBe(LABELS.errorDrm);
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "encrypted",
      reason: LABELS.errorDrm,
    });
  });

  it("reports an AZW3 without readable KF8 tables as damaged", async () => {
    frame = loadFrame("story.azw3", { format: "azw3" });
    frame.open();
    await vi.waitFor(() => expect(el("message").hidden).toBe(false));
    expect(el("message").textContent).toBe(LABELS.errorDamaged);
    expect(frame.port.messages).toContainEqual({
      kind: "load-error",
      code: "corrupt",
      reason: LABELS.errorDamaged,
    });
  });
});

/**
 * The Shelf seam in the built bundle (#944 packet 7): the rows the Worker sends
 * draw into `#shelf-root`, the grid's keys and menus answer, and every Shelf
 * action comes back as the message the Worker acts on. Each test plays the
 * Worker's half by delivering the answer it would post.
 */
describe("the Shelf", () => {
  it("draws a wire-shaped Shelf without the File Grant or Fingerprint", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));

    expect(shelfHeading()).toBe("All Documents");
    expect(shelfCount()).toBe("3 Documents");
    expect(shelfCells().map(cellTitle)).toEqual(["Dune", "Emma", "Broken Spine"]);
    expect(shelfCell("Dune").querySelector(".shelf-card__meta")?.textContent).toBe(
      "Frank Herbert · 42%"
    );
    expect(shelfCell("Emma").querySelector(".shelf-card__meta")?.textContent).toBe(
      "Jane Austen · New"
    );
    expect(shelfCell("Broken Spine").querySelector(".shelf-card__meta")?.textContent).toBe("New");
    expect(shelfCell("Broken Spine").querySelector(".shelf-card__status")?.textContent).toBe(
      "Can't open this file"
    );

    // A Missing Document wears the chip; a readable or unreadable one does not.
    const chip = shelfCell("Emma").querySelector(".shelf-card__chip");
    expect(chip?.textContent).toBe("Missing");
    expect(shelfCell("Dune").querySelector(".shelf-card__chip")).toBeNull();
    expect(shelfCell("Broken Spine").querySelector(".shelf-card__chip")).toBeNull();

    // Whatever the Worker sent alongside a row, the Frame draws none of it.
    const markup = el("shelf-root").innerHTML;
    for (const row of [READABLE_ROW, MISSING_ROW, UNREADABLE_ROW]) {
      expect(markup).not.toContain(row.grant);
      expect(markup).not.toContain(row.fingerprint);
      expect(markup).not.toContain(row.storageKey);
    }
    expect(markup).not.toContain("grant-");
    expect(markup).not.toContain("fingerprint-");
    expect(markup).not.toContain("reader.shelf.");
  });

  it("moves the grid's cell focus by key and opens the menu from the focused row", async () => {
    const rows = Array.from({ length: 8 }, (_, index) =>
      wireRow({
        id: `shelf-doc-${index + 1}`,
        title: `Shelf Book ${index + 1}`,
        progressText: `${index * 10}%`,
        progressPercent: index * 10,
      })
    );
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: rows }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(8));
    const user = userEvent.setup();

    // The Shelf and Stats tabs come first on Wide, then the search field; the
    // grid's single cell follows the toolbar: Tab reaches the grid, not each of its rows.
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Shelf");
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(
      el("shelf-root").querySelector('input[aria-label="Search the Shelf"]')
    );
    await tabToGrid(user);
    expect(document.activeElement).toBe(shelfCells()[0]);
    expect(el("shelf-root").querySelectorAll('[role="gridcell"][tabindex="0"]')).toHaveLength(1);

    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(shelfCells()[1]);
    expect(cellTitle(document.activeElement as HTMLElement)).toBe("Shelf Book 2");
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(shelfCells()[0]);
    // At jsdom's 1024 px the Collections rail takes 240 px, and the five-column
    // grid beside it puts the next row five cells along.
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(shelfCells()[5]);
    expect(shelfRowOf(document.activeElement as HTMLElement)).toBe(1);
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(shelfCells()[0]);
    expect(shelfRowOf(document.activeElement as HTMLElement)).toBe(0);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(shelfCells()[7]);
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(shelfCells()[0]);

    // Enter on a readable row asks the Worker for its Document.
    await user.keyboard("{Enter}");
    expect(posted("shelf-command")).toContainEqual({
      kind: "shelf-command",
      id: "openDocument",
      documentId: "shelf-doc-1",
    });

    await user.keyboard("{ContextMenu}");
    await vi.waitFor(() =>
      expect(menuRows()).toEqual(["Open", "Document stats", "Remove from Shelf…"])
    );
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    expect(document.activeElement).toBe(shelfCells()[0]);

    await user.keyboard("{Shift>}{F10}{/Shift}");
    await vi.waitFor(() =>
      expect(menuRows()).toEqual(["Open", "Document stats", "Remove from Shelf…"])
    );
    await vi.waitFor(() => expect(document.activeElement).toBe(menuRow("Open")));

    // Escape closes the menu and returns focus to the cell that opened it.
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    expect(document.activeElement).toBe(shelfCells()[0]);
  });

  it("opens the row's Document and comes back to the same Frame with focus on that row", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    // The page indicator stays mounted on the Shelf: its node is the proof
    // that Back never remounts the app.
    const indicator = el("page-indicator");

    const user = userEvent.setup();
    await tabToGrid(user);
    expect(document.activeElement).toBe(shelfCell("Dune"));
    await user.keyboard("{Enter}");
    expect(posted("shelf-command")).toContainEqual({
      kind: "shelf-command",
      id: "openDocument",
      documentId: "doc-1",
    });

    // The Worker plays its half: it opens the Document the row named.
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    expect(frame.shadowText()).toContain("The spice must flow");

    // Escape never leaves a Document (#950); Back to Shelf in the bars does.
    await user.keyboard("m");
    await user.click(el("back"));
    await vi.waitFor(() => expect(posted("back")).toHaveLength(1));

    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    await vi.waitFor(() => expect(document.activeElement).toBe(shelfCell("Dune")));
    expect(el("page-indicator")).toBe(indicator);
    expect(posted("back")).toHaveLength(1);
  });

  it("offers a Missing row Locate and Remove only, and posts locateDocument", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    const user = userEvent.setup();

    await tabToGrid(user);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(shelfCell("Emma"));
    await user.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(menuRows()).toEqual(["Locate", "Document stats", "Remove from Shelf…"])
    );
    expect(menuRows()).not.toContain("Open");

    await user.click(menuRow("Locate"));
    expect(posted("shelf-command")).toContainEqual({
      kind: "shelf-command",
      id: "locateDocument",
      documentId: "doc-2",
    });
  });

  it("states the Worker's real counts and removes the row the confirmation named", async () => {
    const copy = {
      title: 'Remove "Dune" from the Shelf?',
      body: "Its 3 Bookmarks and 12 Highlights (5 with notes) are deleted too.",
      stats: "Reading Stats are kept. The file stays on your device.",
    };
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    const user = userEvent.setup();

    await user.click(shelfButton("More for Dune"));
    await vi.waitFor(() =>
      expect(menuRows()).toEqual(["Open", "Document stats", "Remove from Shelf…"])
    );
    await user.click(menuRow("Remove from Shelf…"));
    expect(posted("shelf-command")).toContainEqual({
      kind: "shelf-command",
      id: "removeFromShelf",
      documentId: "doc-1",
    });

    frame.port.deliver({ kind: "remove-counts", documentId: "doc-1", ...copy });
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog.querySelector(".kit-dialog__title")?.textContent).toBe(copy.title);
    expect(dialog.textContent).toContain(copy.body);
    expect(dialog.textContent).toContain(copy.stats);

    const remove = Array.from(dialog.querySelectorAll("button")).find(
      (button) => button.textContent === "Remove"
    ) as HTMLButtonElement | undefined;
    expect(remove).toBeDefined();
    await user.click(remove as HTMLButtonElement);
    expect(posted("shelf-remove")).toContainEqual({ kind: "shelf-remove", documentId: "doc-1" });

    frame.port.deliver({
      kind: "shelf",
      state: { status: "ready", entries: [MISSING_ROW, UNREADABLE_ROW] },
    });
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
    expect(shelfCells().map(cellTitle)).toEqual(["Emma", "Broken Spine"]);
  });

  it("imports files from the empty Shelf through the pick flow", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: [] }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfHeading()).toBe("All Documents"));

    expect(shelfCount()).toBe("0 Documents");
    expect(el("shelf-root").textContent).toContain("Your Shelf is empty");
    expect(el("shelf-root").textContent).toContain(
      "Open PDF, EPUB, MOBI, AZW3, FB2, or CBZ files from your device."
    );

    // Both buttons start a background Import (#948); neither opens a Document.
    const user = userEvent.setup();
    await user.click(shelfButton("Import files"));
    await user.click(shelfButton("Import folder"));
    expect(posted("shelf-command")).toEqual([
      { kind: "shelf-command", id: "importFiles" },
      { kind: "shelf-command", id: "importFolder" },
    ]);
  });

  it("re-labels the Shelf copy on a language change", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfHeading()).toBe("All Documents"));

    frame.port.deliver({
      kind: "language",
      language: "es",
      labels: LABELS_ES,
      shelfLabels: SHELF_LABELS_ES,
    });
    await vi.waitFor(() => expect(shelfHeading()).toBe("Todos los documentos"));
    expect(shelfButton("Importar").textContent).toBe("Importar");
    expect(shelfCount()).toBe("3 documentos");
  });

  it("acts on the selected row for a host Command, and names no row without one", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));

    // A fresh Shelf has no selected row, so the Command names none; the Worker
    // falls back to its own selection (`session.ts`) and, with neither, does
    // nothing.
    frame.port.deliver({ kind: "command", id: "removeFromShelf" });
    expect(posted("shelf-command")).toEqual([{ kind: "shelf-command", id: "removeFromShelf" }]);
    expect(posted("shelf-command")[0]).not.toHaveProperty("documentId");

    // Selecting Emma makes it the row the next Command acts on.
    const user = userEvent.setup();
    await tabToGrid(user);
    await user.keyboard("{ArrowRight}");
    expect(posted("shelf-select")).toContainEqual({ kind: "shelf-select", documentId: "doc-2" });

    frame.port.deliver({ kind: "command", id: "removeFromShelf" });
    expect(posted("shelf-command")).toEqual([
      { kind: "shelf-command", id: "removeFromShelf" },
      { kind: "shelf-command", id: "removeFromShelf", documentId: "doc-2" },
    ]);
  });

  it("ignores a reading Command on the Shelf and runs it once a Document is open", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    // Find is a reading Command: with the Shelf as the view nothing it acts on
    // is drawn, so a host Command for it is a no-op.
    expect(el("search-bar").hidden).toBe(true);
    frame.port.deliver({ kind: "command", id: "findInDocument" });
    await Promise.resolve();
    expect(el("search-bar").hidden).toBe(true);

    // The same Command opens the bar once the Frame draws a Document.
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    frame.port.deliver({ kind: "command", id: "findInDocument" });
    await vi.waitFor(() => expect(el("search-bar").hidden).toBe(false));
  });
});

/** The six rows the Shelf views, sort, filter, and search tests share (#945). */
function viewRows(): WireShelfRow[] {
  return [
    wireRow({
      id: "view-a",
      title: "Middlemarch",
      author: "George Eliot",
      format: "epub",
      status: "reading",
      progress: 0.64,
      lastReadAt: 600,
      addedAt: 100,
    }),
    wireRow({
      id: "view-b",
      title: "Dracula",
      author: "Bram Stoker",
      format: "azw3",
      status: "new",
      progress: 0,
      lastReadAt: 500,
      addedAt: 600,
    }),
    wireRow({
      id: "view-c",
      title: "Persuasion",
      author: "Jane Austen",
      format: "mobi",
      status: "finished",
      progress: 1,
      lastReadAt: 400,
      addedAt: 300,
    }),
    wireRow({
      id: "view-d",
      title: "Little Nemo",
      author: "Winsor McCay",
      format: "cbz",
      status: "reading",
      progress: 0.05,
      lastReadAt: 300,
      addedAt: 500,
    }),
    wireRow({
      id: "view-e",
      title: "Origin of Species",
      author: "",
      format: "pdf",
      status: "reading",
      progress: 0.18,
      lastReadAt: 200,
      addedAt: 200,
    }),
    wireRow({
      id: "view-f",
      title: "Fortunata y Jacinta",
      author: "Benito Pérez Galdós",
      format: "fb2",
      status: "new",
      progress: 0,
      lastReadAt: 100,
      addedAt: 400,
    }),
  ];
}

const RECENT_ORDER = [
  "Middlemarch",
  "Dracula",
  "Persuasion",
  "Little Nemo",
  "Origin of Species",
  "Fortunata y Jacinta",
];
const TITLE_ASC = [
  "Dracula",
  "Fortunata y Jacinta",
  "Little Nemo",
  "Middlemarch",
  "Origin of Species",
  "Persuasion",
];
const AUTHOR_ASC = [
  "Fortunata y Jacinta",
  "Dracula",
  "Middlemarch",
  "Persuasion",
  "Little Nemo",
  "Origin of Species",
];
const AUTHOR_DESC = [
  "Little Nemo",
  "Persuasion",
  "Middlemarch",
  "Dracula",
  "Fortunata y Jacinta",
  "Origin of Species",
];
const PROGRESS_DESC = [
  "Persuasion",
  "Middlemarch",
  "Origin of Species",
  "Little Nemo",
  "Dracula",
  "Fortunata y Jacinta",
];
const ADDED_DESC = [
  "Dracula",
  "Little Nemo",
  "Fortunata y Jacinta",
  "Persuasion",
  "Origin of Species",
  "Middlemarch",
];

describe("the Shelf's views, sort, filters, and search (#945)", () => {
  /** The Shelf's titles, in the order the grid draws them. */
  function titles(): string[] {
    return shelfCells().map(cellTitle);
  }

  /** The options popover whose visually hidden title reads `name`. */
  function popover(name: string): HTMLElement {
    const dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).find(
      (candidate) => {
        const labelId = candidate.getAttribute("aria-labelledby");
        return labelId !== null && document.getElementById(labelId)?.textContent === name;
      }
    );
    if (dialog === undefined) throw new Error(`no ${name} popover`);
    return dialog;
  }

  /** The radio inside `scope` named by its aria-label, or by its text for a Sort row. */
  function radio(scope: ParentNode, name: string): HTMLButtonElement {
    const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(
      (candidate) =>
        (candidate.getAttribute("aria-label") ?? candidate.textContent?.trim()) === name
    );
    if (found === undefined) throw new Error(`no radio named ${name}`);
    return found;
  }

  /** The button inside `scope` whose text is exactly `text`. */
  function buttonIn(scope: ParentNode, text: string): HTMLButtonElement {
    const found = Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find(
      (candidate) => candidate.textContent?.trim() === text
    );
    if (found === undefined) throw new Error(`no button reading ${text}`);
    return found;
  }

  /** The element in the document whose aria-label is exactly `label`. */
  function byLabel(label: string): HTMLElement {
    const found = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    if (found === null) throw new Error(`no element labelled ${label}`);
    return found;
  }

  /** The Shelf's Filters toolbar button, which carries a badge once a filter is on. */
  function filtersButton(): HTMLButtonElement {
    const found = Array.from(el("shelf-root").querySelectorAll<HTMLButtonElement>("button")).find(
      (candidate) => candidate.textContent?.startsWith("Filters") === true
    );
    if (found === undefined) throw new Error("no Filters button");
    return found;
  }

  /** The settings of the last `shelf-view` the Frame posted. */
  function lastSettings(): Record<string, unknown> {
    const posts = posted("shelf-view");
    const last = posts[posts.length - 1];
    if (last === undefined) throw new Error("no shelf-view was posted");
    return last.settings as Record<string, unknown>;
  }

  it("draws the Recent order by default, newest read first", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));

    expect(titles()).toEqual(RECENT_ORDER);
  });

  it("sorts by each order from the Sort popover, reverses it, and moves between orders by key", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(byLabel("Sort by: Recent"));
    const sort = popover("Sort by");

    await user.click(radio(sort, "Title"));
    await vi.waitFor(() => expect(titles()).toEqual(TITLE_ASC));
    expect(lastSettings()).toMatchObject({ sort: "title", descending: false });

    await user.click(byLabel("Reverse order: A to Z"));
    await vi.waitFor(() => expect(titles()).toEqual([...TITLE_ASC].reverse()));
    expect(lastSettings()).toMatchObject({ sort: "title", descending: true });

    await user.click(radio(sort, "Author"));
    await vi.waitFor(() => expect(titles()).toEqual(AUTHOR_ASC));
    expect(lastSettings()).toMatchObject({ sort: "author", descending: false });

    await user.click(byLabel("Reverse order: A to Z"));
    await vi.waitFor(() => expect(titles()).toEqual(AUTHOR_DESC));
    expect(lastSettings()).toMatchObject({ sort: "author", descending: true });

    await user.click(radio(sort, "Progress"));
    await vi.waitFor(() => expect(titles()).toEqual(PROGRESS_DESC));
    expect(lastSettings()).toMatchObject({ sort: "progress", descending: true });

    // Progress is the checked radio, so it holds the group's one Tab stop; ArrowDown moves to Date added.
    radio(sort, "Progress").focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(radio(sort, "Date added"));
    await vi.waitFor(() => expect(titles()).toEqual(ADDED_DESC));
    expect(lastSettings()).toMatchObject({ sort: "added", descending: true });
  });

  it("reverses the order by keyboard from its button, with Enter and Space", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(byLabel("Sort by: Recent"));
    await user.click(radio(popover("Sort by"), "Title"));
    await vi.waitFor(() => expect(titles()).toEqual(TITLE_ASC));

    byLabel("Reverse order: A to Z").focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(titles()).toEqual([...TITLE_ASC].reverse()));
    expect(lastSettings()).toMatchObject({ sort: "title", descending: true });

    byLabel("Reverse order: Z to A").focus();
    await user.keyboard(" ");
    await vi.waitFor(() => expect(titles()).toEqual(TITLE_ASC));
    expect(lastSettings()).toMatchObject({ sort: "title", descending: false });
  });

  it("filters by one status at a time, and removes the status from its toolbar chip", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(filtersButton());
    let filters = popover("Filters");

    await user.click(buttonIn(filters, "New"));
    await vi.waitFor(() => expect(titles()).toEqual(["Dracula", "Fortunata y Jacinta"]));
    expect(byLabel("Remove filter Status: New")).toBeDefined();

    // The chip sits outside the popover, so pressing it closes Filters too.
    await user.click(byLabel("Remove filter Status: New"));
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(() => popover("Filters")).toThrow();

    await user.click(filtersButton());
    filters = popover("Filters");
    await user.click(buttonIn(filters, "Reading"));
    await vi.waitFor(() =>
      expect(titles()).toEqual(["Middlemarch", "Little Nemo", "Origin of Species"])
    );
    await user.click(buttonIn(filters, "Reading"));
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));

    await user.click(buttonIn(filters, "Finished"));
    await vi.waitFor(() => expect(titles()).toEqual(["Persuasion"]));
    await user.click(byLabel("Remove filter Status: Finished"));
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
  });

  it("toggles a status and a format in the Filters popover by keyboard, Enter and Space", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(filtersButton());
    const filters = popover("Filters");

    buttonIn(filters, "New").focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(titles()).toEqual(["Dracula", "Fortunata y Jacinta"]));
    expect(lastSettings()).toMatchObject({ statuses: ["new"] });

    buttonIn(filters, "New").focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));

    buttonIn(filters, "PDF").focus();
    await user.keyboard(" ");
    await vi.waitFor(() => expect(titles()).toEqual(["Origin of Species"]));
    expect(lastSettings()).toMatchObject({ formats: ["pdf"] });

    buttonIn(filters, "PDF").focus();
    await user.keyboard(" ");
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(lastSettings()).toMatchObject({ statuses: [], formats: [] });
  });

  it("removes a filter from its toolbar chip by keyboard", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(filtersButton());
    await user.click(buttonIn(popover("Filters"), "Finished"));
    await vi.waitFor(() => expect(titles()).toEqual(["Persuasion"]));

    byLabel("Remove filter Status: Finished").focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(lastSettings()).toMatchObject({ statuses: [] });
  });

  it("filters by each format, combines a status with a format, and badges the Filters button", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(filtersButton());
    const filters = popover("Filters");

    const byFormat: Array<[string, string]> = [
      ["PDF", "Origin of Species"],
      ["EPUB", "Middlemarch"],
      ["MOBI", "Persuasion"],
      ["AZW3", "Dracula"],
      ["FB2", "Fortunata y Jacinta"],
      ["CBZ", "Little Nemo"],
    ];
    for (const [format, title] of byFormat) {
      await user.click(buttonIn(filters, format));
      await vi.waitFor(() => expect(titles()).toEqual([title]));
      expect(lastSettings()).toMatchObject({ formats: [format.toLowerCase()] });
      await user.click(buttonIn(filters, format));
      await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    }

    await user.click(buttonIn(filters, "Reading"));
    await user.click(buttonIn(filters, "CBZ"));
    await vi.waitFor(() => expect(titles()).toEqual(["Little Nemo"]));
    expect(filtersButton().querySelector(".shelf__badge")?.textContent).toBe("2");
    expect(lastSettings()).toMatchObject({ statuses: ["reading"], formats: ["cbz"] });
  });

  it("says no Document matches, keeps the filter chips, and clears every filter from Clear filters", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();

    await user.click(filtersButton());
    const filters = popover("Filters");
    await user.click(buttonIn(filters, "Finished"));
    await user.click(buttonIn(filters, "CBZ"));

    await vi.waitFor(() => expect(el("shelf-root").textContent).toContain("No Documents match"));
    expect(shelfCells()).toHaveLength(0);
    expect(shelfButton("Clear filters")).toBeDefined();
    expect(byLabel("Remove filter Status: Finished")).toBeDefined();
    expect(byLabel("Remove filter Format: CBZ")).toBeDefined();

    await user.click(shelfButton("Clear filters"));
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(lastSettings()).toMatchObject({ formats: [], statuses: [], search: "" });
  });

  it("focuses the search by the searchShelf Command or Ctrl+F, filters as you type, and Escape clears it and returns focus", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();
    const searchField = () =>
      el("shelf-root").querySelector<HTMLInputElement>('input[aria-label="Search the Shelf"]');

    // Ctrl+F from the grid focuses the search field; Escape returns focus to the cell it came from.
    await tabToGrid(user);
    const firstCell = document.activeElement as HTMLElement;
    // The Frame handles Ctrl+F itself so the browser's find bar stays shut.
    let findHandled: boolean | null = null;
    const onFind = (event: KeyboardEvent) => {
      if (event.key === "f") findHandled = event.defaultPrevented;
    };
    window.addEventListener("keydown", onFind);
    frame.cleanups.push(() => window.removeEventListener("keydown", onFind));
    await user.keyboard("{Control>}f{/Control}");
    expect(findHandled).toBe(true);
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()));
    await user.keyboard("{Escape}");
    expect(searchField()?.value).toBe("");
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(document.activeElement).toBe(firstCell);

    // "/" is the searchShelf Command's Default Shortcut, so the Frame leaves it
    // unhandled: the shim forwards it and the host, honoring a Custom Shortcut,
    // answers with the Command, which focuses the search field.
    let slashHandled: boolean | null = null;
    const onSlash = (event: KeyboardEvent) => {
      if (event.key === "/") slashHandled = event.defaultPrevented;
    };
    window.addEventListener("keydown", onSlash);
    frame.cleanups.push(() => window.removeEventListener("keydown", onSlash));
    await user.keyboard("/");
    expect(slashHandled).toBe(false);
    expect(document.activeElement).toBe(firstCell);
    frame.port.deliver({ kind: "command", id: "searchShelf" });
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()));
    await user.keyboard("austen");
    await vi.waitFor(() => expect(titles()).toEqual(["Persuasion"]));
    expect(shelfCount()).toBe("1 of 6");

    // A query that matches nothing draws the empty state, and the field keeps its text.
    await user.keyboard("zz");
    await vi.waitFor(() => expect(el("shelf-root").textContent).toContain("No Documents match"));
    expect(shelfCount()).toBe("0 of 6");

    // Accents are folded: "galdos" finds "Benito Pérez Galdós".
    await user.clear(searchField() as HTMLInputElement);
    await user.keyboard("galdos");
    await vi.waitFor(() => expect(titles()).toEqual(["Fortunata y Jacinta"]));
    expect(shelfCount()).toBe("1 of 6");

    await user.keyboard("{Escape}");
    expect(searchField()?.value).toBe("");
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    // Focus goes back to the Middlemarch cell that had it before "/". The search
    // unmounted that cell while it filtered the grid, so the cell focus lands on
    // is a new node for the same Document; the Document is what the author sees.
    expect(document.activeElement?.getAttribute("role")).toBe("gridcell");
    expect(cellTitle(document.activeElement as HTMLElement)).toBe("Middlemarch");
    expect(lastSettings()).toMatchObject({ search: "" });
  });

  it("draws the chosen layout, hides Cover size outside Grid, and posts the cover size", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: { status: "ready", entries: viewRows() }, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(6));
    const user = userEvent.setup();
    const shelfView = () =>
      document.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Shelf view"]');
    const coverSize = () =>
      document.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Cover size"]');

    await user.click(radio(shelfView() as HTMLElement, "List"));
    await vi.waitFor(() =>
      expect(shelfCells().every((cell) => cell.classList.contains("shelf-list"))).toBe(true)
    );
    expect(shelfCells()).toHaveLength(6);
    expect(coverSize()).toBeNull();
    expect(lastSettings()).toMatchObject({ layout: "list" });

    await user.click(radio(shelfView() as HTMLElement, "Compact"));
    await vi.waitFor(() =>
      expect(shelfCells().every((cell) => cell.classList.contains("shelf-compact"))).toBe(true)
    );
    expect(coverSize()).toBeNull();

    await user.click(radio(shelfView() as HTMLElement, "Grid"));
    await vi.waitFor(() => expect(coverSize()).not.toBeNull());
    expect(shelfCells().every((cell) => cell.classList.contains("shelf-card"))).toBe(true);

    await user.click(radio(coverSize() as HTMLElement, "Small"));
    await vi.waitFor(() => expect(lastSettings()).toMatchObject({ coverSize: "small" }));
    expect(titles()).toEqual(RECENT_ORDER);
  });

  it("restores the remembered view, sort, status filter, and search with the Shelf", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({
      shelf: { status: "ready", entries: viewRows() },
      shelfLabels: SHELF_LABELS,
      shelfView: {
        layout: "list",
        coverSize: "large",
        sort: "title",
        descending: true,
        formats: [],
        statuses: ["reading"],
        search: "",
        collection: null,
      },
    });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));

    expect(shelfCells().every((cell) => cell.classList.contains("shelf-list"))).toBe(true);
    expect(titles()).toEqual(["Origin of Species", "Middlemarch", "Little Nemo"]);
    expect(byLabel("Sort by: Title").textContent).toContain("Title");
    expect(byLabel("Remove filter Status: Reading")).toBeDefined();
  });

  it("answers the host's search, filter-clear, and options Commands", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({
      shelf: { status: "ready", entries: viewRows() },
      shelfLabels: SHELF_LABELS,
      shelfView: {
        layout: "grid",
        coverSize: "medium",
        sort: "recent",
        descending: true,
        formats: [],
        statuses: ["new"],
        search: "",
        collection: null,
      },
    });
    await vi.waitFor(() => expect(titles()).toEqual(["Dracula", "Fortunata y Jacinta"]));
    const searchField = () =>
      el("shelf-root").querySelector<HTMLInputElement>('input[aria-label="Search the Shelf"]');

    frame.port.deliver({ kind: "command", id: "searchShelf" });
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()));

    (document.activeElement as HTMLElement).blur();
    frame.port.deliver({ kind: "command", id: "findInDocument" });
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()));

    frame.port.deliver({ kind: "command", id: "clearShelfFilters" });
    await vi.waitFor(() => expect(titles()).toEqual(RECENT_ORDER));
    expect(lastSettings()).toMatchObject({ statuses: [], formats: [], search: "" });

    frame.port.deliver({ kind: "command", id: "showShelfOptions" });
    await vi.waitFor(() => expect(popover("Filters")).toBeDefined());
  });
});

describe("Collections in the Frame (#946)", () => {
  const collections = [
    { id: "col-1", name: "Research" },
    { id: "col-2", name: "Spanish classics" },
  ];

  function filedRows(): WireShelfRow[] {
    const rows = viewRows();
    return rows.map((row, index) =>
      index === 0
        ? { ...row, collections: ["col-1"] }
        : index === 1
          ? { ...row, collections: ["col-2"] }
          : row
    );
  }

  it("draws the rail, filters by a Collection, and answers the host Collection Commands", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({
      shelf: { status: "ready", entries: filedRows(), collections },
      shelfLabels: SHELF_LABELS,
    });
    const rail = () =>
      el("shelf-root").querySelector<HTMLElement>('aside[aria-label="Collections"]');
    await vi.waitFor(() => expect(rail()).not.toBeNull());
    const user = userEvent.setup();

    // A rail row filters the Shelf; the Worker is told to remember it.
    const research = Array.from(rail()?.querySelectorAll("button") ?? []).find((button) =>
      button.textContent?.startsWith("Research")
    ) as HTMLButtonElement;
    await user.click(research);
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(1));
    const views = posted("shelf-view");
    expect(views[views.length - 1].settings).toMatchObject({ collection: "col-1" });

    // Rename Collection acts on the filtered one; Create posts the change.
    frame.port.deliver({ kind: "command", id: "renameCollection" });
    const field = () =>
      document.querySelector<HTMLInputElement>('[role="dialog"] input[type="text"]');
    await vi.waitFor(() => expect(field()?.value).toBe("Research"));
    await user.clear(field() as HTMLInputElement);
    await user.type(field() as HTMLInputElement, "Notes{Enter}");
    await vi.waitFor(() =>
      expect(posted("shelf-collection")).toContainEqual({
        kind: "shelf-collection",
        action: "rename",
        collectionId: "col-1",
        name: "Notes",
      })
    );

    // New Collection opens the empty dialog from anywhere on the Shelf.
    frame.port.deliver({ kind: "command", id: "newCollection" });
    await vi.waitFor(() => expect(field()?.value).toBe(""));
    await user.type(field() as HTMLInputElement, "Poetry{Enter}");
    await vi.waitFor(() =>
      expect(posted("shelf-collection")).toContainEqual({
        kind: "shelf-collection",
        action: "create",
        name: "Poetry",
      })
    );

    // The Worker's republished Shelf draws the new Collection in the rail.
    frame.port.deliver({
      kind: "shelf",
      state: {
        status: "ready",
        entries: filedRows(),
        collections: [...collections, { id: "col-3", name: "Poetry" }],
      },
    });
    await vi.waitFor(() => expect(rail()?.textContent).toContain("Poetry"));
  });
});

describe("cover jobs on the Shelf (#948)", () => {
  const COVER = "data:image/jpeg;base64,COVER";

  beforeEach(() => {
    // jsdom decodes and draws no image: the bitmap and canvas stand in for them.
    Object.defineProperty(globalThis, "createImageBitmap", {
      configurable: true,
      writable: true,
      value: vi.fn(async () => ({ width: 480, height: 720 })),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage() {},
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(COVER);
  });

  /** The Worker's cover job for `name`, as the Shelf session sends it. */
  function coverJob(name: string, format: string): Record<string, unknown> {
    return {
      kind: "cover-job",
      documentId: "doc-7",
      format,
      size: fixture(name).length,
      foliate: "export {};",
    };
  }

  function coverAnswer(): Record<string, unknown> | undefined {
    return frame?.port.messages.find((message) => message.kind === "cover");
  }

  /** Every read and archive request the Frame sent. */
  function requests(): Record<string, unknown>[] {
    return (frame?.port.messages ?? []).filter((message) =>
      ["read", "zip-list", "zip-entry"].includes(String(message.kind))
    );
  }

  it("reads an EPUB's own cover by the job's id and answers with it", async () => {
    frame = loadFrame("flowing.epub", { shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.open();
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    frame.port.deliver(coverJob("flowing.epub", "epub"));
    await vi.waitFor(() =>
      expect(coverAnswer()).toEqual({ kind: "cover", documentId: "doc-7", coverDataUrl: COVER })
    );
    expect(requests().map((request) => request.documentId)).not.toContain(undefined);
    expect(requests().map((request) => request.name)).toContain("OEBPS/images/cover.png");
    // The Shelf stays as it was while the cover is drawn.
    expect(shelfCells()).toHaveLength(3);
  });

  it("draws a CBZ's cover from its first page in reading order", async () => {
    frame = loadFrame("pages.cbz", { shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.open();
    frame.port.deliver(coverJob("pages.cbz", "cbz"));
    await vi.waitFor(() => expect(coverAnswer()?.coverDataUrl).toBe(COVER));
    const archive = await archiveOf(fixture("pages.cbz"));
    const collator = new Intl.Collator(undefined, { numeric: true });
    const first = archive.entries
      .map(({ name }) => name)
      .filter((name) => /\.(png|jpe?g|gif|webp)$/i.test(name))
      .sort(collator.compare)[0];
    const entries = requests().filter((request) => request.kind === "zip-entry");
    expect(entries.map((request) => request.name)).toEqual([first]);
  });

  it("imports foliate's parsers once for every cover job the Frame runs", async () => {
    const importFoliate = vi.fn(async () => foliate);
    frame = loadFrame("flowing.epub", {
      shelf: READY_SHELF,
      shelfLabels: SHELF_LABELS,
      hooks: { importFoliate },
    });
    frame.open();
    frame.port.deliver(coverJob("flowing.epub", "epub"));
    await vi.waitFor(() => expect(coverAnswer()?.documentId).toBe("doc-7"));
    frame.port.deliver({ ...coverJob("flowing.epub", "epub"), documentId: "doc-8" });
    await vi.waitFor(() => {
      const answers = (frame?.port.messages ?? []).filter((message) => message.kind === "cover");
      expect(answers.map((answer) => answer.documentId)).toEqual(["doc-7", "doc-8"]);
    });
    expect(importFoliate).toHaveBeenCalledTimes(1);
  });

  it("answers with no cover when the Document will not open", async () => {
    frame = loadFrame("corrupt.epub", { shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.open();
    frame.port.deliver(coverJob("corrupt.epub", "epub"));
    await vi.waitFor(() => expect(coverAnswer()).toEqual({ kind: "cover", documentId: "doc-7" }));
  });

  it("answers nothing for a job an open overtook", async () => {
    frame = loadFrame("flowing.epub", { shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.open();
    frame.port.deliver(coverJob("flowing.epub", "epub"));
    frame.open();
    // A fresh job after the open still runs, so the dropped one had time to answer.
    frame.port.deliver({ ...coverJob("flowing.epub", "epub"), documentId: "doc-8" });
    await vi.waitFor(() => expect(coverAnswer()?.documentId).toBe("doc-8"));
    const answers = (frame?.port.messages ?? []).filter((message) => message.kind === "cover");
    expect(answers.map((answer) => answer.documentId)).toEqual(["doc-8"]);
  });
});

describe("Reading Themes on real Documents (#953)", () => {
  const SETTINGS = { fontSize: 100, lineWidth: "medium", pdfFit: "width" as const };
  const root = () => document.documentElement;

  /**
   * The Reading Theme on the Frame's root at the moment the stage first holds
   * a page: the color the Document's first frame is painted in.
   */
  function firstPaintedTheme(): Promise<string | undefined> {
    return new Promise((resolve) => {
      const stage = el("stage");
      const observer = new MutationObserver(() => {
        if (stage.childElementCount === 0) return;
        observer.disconnect();
        resolve(root().dataset.readingTheme);
      });
      observer.observe(stage, { childList: true, subtree: true });
    });
  }

  it.each([
    "light",
    "sepia",
    "dark",
    "black",
  ])("draws an EPUB page in the %s Reading Theme's ink", async (theme) => {
    frame = loadFrame("flowing.epub", { settings: { ...SETTINGS, readingTheme: theme } });
    const painted = firstPaintedTheme();
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    expect(await painted).toBe(theme);
    const host = el("stage").firstElementChild as HTMLElement;
    const css = Array.from((host.shadowRoot as ShadowRoot).querySelectorAll("style"))
      .map((style) => style.textContent)
      .join("\n");
    expect(css).toContain("color: var(--reading-ink");
  });

  it("keeps a CBZ page as drawn and themes only the gutter around it", async () => {
    frame = loadFrame("pages.cbz", {
      format: "cbz",
      settings: { ...SETTINGS, readingTheme: "sepia" },
    });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    expect(root().dataset.readingTheme).toBe("sepia");
    const image = el("stage").querySelector("img") as HTMLImageElement;
    expect(image.getAttribute("style") ?? "").not.toContain("reading");
    expect(image.style.filter).toBe("");
  });

  it("paints the next Document in the Reading Theme from its first frame", async () => {
    frame = loadFrame("flowing.epub", { settings: { ...SETTINGS, readingTheme: "dark" } });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    // The author goes back to the Shelf, which keeps Maibuk's Light or Dark.
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    await vi.waitFor(() => expect(root().dataset.readingTheme).toBeUndefined());
    const painted = firstPaintedTheme();
    frame.open({ settings: { ...SETTINGS, readingTheme: "dark" } });
    expect(await painted).toBe("dark");
  });
});

describe("text settings and per-Document overrides (#954)", () => {
  const WIDE = { fontSize: 100, lineWidth: "wide", pdfFit: "width" as const };
  const sheet = () => within(document.body).getByRole("dialog", { name: LABELS.textSettings });
  /** Every style sheet in the drawn section's shadow root, Reader's and the book's. */
  const css = () => {
    const host = el("stage").firstElementChild as HTMLElement;
    return Array.from((host.shadowRoot as ShadowRoot).querySelectorAll("style"))
      .map((style) => style.textContent)
      .join("\n");
  };
  const posted = (kind: string) =>
    frame?.port.messages.filter((message) => message.kind === kind) ?? [];

  /** Presses Tab until `target` holds focus, as an author reaches a control. */
  async function tabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
    for (let step = 0; step < 40 && document.activeElement !== target; step += 1) {
      await user.tab();
    }
    expect(document.activeElement).toBe(target);
  }

  async function openSheet(settings: Record<string, unknown> = WIDE, textOverride?: unknown) {
    frame = loadFrame("flowing.epub", { settings: settings as OpenOptions["settings"] });
    if (textOverride !== undefined) {
      const deliver = frame.port.deliver.bind(frame.port);
      frame.port.deliver = (message: Record<string, unknown>) =>
        deliver(message.kind === "open" ? { ...message, textOverride } : message);
    }
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    frame.port.deliver({ kind: "command", id: "textSettings" });
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    return userEvent.setup();
  }

  it("draws the defaults: 20 px Wide, line height 1.6, 24 px margins, the book's own styles", async () => {
    await openSheet();
    expect(css()).toContain("font-size: 20px");
    expect(css()).toContain("line-height: 1.6 !important");
    expect(css()).toContain("hyphens: auto !important");
    expect(css()).not.toContain("text-align");
    expect(css()).toContain("font-family: serif");
    // 800 px wide less two 24 px margins.
    expect(el("stage").style.width).toBe("752px");
    expect(within(sheet()).getByText(LABELS.textPixels.replace("{{value}}", "20"))).not.toBeNull();
    expect(within(sheet()).getByText(LABELS.textScopeAllNote)).not.toBeNull();
  });

  it("changes the drawn page from every control by keyboard alone", async () => {
    const user = await openSheet();
    const view = within(sheet());

    await tabTo(user, view.getByRole("slider", { name: LABELS.textMargins }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("stage").style.width).toBe("744px"));

    await tabTo(user, view.getByRole("button", { name: LABELS.textSizeLarger }));
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(css()).toContain("font-size: 22px"));
    await tabTo(user, view.getByRole("button", { name: LABELS.textSizeSmaller }));
    await user.keyboard("{Enter}{Enter}");
    await vi.waitFor(() => expect(css()).toContain("font-size: 18px"));

    await tabTo(user, view.getByRole("slider", { name: LABELS.textLineHeight }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(css()).toContain("line-height: 1.7 !important"));

    const alignment = view.getByRole("radiogroup", { name: LABELS.textAlignment });
    await tabTo(user, within(alignment).getByRole("radio", { name: LABELS.textPublisher }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(css()).toContain("text-align: left !important"));
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(css()).toContain("text-align: justify !important"));

    await tabTo(user, view.getByRole("switch", { name: LABELS.textHyphenation }));
    await user.keyboard(" ");
    await vi.waitFor(() => expect(css()).toContain("hyphens: manual !important"));
    // The arrows and Space stayed with the sheet's controls: the page never turned.
    expect(el("page-indicator").textContent).toBe("1 of 3 in this section");

    const spacing = view.getByRole("radiogroup", { name: LABELS.textParagraphSpacing });
    await tabTo(user, within(spacing).getByRole("radio", { name: LABELS.textPublisher }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() =>
      expect(css()).toContain(".reader-flow p { margin-block: 0 !important; }")
    );
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(css()).toContain("margin-block: 0 0 1em !important"));

    expect(posted("settings").at(-1)).toMatchObject({
      settings: {
        fontSize: 90,
        lineHeight: 1.7,
        margins: 28,
        alignment: "justify",
        hyphenation: false,
        paragraphSpacing: "spaced",
      },
    });
    expect(posted("text-override")).toEqual([]);
  });

  it("drops the book's styles and fonts with Publisher Styles off, and restores them on", async () => {
    const user = await openSheet();
    const toggle = within(sheet()).getByRole("switch", { name: LABELS.publisherStyles });
    await tabTo(user, toggle);
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(css()).not.toContain("font-family: serif"));
    expect(css()).toContain(".reader-flow {");
    expect(frame?.shadowText()).toContain("The spice must flow");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(css()).toContain("font-family: serif"));
  });

  it("keeps the Reading Position across a text setting change", async () => {
    const user = await openSheet();
    await user.keyboard("{Escape}");
    const positions = () => posted("position");
    await vi.waitFor(() => expect(positions().length).toBeGreaterThanOrEqual(1));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));
    await vi.waitFor(() => expect(positions().length).toBeGreaterThanOrEqual(2));
    const before = positions().at(-1) as { position: unknown };
    const count = positions().length;

    frame?.port.deliver({ kind: "command", id: "textSettings" });
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    await tabTo(user, within(sheet()).getByRole("slider", { name: LABELS.textLineHeight }));
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(css()).toContain("line-height: 2.2 !important"));
    await vi.waitFor(() => expect(positions().length).toBeGreaterThan(count));
    expect(el("page-indicator").textContent).toBe("2 of 3 in this section");
    expect((positions().at(-1) as { position: unknown }).position).toEqual(before.position);
  });

  it("gives This Document its own settings by keyboard, then resets it to All Documents", async () => {
    const user = await openSheet();
    const view = within(sheet());
    const scope = view.getByRole("radiogroup", { name: LABELS.textScope });
    await tabTo(user, within(scope).getByRole("radio", { name: LABELS.textScopeAll }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() =>
      expect(
        view.getByText(LABELS.textScopeDocumentNote.replace("{{title}}", "Fixture"))
      ).not.toBeNull()
    );
    expect(posted("text-override").at(-1)).toMatchObject({
      documentId: "doc-1",
      override: { fontSize: 100, alignment: "publisher" },
    });
    const settingsBefore = posted("settings").length;

    const alignment = view.getByRole("radiogroup", { name: LABELS.textAlignment });
    await tabTo(user, within(alignment).getByRole("radio", { name: LABELS.textPublisher }));
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(css()).toContain("text-align: justify !important"));
    expect(posted("text-override").at(-1)).toMatchObject({ override: { alignment: "justify" } });
    expect(posted("settings")).toHaveLength(settingsBefore);

    // "All Documents" edits the defaults; this Document keeps its own.
    await tabTo(user, within(scope).getByRole("radio", { name: LABELS.textScopeDocument }));
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(view.getByText(LABELS.textScopeAllNote)).not.toBeNull());
    expect(
      within(alignment)
        .getByRole("radio", { name: LABELS.textPublisher })
        .getAttribute("aria-checked")
    ).toBe("true");
    expect(css()).toContain("text-align: justify !important");

    await user.keyboard("{ArrowRight}");
    const reset = view.getByRole("button", { name: LABELS.textScopeReset });
    await tabTo(user, reset);
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(css()).not.toContain("text-align"));
    expect(posted("text-override").at(-1)).toEqual({
      kind: "text-override",
      documentId: "doc-1",
      override: null,
    });
    expect(view.getByText(LABELS.textScopeAllNote)).not.toBeNull();
  });

  it("turns Publisher Styles off for This Document only, leaving All Documents' default (#917 story 68)", async () => {
    const user = await openSheet();
    const view = within(sheet());
    const scope = view.getByRole("radiogroup", { name: LABELS.textScope });
    await tabTo(user, within(scope).getByRole("radio", { name: LABELS.textScopeAll }));
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() =>
      expect(
        view.getByText(LABELS.textScopeDocumentNote.replace("{{title}}", "Fixture"))
      ).not.toBeNull()
    );
    const settingsBefore = posted("settings").length;

    const toggle = view.getByRole("switch", { name: LABELS.publisherStyles });
    await tabTo(user, toggle);
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(css()).not.toContain("font-family: serif"));
    expect(posted("text-override").at(-1)).toMatchObject({
      documentId: "doc-1",
      override: { publisherStyles: false },
    });
    // The switch wrote this Document's override, never the defaults.
    expect(posted("settings")).toHaveLength(settingsBefore);

    // All Documents still has Publisher Styles on; this Document keeps its own.
    await tabTo(user, within(scope).getByRole("radio", { name: LABELS.textScopeDocument }));
    await user.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(view.getByText(LABELS.textScopeAllNote)).not.toBeNull());
    expect(view.getByRole("switch", { name: LABELS.publisherStyles })).toBeChecked();
    expect(css()).not.toContain("font-family: serif");
  });

  it("opens a Document in its stored override, editing This Document", async () => {
    await openSheet(WIDE, { ...WIDE, lineHeight: 2, fontSize: 150, alignment: "left" });
    expect(css()).toContain("font-size: 30px");
    expect(css()).toContain("line-height: 2 !important");
    const scope = within(sheet()).getByRole("radiogroup", { name: LABELS.textScope });
    expect(
      within(scope)
        .getByRole("radio", { name: LABELS.textScopeDocument })
        .getAttribute("aria-checked")
    ).toBe("true");
  });

  it("offers only the Reading Theme for a Document that does not reflow", async () => {
    frame = loadFrame("pages.cbz", { format: "cbz", settings: WIDE });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    frame.port.deliver({ kind: "command", id: "textSettings" });
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    expect(within(sheet()).getByRole("radiogroup", { name: LABELS.readingTheme })).not.toBeNull();
    expect(within(sheet()).queryByRole("slider")).toBeNull();
    expect(within(sheet()).queryByRole("switch")).toBeNull();
  });
});

describe("Custom Style (#956)", () => {
  const WIDE = { fontSize: 100, lineWidth: "wide", pdfFit: "width" as const };
  const editor = () => within(document.body).getByRole("dialog", { name: LABELS.customStyle });
  const shadow = () => (el("stage").firstElementChild as HTMLElement).shadowRoot as ShadowRoot;
  const styles = () => Array.from(shadow().querySelectorAll("style"));
  const custom = () => shadow().querySelector("style[data-custom-style]")?.textContent ?? "";
  const posted = (kind: string) =>
    frame?.port.messages.filter((message) => message.kind === kind) ?? [];
  const field = () => within(editor()).getByRole("textbox") as HTMLTextAreaElement;

  async function openEditor(settings: Record<string, unknown> = WIDE) {
    frame = loadFrame("flowing.epub", { settings: settings as OpenOptions["settings"] });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    frame.port.deliver({ kind: "command", id: "customStyle" });
    await vi.waitFor(() => expect(editor()).not.toBeNull());
    return userEvent.setup();
  }

  it("draws after Publisher Styles and the text settings, so the same property wins", async () => {
    await openEditor({ ...WIDE, alignment: "justify", customStyle: "p { text-align: center; }" });
    const all = styles();
    const reader = all[0].textContent ?? "";
    // The text settings set the property with !important...
    expect(reader).toContain("text-align: justify !important");
    // ...and Custom Style sets it again, important inside a cascade layer, which
    // beats every unlayered important rule, the text settings' and the book's.
    expect(custom()).toMatch(/^@layer reader-custom-style \{/);
    expect(custom()).toContain("p { text-align: center !important; }");
    // Drawn before the book's own sheet, so its layer is declared first: the
    // strongest place for important declarations, even against a book's layers.
    const book = all.findIndex((style) => style.textContent?.includes("font-family: serif"));
    expect(all.findIndex((style) => style.hasAttribute("data-custom-style"))).toBeLessThan(book);
  });

  it("colours what is typed by token as it is typed (#917 story 71)", async () => {
    const user = await openEditor();
    field().focus();
    await user.keyboard("/* note */ p {{ color: red; }");
    const tokens = (kind: string) =>
      Array.from(editor().querySelectorAll(`.code-block__t--${kind}`)).map(
        (span) => span.textContent
      );
    await vi.waitFor(() => expect(tokens("selector").join("")).toContain("p"));
    expect(tokens("comment")).toEqual(["/* note */"]);
    expect(tokens("property")).toEqual(["color"]);
    expect(tokens("value").join("").trim()).toBe("red");
    expect(tokens("punctuation").join("")).toContain("{");
    // The coloured layer mirrors the field exactly, so the caret sits on its text.
    const drawn = Array.from(editor().querySelectorAll(".code-block__text"))
      .map((line) => line.textContent)
      .join("\n");
    expect(drawn).toBe(field().value);
  });

  it("is written by keyboard: typing, Tab indents, Esc leaves for Done, Esc closes", async () => {
    frame = loadFrame("flowing.epub", { settings: WIDE as OpenOptions["settings"] });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    frame.port.deliver({ kind: "command", id: "textSettings" });
    const user = userEvent.setup();
    const row = await within(document.body).findByRole("button", {
      name: LABELS.customStyleRow.replace("{{rules}}", LABELS.customStyleNone),
    });
    row.focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(editor()).not.toBeNull());

    field().focus();
    await user.keyboard("p {{{Enter}text-indent: 0;");
    // Enter after a brace indents the next line; Shift+Tab outdents it, Tab
    // inserts two spaces, and focus stays in the editor throughout.
    expect(field().value).toBe("p {\n  text-indent: 0;");
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(field().value).toBe("p {\ntext-indent: 0;");
    await user.keyboard("{Tab}{Enter}}");
    expect(field().value).toBe("p {\ntext-indent: 0;  \n}");
    expect(document.activeElement).toBe(field());

    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(
      within(editor()).getByRole("button", { name: LABELS.done })
    );
    expect(field().value).toBe("p {\ntext-indent: 0;  \n}");
    await vi.waitFor(() => expect(custom()).toContain("text-indent: 0 !important"));
    expect(posted("settings").at(-1)).toMatchObject({
      settings: { customStyle: "p {\ntext-indent: 0;  \n}" },
    });
    // The keys stayed in the editor: the page never turned.
    expect(el("page-indicator").textContent).toBe("1 of 3 in this section");

    await user.keyboard("{Escape}");
    expect(within(document.body).queryByRole("dialog", { name: LABELS.customStyle })).toBeNull();
  });

  it("removes a network url() and reports it with its line", async () => {
    const user = await openEditor();
    field().focus();
    await user.keyboard(
      "p {{ color: red; }{Enter}body {{ background: url(https://example.net/bg.png); }"
    );
    const report = await within(editor()).findByRole("status");
    await vi.waitFor(() =>
      expect(report.textContent).toBe(
        `${LABELS.customStyleRemoved.replace("{{count}}", "1")} ${LABELS.customStyleOnLine.replace("{{lines}}", "2")} ${LABELS.customStyleNetwork}`
      )
    );
    await vi.waitFor(() => expect(custom()).toContain("color: red !important"));
    expect(custom()).not.toContain("example.net");
  });

  it("inserts each snippet's CSS", async () => {
    const user = await openEditor();
    await user.click(
      within(editor()).getByRole("button", { name: LABELS.customStyleSnippetIndents })
    );
    expect(field().value).toBe("p {\n  text-indent: 0;\n}\n");
    await user.click(within(editor()).getByRole("button", { name: LABELS.customStyleSnippetLeft }));
    expect(field().value).toBe(
      "p {\n  text-indent: 0;\n}\n\np, li, blockquote {\n  text-align: left;\n}\n"
    );
    await vi.waitFor(() => expect(custom()).toContain("text-align: left !important"));
  });

  it("stores This Document's Custom Style in its override and Revert restores it", async () => {
    const user = await openEditor({ ...WIDE, customStyle: "p { margin: 0; }" });
    const scope = within(editor()).getByRole("radiogroup", { name: LABELS.textScope });
    await user.click(within(scope).getByRole("radio", { name: LABELS.textScopeDocument }));
    expect(within(editor()).queryByText(LABELS.customStyleFileAll)).toBeNull();
    expect(within(editor()).getByText(/^Custom Style for /)).not.toBeNull();
    field().focus();
    await user.keyboard("{Control>}{End}{/Control}{Enter}a {{ color: blue; }");
    await vi.waitFor(() =>
      expect(posted("text-override").at(-1)).toMatchObject({
        documentId: "doc-1",
        override: { customStyle: "p { margin: 0; }\na { color: blue; }" },
      })
    );
    // The defaults kept theirs.
    expect(posted("settings").some((m) => JSON.stringify(m).includes("color: blue"))).toBe(false);
    await user.click(within(editor()).getByRole("button", { name: LABELS.customStyleRevert }));
    expect(field().value).toBe("p { margin: 0; }");
    expect(posted("text-override").at(-1)).toMatchObject({
      override: { customStyle: "p { margin: 0; }" },
    });
  });
});

describe("fonts: Publisher, bundled, system, and imported (#955)", () => {
  const WIDE = { fontSize: 100, lineWidth: "wide", pdfFit: "width" as const };
  const GARAMOND = {
    id: "f1",
    name: "EB Garamond",
    fileName: "EBGaramond-Regular.otf",
    size: 421888,
  };
  const textSheet = () => within(document.body).getByRole("dialog", { name: LABELS.textSettings });
  const picker = () => within(document.body).getByRole("dialog", { name: LABELS.textFont });
  const css = () => {
    const host = el("stage").firstElementChild as HTMLElement;
    return Array.from((host.shadowRoot as ShadowRoot).querySelectorAll("style"))
      .map((style) => style.textContent)
      .join("\n");
  };
  const posted = (kind: string) =>
    frame?.port.messages.filter((message) => message.kind === kind) ?? [];

  async function tabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
    for (let step = 0; step < 40 && document.activeElement !== target; step += 1) {
      await user.tab();
    }
    expect(document.activeElement).toBe(target);
  }

  /** Opens a Flowing Document with `extra` fields on the open message, and its text settings. */
  async function openSheet(settings: Record<string, unknown> = WIDE, extra: object = {}) {
    frame = loadFrame("flowing.epub", { settings: settings as OpenOptions["settings"] });
    const deliver = frame.port.deliver.bind(frame.port);
    frame.port.deliver = (message: Record<string, unknown>) =>
      deliver(message.kind === "open" ? { ...message, ...extra } : message);
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    frame.port.deliver({ kind: "command", id: "textSettings" });
    await vi.waitFor(() => expect(textSheet()).not.toBeNull());
    return userEvent.setup();
  }

  /** Answers the Frame's last `font-read`, with bytes or as gone. */
  function answerFontRead(bytes: boolean) {
    const read = posted("font-read").at(-1) as { id: number; fontId: string };
    frame?.port.deliver(
      bytes
        ? { kind: "font-data", id: read.id, buffer: new ArrayBuffer(16) }
        : { kind: "font-error", id: read.id }
    );
    return read;
  }

  it("picks a bundled font by keyboard, draws the page in it, and keeps it for All Documents", async () => {
    const user = await openSheet();
    await tabTo(
      user,
      within(textSheet()).getByRole("button", {
        name: "Font, Publisher",
      })
    );
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(picker()).not.toBeNull());
    const view = within(picker());
    // The picked font's radio takes focus, so the arrows move the choice.
    expect(document.activeElement).toBe(
      view.getByRole("radio", { name: new RegExp(LABELS.fontPublisher) })
    );
    await user.keyboard("{ArrowDown}");
    await vi.waitFor(() =>
      expect(css()).toContain('font-family: "Literata", Georgia, serif !important')
    );
    expect(view.getByRole("radio", { name: /Literata/ })).toHaveProperty("checked", true);
    expect(posted("settings").at(-1)).toMatchObject({ settings: { font: "literata" } });
    expect(posted("text-override")).toEqual([]);
    // The arrows stayed with the picker: the page never turned.
    expect(el("page-indicator").textContent).toBe("1 of 3 in this section");

    // Esc closes the picker only, back to the sheet with focus on the Font row.
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(textSheet()).not.toBeNull());
    expect(document.activeElement).toBe(
      within(textSheet()).getByRole("button", { name: "Font, Literata" })
    );
  });

  it("draws the system serif and sans, and the Publisher font again", async () => {
    const user = await openSheet();
    frame?.port.deliver({ kind: "command", id: "chooseFont" });
    await vi.waitFor(() => expect(picker()).not.toBeNull());
    await user.click(
      within(picker()).getByRole("radio", { name: new RegExp(LABELS.fontSystemSans) })
    );
    await vi.waitFor(() => expect(css()).toContain("font-family: sans-serif !important"));
    await user.click(
      within(picker()).getByRole("radio", { name: new RegExp(LABELS.fontSystemSerif) })
    );
    await vi.waitFor(() => expect(css()).toContain("font-family: serif !important"));
    await user.click(
      within(picker()).getByRole("radio", { name: new RegExp(LABELS.fontPublisher) })
    );
    await vi.waitFor(() =>
      expect(css()).not.toContain("!important; }\n.reader-flow, .reader-flow * { font-family")
    );
    expect(css()).not.toMatch(/font-family: [^;]+ !important/);
  });

  it("keeps a font for This Document alone in its override", async () => {
    const user = await openSheet(WIDE, { textOverride: { fontSize: 100 } });
    frame?.port.deliver({ kind: "command", id: "chooseFont" });
    await vi.waitFor(() => expect(picker()).not.toBeNull());
    expect(within(picker()).getByText(LABELS.textScopeDocument)).not.toBeNull();
    await user.click(within(picker()).getByRole("radio", { name: /OpenDyslexic/ }));
    await vi.waitFor(() =>
      expect(css()).toContain('font-family: "OpenDyslexic", sans-serif !important')
    );
    expect(posted("text-override").at(-1)).toMatchObject({ override: { font: "opendyslexic" } });
    expect(
      posted("settings").filter(
        (m) => (m as { settings: { font?: string } }).settings.font === "opendyslexic"
      )
    ).toEqual([]);
  });

  it("imports a font through the Worker and reads in it once its bytes arrive", async () => {
    const user = await openSheet();
    frame?.port.deliver({ kind: "command", id: "chooseFont" });
    await vi.waitFor(() => expect(picker()).not.toBeNull());
    await user.click(within(picker()).getByRole("button", { name: LABELS.fontImport }));
    expect(posted("font-import")).toHaveLength(1);
    await vi.waitFor(() =>
      expect(within(picker()).getByRole("button", { name: LABELS.fontImporting })).toHaveProperty(
        "disabled",
        true
      )
    );

    frame?.port.deliver({ kind: "fonts", fonts: [GARAMOND], imported: "f1" });
    await vi.waitFor(() => expect(posted("font-read")).toHaveLength(1));
    expect(answerFontRead(true).fontId).toBe("f1");
    await vi.waitFor(() =>
      expect(css()).toContain('font-family: "maibuk-user-f1", serif !important')
    );
    const view = within(picker());
    expect(view.getByRole("radio", { name: /EB Garamond/ })).toHaveProperty("checked", true);
    expect(view.getByText("EBGaramond-Regular.otf · 412 KB")).not.toBeNull();
    expect(posted("settings").at(-1)).toMatchObject({ settings: { font: "user:f1" } });

    await user.click(view.getByRole("button", { name: "Remove EB Garamond" }));
    expect(posted("font-remove").at(-1)).toMatchObject({ fontId: "f1" });
  });

  it("says so when the picked file is not a font", async () => {
    const user = await openSheet();
    frame?.port.deliver({ kind: "command", id: "chooseFont" });
    await vi.waitFor(() => expect(picker()).not.toBeNull());
    await user.click(within(picker()).getByRole("button", { name: LABELS.fontImport }));
    frame?.port.deliver({ kind: "fonts", fonts: [], error: "unreadable" });
    await vi.waitFor(() =>
      expect(within(picker()).getByRole("alert").textContent).toBe(LABELS.fontImportError)
    );
  });

  it("opens a Document whose font file is gone in the Publisher font, with the fallback note", async () => {
    await openSheet({ ...WIDE, font: "user:f1" }, { fonts: [GARAMOND] });
    await vi.waitFor(() => expect(posted("font-read")).toHaveLength(1));
    answerFontRead(false);
    await vi.waitFor(() =>
      expect(within(textSheet()).getByText(LABELS.fontFallback)).not.toBeNull()
    );
    expect(css()).not.toContain("maibuk-user-f1");
    expect(
      within(textSheet()).getByRole("button", {
        name: "Font, Publisher",
      })
    ).not.toBeNull();
    // The Document keeps its choice, so the font returns if its file does.
    expect(
      posted("settings").filter(
        (m) => (m as { settings: { font?: string } }).settings.font === "publisher"
      )
    ).toEqual([]);
  });
});

describe("Code view (#957)", () => {
  const panel = () => within(document.body).getByRole("dialog", { name: LABELS.codeView });
  const code = () => within(panel()).getByRole("textbox");
  const version = (label: string) => within(panel()).getByRole("radio", { name: label });

  async function openWithShortcut() {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{Control>}{Shift>}U{/Shift}{/Control}");
    await vi.waitFor(() => expect(code().textContent).toContain("<?xml"));
    return user;
  }

  it("opens by Ctrl+Shift+U on the section as in file, and As displayed shows the sanitized output", async () => {
    const user = await openWithShortcut();
    expect(within(panel()).getByText("OEBPS/chapter1.xhtml")).not.toBeNull();
    expect(code().textContent).toContain(
      '<link rel="stylesheet" type="text/css" href="style.css"/>'
    );
    expect(code().textContent).toContain("https://example.com/tracker.png");

    await user.click(version(LABELS.codeViewShown));
    await vi.waitFor(() => expect(code().textContent).not.toContain("<?xml"));
    expect(code().textContent).toContain("The spice must flow across Arrakis.");
    expect(code().textContent).not.toContain("https://example.com/tracker.png");
    expect(within(panel()).getByText(LABELS.codeViewShownCaption)).not.toBeNull();

    await user.keyboard("{Escape}");
    expect(within(document.body).queryByRole("dialog", { name: LABELS.codeView })).toBeNull();
  });

  it("shows the styles by keyboard: the file's sheet, then the drawn copy without the network", async () => {
    const user = await openWithShortcut();
    await user.click(within(panel()).getByRole("tab", { name: LABELS.codeViewMarkup }));
    await user.keyboard("{ArrowRight}");
    expect(within(panel()).getByRole("tab", { selected: true }).textContent).toBe(
      LABELS.codeViewStyles
    );
    expect(code().textContent).toContain("/* OEBPS/style.css */");
    expect(code().textContent).toContain('@import url("https://example.com/evil.css");');

    await user.click(version(LABELS.codeViewShown));
    expect(code().textContent).toContain("font-family: serif");
    expect(code().textContent).not.toContain("example.com");
  });

  it("is read-only: typing changes nothing and nothing is written", async () => {
    const user = await openWithShortcut();
    const before = code().textContent;
    const settings = posted("settings").length;
    code().focus();
    await user.keyboard("abc{Enter}{Backspace}");
    expect(code().textContent).toBe(before);
    expect(posted("settings").length).toBe(settings);
  });

  it("Copy hands the shown version to the Worker's clipboard", async () => {
    const user = await openWithShortcut();
    await user.click(within(panel()).getByRole("button", { name: LABELS.codeViewCopy }));
    const copied = posted("copy-text").at(-1) as { text: string };
    expect(copied.text.startsWith("<?xml")).toBe(true);
    expect(copied.text).toContain("https://example.com/tracker.png");

    await user.click(version(LABELS.codeViewShown));
    await user.click(within(panel()).getByRole("button", { name: LABELS.codeViewCopy }));
    expect((posted("copy-text").at(-1) as { text: string }).text).not.toContain("tracker.png");
  });

  it("follows the section on screen as pages turn", async () => {
    await openWithShortcut();
    for (let page = 0; page < 3; page += 1)
      frame?.port.deliver({ kind: "command", id: "nextPage" });
    await vi.waitFor(() => expect(code().textContent).toContain("<h1>Two</h1>"));
    expect(code().textContent).toContain("<script>");
    expect(within(panel()).getByText("OEBPS/chapter2.xhtml")).not.toBeNull();
  });

  it("opens from More reading options", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("m");
    await user.click(el("reading-more"));
    await user.click(menuRow(LABELS.codeView));
    await vi.waitFor(() => expect(code().textContent).toContain("<?xml"));
  });

  it("is not offered on a comic: the shortcut does nothing and the menu has no row", async () => {
    frame = loadFrame("pages.cbz", { format: "cbz" });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    const user = userEvent.setup();
    await user.keyboard("{Control>}{Shift>}U{/Shift}{/Control}");
    expect(within(document.body).queryByRole("dialog", { name: LABELS.codeView })).toBeNull();
    await user.keyboard("m");
    await user.click(el("reading-more"));
    expect(menuRows()).not.toContain(LABELS.codeView);
  });
});

describe("Bookmarks in reflowable and comic Documents (#958)", () => {
  const stored = () =>
    (posted("bookmarks").at(-1)?.bookmarks ?? null) as
      | { id: string; position: Record<string, unknown>; where: string; text: string }[]
      | null;
  const rows = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>("#bookmarks-panel .bookmark__jump"));

  it("bookmarks a Flowing page by its CFI with its first words, and jumps back to it", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    const user = userEvent.setup();
    await user.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));
    await user.keyboard("b");
    const mark = stored()?.[0];
    expect(mark?.position.kind).toBe("cfi");
    expect(mark?.where).toMatch(/%$/);
    expect(mark?.text).not.toBe("");

    await user.keyboard("{Home}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    await user.keyboard("{Shift>}B{/Shift}");
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0].textContent).toContain(mark?.text.slice(0, 20) ?? "");
    await user.click(rows()[0]);
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("2 of 3 in this section"));
    await vi.waitFor(() => expect(rows()[0].getAttribute("aria-current")).toBe("location"));

    await user.click(
      within(document.body).getByRole("button", {
        name: fill(LABELS.bookmarkRemoveNamed, { where: mark?.where ?? "" }),
      })
    );
    expect(stored()).toEqual([]);
  });

  it("leaves no focus step running after the Frame is torn down mid-open", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
    });
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "B", shiftKey: true, bubbles: true })
    );
    expect(el("bookmarks-panel")).not.toBeNull();
    for (const cleanup of frame.cleanups) cleanup();
    frame.cleanups.length = 0;
    // A late retry would run after the test environment is gone (#958 CI).
    const frames = vi.spyOn(window, "requestAnimationFrame");
    try {
      vi.advanceTimersByTime(1000);
      expect(frames).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(document.body);
    } finally {
      frames.mockRestore();
      vi.useRealTimers();
    }
  });

  it("bookmarks a CBZ page by its page index and jumps to it from the list", async () => {
    frame = loadFrame("pages.cbz", { format: "cbz" });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    const user = userEvent.setup();
    await user.keyboard("{End}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("8 of 8"));
    await user.keyboard("b");
    expect(stored()?.[0]).toMatchObject({ position: { kind: "page", page: 7 }, text: "" });
    expect(stored()?.[0].where).toContain("p. 8");
    await user.keyboard("{Home}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    await user.keyboard("{Shift>}B{/Shift}");
    await vi.waitFor(() => expect(document.activeElement).toBe(rows()[0]));
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("8 of 8"));
  });
});

describe("Highlights and the selection menu (#959)", () => {
  type Stored = {
    id: string;
    section: number;
    start: number;
    end: number;
    color: string;
    note: string;
    text: string;
  };
  /** The range the test selected; jsdom keeps no selection inside a shadow root. */
  let pick: Range | null = null;
  const hooks = { selectionRange: () => pick?.cloneRange() ?? null };
  const shadow = () =>
    (document.getElementById("stage")?.firstElementChild as HTMLElement).shadowRoot as ShadowRoot;
  const stored = () => (posted("highlights").at(-1)?.highlights ?? null) as Stored[] | null;
  const marks = () => Array.from(shadow().querySelectorAll<HTMLElement>(".reader-hl"));
  const marked = () =>
    marks()
      .map((mark) => mark.textContent)
      .join("");
  const menu = () => within(document.body).queryByRole("toolbar", { name: LABELS.selectionMenu });
  const button = (name: string) => within(document.body).getByRole("button", { name });
  const inMenu = (name: string) => within(menu() as HTMLElement).getByRole("button", { name });
  const swatch = (color: string) =>
    inMenu(fill(LABELS.highlightWith, { color: color.toLocaleLowerCase() }));

  function select(needle: string) {
    const content = shadow().querySelector(".reader-flow") as HTMLElement;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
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

  async function openBook(options: OpenOptions = {}) {
    pick = null;
    frame = loadFrame("flowing.epub", { ...options, hooks });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 3 in this section"));
    return userEvent.setup();
  }

  async function highlightByKeyboard(user: ReturnType<typeof userEvent.setup>, needle: string) {
    select(needle);
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await vi.waitFor(() => expect(document.activeElement).toBe(swatch(LABELS.colorYellow)));
  }

  it("Shift+F10 opens the menu on a selection; every item is reachable and a swatch highlights", async () => {
    const user = await openBook();
    await highlightByKeyboard(user, "spice must flow");
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(inMenu(LABELS.selectionFind));
    await user.keyboard("{Home}{ArrowRight}");
    expect(document.activeElement).toBe(swatch(LABELS.colorGreen));
    for (const name of [LABELS.colorBlue, LABELS.colorPink, LABELS.colorPurple]) {
      await user.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(swatch(name));
    }
    for (const name of [
      LABELS.selectionNote,
      LABELS.selectionLookUp,
      LABELS.selectionCopy,
      LABELS.selectionFind,
    ]) {
      await user.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(inMenu(name));
    }
    await user.keyboard("{Home}{ArrowRight}");
    pick = null;
    await user.keyboard("{Enter}");
    expect(stored()).toMatchObject([
      { section: 0, color: "green", note: "", text: "spice must flow" },
    ]);
    expect(menu()).toBeNull();
    await vi.waitFor(() => expect(marked()).toBe("spice must flow"));
  });

  it("with no selection, Shift+F10 in Find acts on the current match: a keyboard-only selection", async () => {
    const user = await openBook();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "must flow");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 1"));
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await vi.waitFor(() => expect(document.activeElement).toBe(swatch(LABELS.colorYellow)));
    await user.keyboard("{Enter}");
    expect(stored()).toMatchObject([{ section: 0, color: "yellow", text: "must flow" }]);
    await vi.waitFor(() => expect(marked()).toBe("must flow"));
  });

  it("drops below the selection rather than cover the Find bar", async () => {
    const user = await openBook();
    await user.keyboard("{Control>}f{/Control}");
    await user.type(el("search-input"), "must flow");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(el("search-status").textContent).toBe("1 of 1"));
    // jsdom lays nothing out: the match sits 150 px down, the Find bar ends at
    // 80 px, so the 112 px menu fits above the match only by covering the bar.
    const box = (top: number, bottom: number) =>
      ({ top, bottom, left: 300, right: 420, width: 120, height: bottom - top }) as DOMRect;
    const ranges = vi
      .spyOn(Range.prototype, "getBoundingClientRect")
      .mockReturnValue(box(150, 170));
    el("search-bar").getBoundingClientRect = () => box(0, 80);
    try {
      await user.keyboard("{Shift>}{F10}{/Shift}");
      await vi.waitFor(() => expect(menu()).not.toBeNull());
      expect((menu() as HTMLElement).style.top).toBe("180px");
    } finally {
      ranges.mockRestore();
    }
  });

  it("Escape closes the menu and stores nothing", async () => {
    const user = await openBook();
    await highlightByKeyboard(user, "spice");
    pick = null;
    await user.keyboard("{Escape}");
    expect(menu()).toBeNull();
    expect(stored()).toBeNull();
  });

  describe("Look up (#962)", () => {
    const lookUp = () => within(document.body).queryByRole("dialog", { name: LABELS.lookUpTitle });
    /** Answers the Frame's last `lookup` the way the Worker relays `lookup.word`. */
    function answer(definition: string | null) {
      const request = posted("lookup").at(-1) as { id: number };
      frame?.port.deliver({ kind: "lookup-result", id: request.id, definition });
    }

    it("looks the word up in the Document's language and shows the sanitized definition", async () => {
      const user = await openBook();
      select("Arrakis");
      await user.keyboard("{Shift>}{F10}{/Shift}");
      await user.click(inMenu(LABELS.selectionLookUp));
      expect(menu()).toBeNull();
      expect(posted("lookup").at(-1)).toMatchObject({ word: "Arrakis", language: "en" });
      const dialog = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS.lookUpTitle })
      );
      expect(within(dialog).getByRole("status").textContent).toBe(LABELS.lookUpLoading);
      answer(
        '<ol><li onclick="alert(1)">A desert planet.</li></ol><script>window.ran = true</script>'
      );
      await vi.waitFor(() => expect(dialog.textContent).toContain("A desert planet."));
      expect(dialog.querySelector("script, [onclick]")).toBeNull();
      expect(dialog.textContent).toContain(
        fill(LABELS.lookUpFromDocument, { language: "English" })
      );
      expect(dialog.textContent).toContain(LABELS.lookUpAttribution);
    });

    it("falls back to the app language when the Document names none", async () => {
      pick = null;
      const noLanguage = {
        ...foliate,
        makeFB2: async (...args: unknown[]) => {
          const book = await (foliate.makeFB2 as (...a: unknown[]) => Promise<any>)(...args);
          book.metadata = { ...book.metadata, language: undefined };
          return book;
        },
      };
      frame = loadFrame("story.fb2", {
        format: "fb2",
        language: "es",
        hooks: { ...hooks, importFoliate: async () => noLanguage },
      });
      frame.open();
      const user = userEvent.setup();
      await vi.waitFor(() => expect(shadow().querySelector(".reader-flow")).not.toBeNull());
      const content = shadow().querySelector(".reader-flow") as HTMLElement;
      const text = textNodes(content)[0] as Text;
      pick = document.createRange();
      pick.setStart(text, 0);
      pick.setEnd(text, Math.min(4, text.data.length));
      await user.keyboard("{Shift>}{F10}{/Shift}");
      await user.click(
        within(
          within(document.body).getByRole("toolbar", { name: LABELS_ES.selectionMenu })
        ).getByRole("button", { name: LABELS_ES.selectionLookUp })
      );
      expect(posted("lookup").at(-1)).toMatchObject({ language: "es" });
      const dialog = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS_ES.lookUpTitle })
      );
      expect(dialog.textContent).toContain(fill(LABELS_ES.lookUpFromApp, { language: "Español" }));
    });

    it("says No definition found, and View on Wiktionary and Copy word go through the Worker", async () => {
      const user = await openBook();
      select("Arrakis");
      frame?.port.deliver({ kind: "command", id: "lookUpSelection" });
      const dialog = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS.lookUpTitle })
      );
      answer(null);
      await vi.waitFor(() =>
        expect(within(dialog).getByRole("status").textContent).toBe(LABELS.lookUpNotFound)
      );
      expect(LABELS.lookUpNotFound).toBe("No definition found");
      expect(LABELS.lookUpWiktionary).toBe("View on Wiktionary");
      const link = within(dialog).getByRole("link", { name: LABELS.lookUpWiktionary });
      expect(link.getAttribute("href")).toBe("https://en.wiktionary.org/wiki/Arrakis");
      await user.click(link);
      expect(posted("lookup-page").at(-1)).toMatchObject({ word: "Arrakis", language: "en" });
      await user.click(within(dialog).getByRole("button", { name: LABELS.lookUpCopy }));
      expect(posted("copy-text").at(-1)).toMatchObject({ text: "Arrakis" });
    });

    it("opens from the menu by keyboard; Escape closes it and returns focus", async () => {
      const user = await openBook();
      // Keyboard only: Find puts the match under the menu, as Shift+F10 in Find does.
      await user.keyboard("{Control>}f{/Control}");
      await user.type(el("search-input"), "Arrakis");
      await user.keyboard("{Enter}");
      await vi.waitFor(() => expect(el("search-status").textContent).toMatch(/^1 of/));
      const before = document.activeElement;
      expect(before).toBe(el("search-input"));
      await user.keyboard("{Shift>}{F10}{/Shift}");
      await vi.waitFor(() => expect(document.activeElement).toBe(swatch(LABELS.colorYellow)));
      await user.keyboard("{End}{ArrowLeft}{ArrowLeft}");
      expect(document.activeElement).toBe(inMenu(LABELS.selectionLookUp));
      await user.keyboard("{Enter}");
      const dialog = await vi.waitFor(() =>
        within(document.body).getByRole("dialog", { name: LABELS.lookUpTitle })
      );
      await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      await user.keyboard("{Escape}");
      expect(lookUp()).toBeNull();
      expect(document.activeElement).toBe(before);
      // Escape closed the top layer only: Find is still open.
      expect(el("search-bar").hidden).toBe(false);
    });
  });

  it("a CBZ offers no selection menu and stores no Highlight (#960)", async () => {
    frame = loadFrame("pages.cbz", { format: "cbz", hooks });
    frame.open();
    await vi.waitFor(() => expect(el("page-indicator").textContent).toBe("1 of 8"));
    pick = document.createRange();
    pick.selectNodeContents(el("stage"));
    const user = userEvent.setup();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(menu()).toBeNull();
    frame.port.deliver({ kind: "command", id: "highlightSelection" });
    expect(stored()).toBeNull();
  });

  it("a long-press's context menu on touch opens the selection menu instead of the browser's", async () => {
    await openBook();
    select("Arrakis");
    const press = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el("viewer").dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(menu()).not.toBeNull());
  });

  it("redraws a Highlight at the same words after a font size change and on reopening", async () => {
    const user = await openBook();
    await highlightByKeyboard(user, "must flow across");
    pick = null;
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(marked()).toBe("must flow across"));
    frame?.port.deliver({ kind: "command", id: "increaseFontSize" });
    await vi.waitFor(() => expect(posted("settings").length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(marked()).toBe("must flow across"));
    const saved = stored();
    for (const cleanup of frame?.cleanups ?? []) cleanup();
    await openBook({ highlights: saved });
    await vi.waitFor(() => expect(marked()).toBe("must flow across"));
    expect(shadow().textContent).toContain("The spice must flow across Arrakis.");
  });

  it("Copy and Find in Document act on the selected text", async () => {
    const user = await openBook();
    select("spice must");
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await user.click(inMenu(LABELS.selectionCopy));
    expect(posted("copy-text").at(-1)).toMatchObject({ text: "spice must" });
    expect(menu()).toBeNull();
    select("Arrakis");
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await user.click(inMenu(LABELS.selectionFind));
    expect(el("search-bar").hidden).toBe(false);
    expect((el("search-input") as HTMLInputElement).value).toBe("Arrakis");
  });

  it("Note adds a Highlight with a note and its dot; a tap on it edits the color, then deletes it", async () => {
    const user = await openBook();
    select("spice must flow");
    await user.keyboard("{Shift>}{F10}{/Shift}");
    pick = null;
    await user.click(inMenu(LABELS.selectionNote));
    const dialog = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
    );
    expect(dialog.querySelector("blockquote")?.textContent).toBe("spice must flow");
    await user.type(within(dialog).getByLabelText(LABELS.highlightNote), "Plain dress.");
    await user.click(within(dialog).getByRole("button", { name: LABELS.highlightSave }));
    expect(stored()).toMatchObject([
      { color: "yellow", note: "Plain dress.", text: "spice must flow" },
    ]);
    await vi.waitFor(() => expect(shadow().querySelectorAll(".reader-hl-dot")).toHaveLength(1));
    expect(marks().at(-1)?.nextElementSibling?.classList.contains("reader-hl-dot")).toBe(true);

    await user.click(marks()[0]);
    const edit = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: LABELS.highlightTitle })
    );
    const yellow = within(edit).getByRole("radio", { name: LABELS.colorYellow });
    expect(yellow.getAttribute("aria-checked")).toBe("true");
    yellow.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toBe(
      within(edit).getByRole("radio", { name: LABELS.colorBlue })
    );
    await user.click(within(edit).getByRole("button", { name: LABELS.highlightSave }));
    expect(stored()).toMatchObject([{ color: "blue", note: "Plain dress." }]);
    await vi.waitFor(() => expect(marks()[0].dataset.color).toBe("blue"));

    await user.click(marks()[0]);
    await user.click(await vi.waitFor(() => button(LABELS.highlightDelete)));
    expect(stored()).toEqual([]);
    await vi.waitFor(() => expect(marks()).toHaveLength(0));
    expect(shadow().querySelector(".reader-hl-dot")).toBeNull();
  });

  it("draws the E-ink underline over the fill in E-ink Mode", async () => {
    await openBook({
      highlights: [
        {
          id: "h",
          section: 0,
          start: 4,
          end: 9,
          color: "pink",
          note: "",
          text: "",
          where: "",
          createdAt: 1,
        },
      ],
    });
    frame?.port.deliver({ kind: "appearance", appearance: { colorScheme: "light", eink: true } });
    await vi.waitFor(() =>
      expect(marks()[0]?.getAttribute("style")).toContain(
        "text-decoration:underline var(--highlight-underline-pink)"
      )
    );
    expect(marks()[0].getAttribute("style")).toContain("background-color:var(--highlight-pink)");
  });
});

describe("Reading Stats (#964)", () => {
  const MIN = 60_000;
  // 29 November 2026, local noon: day 333 of the year.
  const NOW = new Date(2026, 10, 29, 12).getTime();
  const STATS = {
    days: {
      "2025-12-30": 20 * MIN,
      "2025-12-31": 40 * MIN,
      "2026-03-02": 10 * MIN,
      "2026-11-20": 45 * MIN,
      "2026-11-21": 90 * MIN,
    },
    documents: {
      "doc-1": {
        ms: 2 * 60 * MIN,
        sessions: 3,
        read: 0.5,
        finishedAt: new Date(2026, 10, 21, 20).getTime(),
        // 50,000 words in 2 hours: 417 words per minute.
        words: 50_000,
        wordMs: 2 * 60 * MIN,
      },
      // 9,000 words in 30 minutes: 300 words per minute.
      "doc-2": { ms: 30 * MIN, sessions: 1, read: 0.1, words: 9_000, wordMs: 30 * MIN },
      // Removed from the Shelf: its time stays in the heatmap and totals. It
      // was read before Reader counted words, so it has no words per minute.
      "doc-gone": { ms: 25 * MIN, sessions: 1, read: 0.2 },
    },
    sessions: [
      {
        documentId: "doc-1",
        start: new Date(2026, 10, 20, 9).getTime(),
        end: 0,
        ms: 45 * MIN,
      },
      {
        documentId: "doc-1",
        start: new Date(2026, 10, 28, 9).getTime(),
        end: 0,
        ms: 30 * MIN,
      },
    ],
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const heatmap = () =>
    el("shelf-root").querySelector<HTMLElement>('[role="img"][aria-label^="Calendar"]');
  const cell = (day: string) => el("shelf-root").querySelector<HTMLElement>(`[data-day="${day}"]`);
  const totals = () =>
    Array.from(el("shelf-root").querySelectorAll(".stats-total")).map((card) =>
      Array.from(card.children).map((part) => part.textContent)
    );

  async function openStats(stats: unknown = STATS) {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.port.deliver({ kind: "reading-stats", stats });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    const user = userEvent.setup();
    // The Shelf tab is the first stop; Tab reaches Stats and Enter opens it.
    await user.tab();
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Stats");
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(heatmap()).not.toBeNull());
    return user;
  }

  it("draws the heatmap and totals from Reading Stats, a removed Document's time included", async () => {
    await openStats();
    const nav = el("shelf-root").querySelector('nav[aria-label="Reader"]') as HTMLElement;
    expect(within(nav).getByRole("button", { name: "Stats" }).getAttribute("aria-current")).toBe(
      "page"
    );
    expect(within(el("shelf-root")).getByRole("heading", { name: "Reading Stats" })).toBeTruthy();
    // 10 + 45 + 90 minutes in 2026 on three days.
    expect(heatmap()?.getAttribute("aria-label")).toBe(
      "Calendar of reading time in 2026: read on 3 days, 2 hours in total."
    );
    expect(cell("2026-11-21")?.className).toContain("stats-cell--4");
    expect(cell("2026-11-21")?.getAttribute("title")).toBe("Nov 21: 90 min");
    expect(cell("2026-11-20")?.className).toContain("stats-cell--3");
    expect(cell("2026-03-02")?.className).toContain("stats-cell--1");
    expect(cell("2026-11-22")?.getAttribute("title")).toBe("Nov 22: no reading");
    // Days after today are blank.
    expect(cell("2026-11-30")).toBeNull();
    expect(totals()).toEqual([
      ["Time read", "2 h", "in 2026"],
      ["Documents finished", "1", "1 this month"],
      // 59,000 words over the 150 minutes they were read in; doc-gone has no words.
      ["Average speed", "393 wpm", "words per minute"],
      ["Days read", "3", "of 333 so far"],
    ]);
    // The table lists the Documents still on the Shelf.
    const rows = within(el("shelf-root")).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toContain("Dune");
    expect(rows[1]?.textContent).toContain("2 h");
    expect(rows[1]?.textContent).toContain("417 wpm");
    expect(rows[2]?.textContent).toContain("Emma");
    expect(rows[2]?.textContent).toContain("300 wpm");
    expect(el("shelf-root").textContent).not.toContain("doc-gone");
  });

  it("moves between years and sorts the table by keyboard", async () => {
    const user = await openStats();
    const previous = within(el("shelf-root")).getByRole("button", { name: "Previous year" });
    const next = within(el("shelf-root")).getByRole("button", { name: "Next year" });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    previous.focus();
    await user.keyboard("{Enter}");
    expect(heatmap()?.getAttribute("aria-label")).toBe(
      "Calendar of reading time in 2025: read on 2 days, 1 hours in total."
    );
    expect(totals()[0]).toEqual(["Time read", "1 h", "in 2025"]);
    // No Reading Stats before 2025: Previous year stops there.
    expect((previous as HTMLButtonElement).disabled).toBe(true);
    next.focus();
    await user.keyboard("{Enter}");
    expect(heatmap()?.getAttribute("aria-label")).toContain("in 2026");

    const header = within(el("shelf-root")).getByRole("columnheader", { name: /Time spent/ });
    expect(header.getAttribute("aria-sort")).toBe("descending");
    (within(header).getByRole("button") as HTMLButtonElement).focus();
    await user.keyboard("{Enter}");
    expect(header.getAttribute("aria-sort")).toBe("ascending");

    // Speed sorts by words per minute, fastest first, then slowest first.
    const titles = () =>
      within(el("shelf-root"))
        .getAllByRole("row")
        .slice(1)
        .map((row) => (row.textContent?.includes("Dune") ? "Dune" : "Emma"));
    const speed = within(el("shelf-root")).getByRole("columnheader", { name: /Speed/ });
    (within(speed).getByRole("button") as HTMLButtonElement).focus();
    await user.keyboard("{Enter}");
    expect(speed.getAttribute("aria-sort")).toBe("descending");
    expect(titles()).toEqual(["Dune", "Emma"]);
    await user.keyboard("{Enter}");
    expect(titles()).toEqual(["Emma", "Dune"]);

    // The Shelf tab goes back to the grid.
    within(el("shelf-root")).getByRole("button", { name: "Shelf" }).focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
  });

  it("draws the empty heatmap at 0 shade before the first Reading Session", async () => {
    await openStats({ days: {}, documents: {}, sessions: [] });
    expect(el("shelf-root").textContent).toContain("Stats start with your first Reading Session");
    const shades = Array.from(el("shelf-root").querySelectorAll("[data-day]")).map(
      (node) => node.className
    );
    expect(shades.length).toBe(333);
    expect(shades.every((name) => name.includes("stats-cell--0"))).toBe(true);
    expect(totals()).toEqual([]);
  });

  it("says so when the Worker could not read Reading Stats", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.port.deliver({ kind: "reading-stats", stats: null });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    await userEvent.setup().click(shelfButton("Stats"));
    await vi.waitFor(() =>
      expect(within(el("shelf-root")).getByRole("alert").textContent).toBe(
        "Reading Stats could not be read."
      )
    );
  });

  it("opens a Document's stats from its Shelf menu and closes on Escape", async () => {
    frame = loadFrame("flowing.epub");
    frame.open({ shelf: READY_SHELF, shelfLabels: SHELF_LABELS });
    frame.port.deliver({ kind: "reading-stats", stats: STATS });
    await vi.waitFor(() => expect(shelfCells()).toHaveLength(3));
    const user = userEvent.setup();
    await tabToGrid(user);
    await user.keyboard("{ContextMenu}");
    await vi.waitFor(() => expect(menuRows()).toContain("Document stats"));
    await user.click(menuRow("Document stats"));
    const dialog = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: "Document stats" })
    );
    const stats = Array.from(dialog.querySelectorAll(".doc-stats__stat")).map((row) => [
      row.querySelector("dt")?.textContent,
      row.querySelector("dd")?.textContent,
    ]);
    expect(stats).toEqual([
      ["Time spent", "2 h"],
      ["Sessions", "3"],
      ["Speed", "417 wpm"],
      ["Average session", "40 min"],
      ["Started", "Nov 20, 2026"],
      ["Finished", "Nov 21, 2026"],
    ]);
    expect(within(dialog).getByRole("progressbar", { name: "Progress" })).toBeTruthy();
    // Half the Document in two hours; 0.58 of it is left at 42%.
    expect(dialog.textContent).toContain("2 h 20 min");
    expect(dialog.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Minutes read per day, Nov 16 to Nov 29: 75 minutes in total."
    );
    await user.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(within(document.body).queryByRole("dialog", { name: "Document stats" })).toBeNull()
    );
  });

  it("opens the open Document's stats from the reading menu and the Command", async () => {
    frame = loadFrame("flowing.epub");
    frame.open();
    frame.port.deliver({
      kind: "reading-stats",
      stats: {
        ...STATS,
        documents: { "doc-1": { ms: 30 * MIN, sessions: 2, read: 0.1 } },
      },
    });
    await vi.waitFor(() => expect(frame?.shadowText()).not.toBe(""));
    const user = userEvent.setup();
    await user.keyboard("m");
    await user.click(el("reading-more"));
    await user.click(
      within(document.body).getByRole("menuitem", { name: "Document stats" }) as HTMLElement
    );
    const dialog = await vi.waitFor(() =>
      within(document.body).getByRole("dialog", { name: "Document stats" })
    );
    expect(dialog.textContent).toContain("Fixture");
    expect(dialog.textContent).toContain("30 min");
    // Read before Reader counted words: no words per minute yet.
    const speed = Array.from(dialog.querySelectorAll(".doc-stats__stat")).find(
      (row) => row.querySelector("dt")?.textContent === "Speed"
    );
    expect(speed?.querySelector("dd")?.textContent).toBe("Not yet");
    await user.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(within(document.body).queryByRole("dialog", { name: "Document stats" })).toBeNull()
    );
    frame.port.deliver({ kind: "command", id: "documentStats" });
    await vi.waitFor(() =>
      expect(within(document.body).getByRole("dialog", { name: "Document stats" })).toBeTruthy()
    );
  });
});
