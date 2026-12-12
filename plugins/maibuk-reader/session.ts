import type { PluginClient } from "@/plugin-sdk";
import type { PluginApiErrorCode } from "@/plugin-sdk";
import { type ArchiveSlot, createCoverJobs, type DocumentSource } from "./cover-jobs";
import { createFontStore } from "./fonts";
import { readGrantRange, type ShelfService } from "./library";
import { hasCollisions, pickAndImport, type Importer, type ImportState } from "./import";
import {
  foliateSource,
  purifySource,
  startPdfCore,
  pdfDisplaySource,
  pdfViewerCss,
  type PdfCore,
} from "./loaders";
import {
  type Appearance,
  type FrameCommandId,
  type FrameEntry,
  type FrameLabels,
  type FrameLoadErrorMessage,
  type FrameMetaMessage,
  type FrameFont,
  type FrameOpenMessage,
  type FramePdf,
  type FramePositionMessage,
  type FrameReadMessage,
  type FrameSettingsMessage,
  type FrameTextOverrideMessage,
  type FrameBookmarksMessage,
  type FrameHighlightsExportMessage,
  type FrameHighlightsMessage,
  type Bookmark,
  type Highlight,
  type HighlightColor,
  type FrameShelfCollectionMessage,
  type FrameShelfImportMessage,
  type FrameShelfCommandMessage,
  type FrameShelfRemoveMessage,
  type FrameShelfState,
  type FrameToWorkerMessage,
  type FrameZipEntryRequest,
  type FrameZipListRequest,
  type ReadingPosition,
} from "./frame-protocol";
import {
  frameImportState,
  frameShelfLabels,
  frameShelfState,
  shelfRemovalCopy,
} from "./frame-shelf";
import { ZipError, openZip, type ZipArchive } from "./zip";
import {
  DEFAULT_READER_SETTINGS,
  clampSettings,
  IMPORT_COLLECT_KEY,
  positionKey,
  bookmarksKey,
  highlightsKey,
  SUPPORTED_EXTENSIONS,
  withProgress,
  type Collection,
  type ReaderSettings,
  type ImportedFont,
  type ShelfEntry,
  sizeFromFingerprint,
  updateEntry,
  type ShelfProgress,
  type ShelfViewSettings,
} from "./shelf";
import { catalogFor, format, type ReaderKey, translate } from "./i18n";
import {
  READING_STATS_KEY,
  createReadingClock,
  documentSpeed,
  type ReadingStats,
  readReadingStats,
} from "./reading-stats";

export type SessionClient = Pick<
  PluginClient,
  "files" | "storage" | "appearance" | "clipboard" | "library" | "notifications" | "lookup"
>;

const DEFAULT_APPEARANCE: Appearance = { colorScheme: "light", eink: false };

export const IMPORT_THROTTLE_MS = 400;
export const SAVE_NOTICE_THROTTLE_MS = 30_000;

export interface ReaderSessionDeps {
  client: SessionClient;
  library: ShelfService;
  entry: ShelfEntry | null;
  language: string;
  port: MessagePort;
  returnLabel: () => string | null;
  navigateToShelf(): Promise<void> | void;
  view?: "shelf" | "document";
  shelfInFrame?: boolean;
  openEntry?(entry: ShelfEntry): Promise<void> | void;
  onViewChange?(view: "shelf" | "document"): void;
  onDispose?(): void;
  importer?: Importer;
  importThrottleMs?: number;
  coverJobTimeoutMs?: number;
}

export interface ReaderSession {
  readonly port: MessagePort;
  start(): void;
  setEntry(entry: ShelfEntry | null): void;
  showShelf(): Promise<void>;
  setLanguage(language: string): void;
  setAppearance(appearance: Appearance): void;
  setVolumeKeys(delivered: boolean): void;
  command(id: FrameCommandId): void;
  dispose(): void;
  readonly view: "shelf" | "document";
  readonly disposed: boolean;
}

function errorCode(error: unknown): PluginApiErrorCode {
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code as PluginApiErrorCode;
  }
  return "internal-error";
}

function frameEntry(entry: ShelfEntry): FrameEntry {
  return {
    id: entry.id,
    title: entry.title,
    author: entry.author,
    format: entry.format,
  };
}

export function readBookmarks(value: unknown, settings: ReaderSettings): Bookmark[] {
  if (!Array.isArray(value)) return [];
  const bookmarks: Bookmark[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const position = readPosition(record.position, settings);
    if (typeof record.id !== "string" || record.id === "" || position === null) continue;
    bookmarks.push({
      id: record.id,
      position,
      createdAt:
        typeof record.createdAt === "number" && Number.isFinite(record.createdAt)
          ? record.createdAt
          : 0,
      where: typeof record.where === "string" ? record.where.slice(0, 200) : "",
      text: typeof record.text === "string" ? record.text.slice(0, 400) : "",
    });
  }
  return bookmarks.sort((a, b) => b.createdAt - a.createdAt);
}

const HIGHLIGHT_COLORS: readonly HighlightColor[] = ["yellow", "green", "blue", "pink", "purple"];

function offset(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

export function readHighlights(value: unknown): Highlight[] {
  if (!Array.isArray(value)) return [];
  const highlights: Highlight[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const section = offset(record.section);
    const start = offset(record.start);
    const end = offset(record.end);
    if (typeof record.id !== "string" || record.id === "") continue;
    if (section === null || start === null || end === null || end <= start) continue;
    highlights.push({
      id: record.id,
      section,
      start,
      end,
      color: HIGHLIGHT_COLORS.includes(record.color as HighlightColor)
        ? (record.color as HighlightColor)
        : "yellow",
      note: typeof record.note === "string" ? record.note.slice(0, 10000) : "",
      text: typeof record.text === "string" ? record.text.slice(0, 2000) : "",
      where: typeof record.where === "string" ? record.where.slice(0, 200) : "",
      createdAt:
        typeof record.createdAt === "number" && Number.isFinite(record.createdAt)
          ? record.createdAt
          : 0,
    });
  }
  return highlights.sort((a, b) => a.section - b.section || a.start - b.start);
}

export function readPosition(value: unknown, settings: ReaderSettings): ReadingPosition | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.kind === "cfi" && typeof record.cfi === "string" && record.cfi !== "") {
    return { kind: "cfi", cfi: record.cfi };
  }
  if (record.kind === "section" && typeof record.index === "number") {
    const fraction =
      typeof record.fraction === "number" && Number.isFinite(record.fraction)
        ? Math.min(1, Math.max(0, record.fraction))
        : 0;
    return { kind: "section", index: Math.max(0, Math.floor(record.index)), fraction };
  }
  const zoom =
    typeof record.zoom === "number"
      ? record.zoom
      : record.zoom === "width" || record.zoom === "page"
        ? record.zoom
        : settings.pdfFit;
  if (record.kind === "page" && typeof record.page === "number") {
    return { kind: "page", page: Math.max(0, Math.floor(record.page)), zoom };
  }
  if (typeof record.page === "number") {
    return { kind: "page", page: Math.max(0, Math.floor(record.page) - 1), zoom };
  }
  return null;
}

function statsLabels(language: string): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalogFor(language))) {
    if (key.startsWith("viewer.stats.")) labels[key.slice("viewer.stats.".length)] = value;
  }
  return labels;
}

export function frameLabels(language: string, returnLabel: string | null = null): FrameLabels {
  return {
    stats: statsLabels(language),
    back:
      returnLabel === null
        ? translate(language, "viewer.back")
        : translate(language, "viewer.backTo").replace("{label}", returnLabel),
    contents: translate(language, "viewer.contents"),
    contentsEmpty: translate(language, "viewer.contentsEmpty"),
    find: translate(language, "viewer.find"),
    searchPlaceholder: translate(language, "viewer.searchPlaceholder"),
    searchNext: translate(language, "viewer.searchNext"),
    searchPrevious: translate(language, "viewer.searchPrevious"),
    searchClose: translate(language, "viewer.searchClose"),
    searchNoMatches: translate(language, "viewer.searchNoMatches"),
    searchMatches: translate(language, "viewer.searchMatches"),
    pageOf: translate(language, "viewer.pageOf"),
    pageLabeled: translate(language, "viewer.pageLabeled"),
    zoomIn: translate(language, "viewer.zoomIn"),
    zoomOut: translate(language, "viewer.zoomOut"),
    fitWidth: translate(language, "viewer.fitWidth"),
    fitPage: translate(language, "viewer.fitPage"),
    zoomLevel: translate(language, "viewer.zoomLevel"),
    loading: translate(language, "viewer.loading"),
    empty: translate(language, "viewer.empty"),
    previousPage: translate(language, "viewer.previousPage"),
    nextPage: translate(language, "viewer.nextPage"),
    passwordTitle: translate(language, "viewer.passwordTitle"),
    passwordLabel: translate(language, "viewer.passwordLabel"),
    passwordSubmit: translate(language, "viewer.passwordSubmit"),
    passwordWrong: translate(language, "viewer.passwordWrong"),
    errorCorrupt: translate(language, "viewer.errorCorrupt"),
    errorEncrypted: translate(language, "viewer.errorEncrypted"),
    errorUnsupported: translate(language, "viewer.errorUnsupported"),
    errorGeneric: translate(language, "viewer.errorGeneric"),
    errorDrm: translate(language, "viewer.errorDrm"),
    errorDamaged: translate(language, "viewer.errorDamaged"),
    errorTooLarge: translate(language, "viewer.errorTooLarge"),
    errorTimeout: translate(language, "viewer.errorTimeout"),
    sectionPage: translate(language, "viewer.sectionPage"),
    increaseFontSize: translate(language, "viewer.increaseFontSize"),
    decreaseFontSize: translate(language, "viewer.decreaseFontSize"),
    continuousScroll: translate(language, "viewer.continuousScroll"),
    fullScreen: translate(language, "viewer.fullScreen"),
    exitFullScreen: translate(language, "viewer.exitFullScreen"),
    readingToolbar: translate(language, "viewer.readingToolbar"),
    readingControls: translate(language, "viewer.readingControls"),
    readingStatus: translate(language, "viewer.readingStatus"),
    moreOptions: translate(language, "viewer.moreOptions"),
    scrubber: translate(language, "viewer.scrubber"),
    previousChapter: translate(language, "viewer.previousChapter"),
    nextChapter: translate(language, "viewer.nextChapter"),
    statusBar: translate(language, "viewer.statusBar"),
    statusPage: translate(language, "viewer.statusPage"),
    statusPercent: translate(language, "viewer.statusPercent"),
    statusChapterLeft: translate(language, "viewer.statusChapterLeft"),
    statusBookLeft: translate(language, "viewer.statusBookLeft"),
    scrubberPage: translate(language, "viewer.scrubberPage"),
    withChapter: translate(language, "viewer.withChapter"),
    titleDetail: translate(language, "viewer.titleDetail"),
    tapZoneLayout: translate(language, "viewer.tapZoneLayout"),
    tapZoneHint: translate(language, "viewer.tapZoneHint"),
    tapZonePreview: translate(language, "viewer.tapZonePreview"),
    tapZoneSides: translate(language, "viewer.tapZoneSides"),
    tapZoneUpDown: translate(language, "viewer.tapZoneUpDown"),
    tapZoneRight: translate(language, "viewer.tapZoneRight"),
    tapZoneLeft: translate(language, "viewer.tapZoneLeft"),
    tapZoneOff: translate(language, "viewer.tapZoneOff"),
    tapZoneBack: translate(language, "viewer.tapZoneBack"),
    tapZoneForward: translate(language, "viewer.tapZoneForward"),
    tapZoneMenu: translate(language, "viewer.tapZoneMenu"),
    tapZoneSwipes: translate(language, "viewer.tapZoneSwipes"),
    tapZoneOffNote: translate(language, "viewer.tapZoneOffNote"),
    tapZoneVolumeKeys: translate(language, "viewer.tapZoneVolumeKeys"),
    done: translate(language, "viewer.done"),
    readingTheme: translate(language, "viewer.readingTheme"),
    readingThemeLight: translate(language, "viewer.readingThemeLight"),
    readingThemeSepia: translate(language, "viewer.readingThemeSepia"),
    readingThemeDark: translate(language, "viewer.readingThemeDark"),
    readingThemeBlack: translate(language, "viewer.readingThemeBlack"),
    readingThemeName: translate(language, "viewer.readingThemeName"),
    readingThemeScope: translate(language, "viewer.readingThemeScope"),
    textSettings: translate(language, "viewer.textSettings"),
    textScope: translate(language, "viewer.textScope"),
    textScopeAll: translate(language, "viewer.textScopeAll"),
    textScopeDocument: translate(language, "viewer.textScopeDocument"),
    textScopeAllNote: translate(language, "viewer.textScopeAllNote"),
    textScopeDocumentNote: translate(language, "viewer.textScopeDocumentNote"),
    textScopeReset: translate(language, "viewer.textScopeReset"),
    textFont: translate(language, "viewer.textFont"),
    textPublisher: translate(language, "viewer.textPublisher"),
    fontRow: translate(language, "viewer.fontRow"),
    fontBack: translate(language, "viewer.fontBack"),
    fontBundled: translate(language, "viewer.fontBundled"),
    fontSystem: translate(language, "viewer.fontSystem"),
    fontYours: translate(language, "viewer.fontYours"),
    fontPublisher: translate(language, "viewer.fontPublisher"),
    fontPublisherNote: translate(language, "viewer.fontPublisherNote"),
    fontPublisherNamed: translate(language, "viewer.fontPublisherNamed"),
    fontLiterataNote: translate(language, "viewer.fontLiterataNote"),
    fontAtkinsonNote: translate(language, "viewer.fontAtkinsonNote"),
    fontDyslexicNote: translate(language, "viewer.fontDyslexicNote"),
    fontMonoNote: translate(language, "viewer.fontMonoNote"),
    fontSystemSerif: translate(language, "viewer.fontSystemSerif"),
    fontSystemSerifNote: translate(language, "viewer.fontSystemSerifNote"),
    fontSystemSans: translate(language, "viewer.fontSystemSans"),
    fontSystemSansNote: translate(language, "viewer.fontSystemSansNote"),
    fontFile: translate(language, "viewer.fontFile"),
    fontRemove: translate(language, "viewer.fontRemove"),
    fontImport: translate(language, "viewer.fontImport"),
    fontImportNote: translate(language, "viewer.fontImportNote"),
    fontImporting: translate(language, "viewer.fontImporting"),
    fontImportError: translate(language, "viewer.fontImportError"),
    fontFallback: translate(language, "viewer.fontFallback"),
    textSize: translate(language, "viewer.textSize"),
    textSizeSmaller: translate(language, "viewer.textSizeSmaller"),
    textSizeLarger: translate(language, "viewer.textSizeLarger"),
    textPixels: translate(language, "viewer.textPixels"),
    textLineHeight: translate(language, "viewer.textLineHeight"),
    textMargins: translate(language, "viewer.textMargins"),
    textAlignment: translate(language, "viewer.textAlignment"),
    textAlignLeft: translate(language, "viewer.textAlignLeft"),
    textAlignJustify: translate(language, "viewer.textAlignJustify"),
    textHyphenation: translate(language, "viewer.textHyphenation"),
    textParagraphSpacing: translate(language, "viewer.textParagraphSpacing"),
    textSpacingNone: translate(language, "viewer.textSpacingNone"),
    textSpacingSpaced: translate(language, "viewer.textSpacingSpaced"),
    publisherStyles: translate(language, "viewer.publisherStyles"),
    publisherStylesNote: translate(language, "viewer.publisherStylesNote"),
    customStyle: translate(language, "viewer.customStyle"),
    customStyleRow: translate(language, "viewer.customStyleRow"),
    customStyleNone: translate(language, "viewer.customStyleNone"),
    customStyleRule: translate(language, "viewer.customStyleRule"),
    customStyleRules: translate(language, "viewer.customStyleRules"),
    customStyleClose: translate(language, "viewer.customStyleClose"),
    customStyleSnippets: translate(language, "viewer.customStyleSnippets"),
    customStyleSnippetIndents: translate(language, "viewer.customStyleSnippetIndents"),
    customStyleSnippetLeft: translate(language, "viewer.customStyleSnippetLeft"),
    customStyleSnippetDropCaps: translate(language, "viewer.customStyleSnippetDropCaps"),
    customStyleSnippetFonts: translate(language, "viewer.customStyleSnippetFonts"),
    customStyleSnippetLineHeight: translate(language, "viewer.customStyleSnippetLineHeight"),
    customStyleFileAll: translate(language, "viewer.customStyleFileAll"),
    customStyleFileDocument: translate(language, "viewer.customStyleFileDocument"),
    customStyleLine: translate(language, "viewer.customStyleLine"),
    customStyleLines: translate(language, "viewer.customStyleLines"),
    customStyleRemoved: translate(language, "viewer.customStyleRemoved"),
    customStyleRemovedMany: translate(language, "viewer.customStyleRemovedMany"),
    customStyleOnLine: translate(language, "viewer.customStyleOnLine"),
    customStyleOnLines: translate(language, "viewer.customStyleOnLines"),
    customStyleNetwork: translate(language, "viewer.customStyleNetwork"),
    customStyleOrder: translate(language, "viewer.customStyleOrder"),
    customStyleRevert: translate(language, "viewer.customStyleRevert"),
    codeView: translate(language, "viewer.codeView"),
    codeViewClose: translate(language, "viewer.codeViewClose"),
    codeViewReadOnly: translate(language, "viewer.codeViewReadOnly"),
    codeViewVersion: translate(language, "viewer.codeViewVersion"),
    codeViewFile: translate(language, "viewer.codeViewFile"),
    codeViewShown: translate(language, "viewer.codeViewShown"),
    codeViewCopy: translate(language, "viewer.codeViewCopy"),
    codeViewSource: translate(language, "viewer.codeViewSource"),
    codeViewMarkup: translate(language, "viewer.codeViewMarkup"),
    codeViewStyles: translate(language, "viewer.codeViewStyles"),
    codeViewFileCaption: translate(language, "viewer.codeViewFileCaption"),
    codeViewShownCaption: translate(language, "viewer.codeViewShownCaption"),
    codeViewFileLabel: translate(language, "viewer.codeViewFileLabel"),
    codeViewShownLabel: translate(language, "viewer.codeViewShownLabel"),
    codeViewUnavailable: translate(language, "viewer.codeViewUnavailable"),
    bookmarkAdd: translate(language, "viewer.bookmarkAdd"),
    bookmarkRemove: translate(language, "viewer.bookmarkRemove"),
    bookmarkTitle: translate(language, "viewer.bookmarkTitle"),
    sidePanel: translate(language, "viewer.sidePanel"),
    sidePanelToggle: translate(language, "viewer.sidePanelToggle"),
    bookmarks: translate(language, "viewer.bookmarks"),
    bookmarksCountOne: translate(language, "viewer.bookmarksCountOne"),
    bookmarksCountOther: translate(language, "viewer.bookmarksCountOther"),
    bookmarksEmpty: translate(language, "viewer.bookmarksEmpty"),
    bookmarksError: translate(language, "viewer.bookmarksError"),
    bookmarksHint: translate(language, "viewer.bookmarksHint"),
    bookmarkRemoveNamed: translate(language, "viewer.bookmarkRemoveNamed"),
    bookmarkHere: translate(language, "viewer.bookmarkHere"),
    bookmarkToday: translate(language, "viewer.bookmarkToday"),
    bookmarkYesterday: translate(language, "viewer.bookmarkYesterday"),
    highlights: translate(language, "viewer.highlights"),
    highlightsFilter: translate(language, "viewer.highlightsFilter"),
    highlightsAll: translate(language, "viewer.highlightsAll"),
    highlightsCountOne: translate(language, "viewer.highlightsCountOne"),
    highlightsCountOther: translate(language, "viewer.highlightsCountOther"),
    highlightsEmpty: translate(language, "viewer.highlightsEmpty"),
    highlightsError: translate(language, "viewer.highlightsError"),
    highlightsNoMatch: translate(language, "viewer.highlightsNoMatch"),
    highlightsSendToNote: translate(language, "viewer.highlightsSendToNote"),
    highlightsExport: translate(language, "viewer.highlightsExport"),
    bookmarkPage: translate(language, "viewer.bookmarkPage"),
    bookmarkPercent: translate(language, "viewer.bookmarkPercent"),
    selectionMenu: translate(language, "viewer.selectionMenu"),
    highlightGroup: translate(language, "viewer.highlightGroup"),
    highlightWith: translate(language, "viewer.highlightWith"),
    colorYellow: translate(language, "viewer.colorYellow"),
    colorGreen: translate(language, "viewer.colorGreen"),
    colorBlue: translate(language, "viewer.colorBlue"),
    colorPink: translate(language, "viewer.colorPink"),
    colorPurple: translate(language, "viewer.colorPurple"),
    selectionNote: translate(language, "viewer.selectionNote"),
    selectionLookUp: translate(language, "viewer.selectionLookUp"),
    selectionCopy: translate(language, "viewer.selectionCopy"),
    lookUpTitle: translate(language, "viewer.lookUpTitle"),
    lookUpClose: translate(language, "viewer.lookUpClose"),
    lookUpFromDocument: translate(language, "viewer.lookUpFromDocument"),
    lookUpFromApp: translate(language, "viewer.lookUpFromApp"),
    lookUpLoading: translate(language, "viewer.lookUpLoading"),
    lookUpNotFound: translate(language, "viewer.lookUpNotFound"),
    lookUpAttribution: translate(language, "viewer.lookUpAttribution"),
    lookUpWiktionary: translate(language, "viewer.lookUpWiktionary"),
    lookUpCopy: translate(language, "viewer.lookUpCopy"),
    selectionFind: translate(language, "viewer.selectionFind"),
    highlightTitle: translate(language, "viewer.highlightTitle"),
    highlightColor: translate(language, "viewer.highlightColor"),
    highlightNote: translate(language, "viewer.highlightNote"),
    highlightDelete: translate(language, "viewer.highlightDelete"),
    highlightCancel: translate(language, "viewer.highlightCancel"),
    highlightSave: translate(language, "viewer.highlightSave"),
  };
}

function saveFailureReporter(report: () => void): () => void {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    const now = Date.now();
    if (now - last < SAVE_NOTICE_THROTTLE_MS) return;
    last = now;
    report();
  };
}

function coalescedShelfViewWriter(
  save: (settings: ShelfViewSettings) => Promise<void>,
  onFailure: () => void
): (settings: ShelfViewSettings) => void {
  let pending: ShelfViewSettings | null = null;
  let writing = false;
  async function drain(): Promise<void> {
    writing = true;
    while (pending !== null) {
      const next = pending;
      pending = null;
      try {
        await save(next);
      } catch {
        onFailure();
      }
    }
    writing = false;
  }
  return (settings) => {
    pending = settings;
    if (!writing) void drain();
  };
}

function frameFont(font: ImportedFont): FrameFont {
  return { id: font.id, name: font.name, fileName: font.fileName, size: font.size };
}

export function createReaderSession(deps: ReaderSessionDeps): ReaderSession {
  const { client, library, port } = deps;
  const fonts = createFontStore(client);
  let view: "shelf" | "document" = deps.view ?? "document";
  let entry = view === "shelf" ? null : deps.entry;
  let selectedDocumentId: string | null = null;
  let language = deps.language;
  let disposed = false;
  let opened = false;
  let openGeneration = 0;
  let metaApplied = false;
  let core: PdfCore | null = null;
  let pdfPort: MessagePort | null = null;
  let documentArchive: ArchiveSlot = { archive: null, opening: null };
  let pendingPosition: Promise<void> = Promise.resolve();
  let pendingBookmarks: Promise<void> = Promise.resolve();
  let pendingHighlights: Promise<void> = Promise.resolve();
  const reportSaveFailure = saveFailureReporter(() => announce("error", "storage.saveFailed"));
  const writeShelfView = coalescedShelfViewWriter(
    (settings) => library.saveShelfView(settings),
    reportSaveFailure
  );
  const importer = deps.importer ?? null;
  const importThrottleMs = deps.importThrottleMs ?? IMPORT_THROTTLE_MS;
  let importTimer: ReturnType<typeof setTimeout> | null = null;
  let drawnImportStatus: ImportState["status"] | null = null;
  let unsubscribeImport: (() => void) | null = null;
  const readingClock = createReadingClock({
    load: () => client.storage.get({ key: READING_STATS_KEY }),
    save: async (stats) => {
      await client.storage.set({ key: READING_STATS_KEY, value: stats });
      post({ kind: "reading-stats", stats });
    },
    onSpeed: (documentId, speed) => post({ kind: "reading-speed", documentId, speed }),
  });

  function post(message: unknown, transfer?: Transferable[]): void {
    if (disposed) return;
    if (transfer === undefined) port.postMessage(message);
    else port.postMessage(message, transfer);
  }

  const coverJobs = createCoverJobs({
    library,
    post,
    canStart: () => !disposed && opened && view === "shelf",
    timeoutMs: deps.coverJobTimeoutMs,
    async onFinished(shelf) {
      if (disposed || view !== "shelf") return;
      try {
        await publishShelf(shelf ?? (await library.loadShelf()));
      } catch {}
    },
  });

  async function loadSettings(): Promise<ReaderSettings> {
    try {
      return clampSettings(await library.loadSettings());
    } catch {
      return DEFAULT_READER_SETTINGS;
    }
  }

  async function storedPosition(settings: ReaderSettings): Promise<ReadingPosition | null> {
    if (entry === null) return null;
    try {
      return readPosition(await client.storage.get({ key: positionKey(entry.id) }), settings);
    } catch {
      return null;
    }
  }

  async function storedBookmarks(settings: ReaderSettings): Promise<Bookmark[] | null> {
    if (entry === null) return [];
    try {
      return readBookmarks(await client.storage.get({ key: bookmarksKey(entry.id) }), settings);
    } catch {
      return null;
    }
  }

  async function storedHighlights(): Promise<Highlight[] | null> {
    if (entry === null) return [];
    try {
      return readHighlights(await client.storage.get({ key: highlightsKey(entry.id) }));
    } catch {
      return null;
    }
  }

  async function storedStats(): Promise<ReadingStats | undefined> {
    try {
      return readReadingStats(await client.storage.get({ key: READING_STATS_KEY }));
    } catch {
      return undefined;
    }
  }

  async function storedSpeed(documentId: string): Promise<number | null> {
    const stats = await storedStats();
    return stats === undefined ? null : documentSpeed(stats, documentId);
  }

  async function storedReadingMs(documentId: string): Promise<number> {
    try {
      const stats = readReadingStats(await client.storage.get({ key: READING_STATS_KEY }));
      return stats.documents[documentId]?.ms ?? 0;
    } catch {
      return 0;
    }
  }

  async function publishStats(): Promise<void> {
    let stats: ReadingStats | null;
    try {
      stats = readReadingStats(await client.storage.get({ key: READING_STATS_KEY }));
    } catch {
      stats = null;
    }
    post({ kind: "reading-stats", stats });
  }

  async function currentAppearance(): Promise<Appearance> {
    try {
      const value = await client.appearance.get({});
      return {
        colorScheme: value.colorScheme === "dark" ? "dark" : "light",
        eink: value.eink === true,
      };
    } catch {
      return DEFAULT_APPEARANCE;
    }
  }

  function startPdfBridge(): { pdf: FramePdf; port: MessagePort } {
    core = startPdfCore();
    const channel = new MessageChannel();
    pdfPort = channel.port2;
    core.worker.postMessage({ kind: "maibuk:pdf-port", port: channel.port1 }, [channel.port1]);
    return {
      pdf: { displaySource: pdfDisplaySource(), css: pdfViewerCss() },
      port: channel.port2,
    };
  }

  function releaseDocument(): void {
    void readingClock.close();
    openGeneration += 1;
    metaApplied = false;
    opened = false;
    documentArchive = { archive: null, opening: null };
    coverJobs.cancel();
    if (core !== null) {
      core.dispose();
      core = null;
    }
    if (pdfPort !== null) {
      try {
        pdfPort.close();
      } catch {}
      pdfPort = null;
    }
  }

  async function collectionsOrNone(): Promise<Collection[]> {
    try {
      return await library.loadCollections();
    } catch {
      return [];
    }
  }

  let importCollect: boolean | null = null;
  async function loadImportCollect(): Promise<boolean> {
    if (importCollect !== null) return importCollect;
    try {
      importCollect = (await client.storage.get({ key: IMPORT_COLLECT_KEY })) !== false;
    } catch {
      importCollect = true;
    }
    return importCollect;
  }

  async function handleShelfImport(message: FrameShelfImportMessage): Promise<void> {
    if (message.action === "collect") {
      importCollect = message.collect === true;
      try {
        await client.storage.set({ key: IMPORT_COLLECT_KEY, value: importCollect });
      } catch {
        reportSaveFailure();
      }
      return;
    }
    if (importer === null) return;
    try {
      const applied = await importer.resolve(message.choices);
      if (!applied) {
        post({ kind: "shelf-result", message: translate(language, "shelf.import.applyFailed") });
        return;
      }
      await publishShelf(await library.loadShelf());
    } catch {
      post({ kind: "shelf-result", message: translate(language, "shelf.import.applyFailed") });
    }
  }

  async function publishShelf(
    shelf: readonly ShelfEntry[],
    collections?: readonly Collection[]
  ): Promise<void> {
    const filed = collections ?? (await collectionsOrNone());
    const collect = await loadImportCollect();
    const stats = await storedStats();
    if (disposed) return;
    post({
      kind: "shelf",
      state: { ...frameShelfState(language, shelf, filed, stats), importCollect: collect },
    });
    coverJobs.start(shelf);
  }

  function drawImport(): void {
    if (importTimer !== null) {
      clearTimeout(importTimer);
      importTimer = null;
    }
    if (disposed || importer === null) return;
    const state = importer.state;
    drawnImportStatus = state?.status ?? null;
    post({ kind: "import", state: state === null ? null : frameImportState(language, state) });
    if (state !== null && view === "shelf") {
      void library
        .loadShelf()
        .then((shelf) => publishShelf(shelf))
        .catch(() => {});
    }
  }

  function onImportChange(state: ImportState | null): void {
    if (disposed || !opened) return;
    if (state?.status === "running" && drawnImportStatus === "running") {
      importTimer ??= setTimeout(drawImport, importThrottleMs);
      return;
    }
    drawImport();
  }

  async function refreshShelf(): Promise<void> {
    try {
      const shelf = await library.refreshStates();
      if (disposed || view !== "shelf") return;
      await publishShelf(shelf);
    } catch {
      if (disposed || view !== "shelf") return;
      const state: FrameShelfState = { status: "error", entries: [] };
      post({ kind: "shelf", state });
    }
  }

  async function sendOpen(): Promise<void> {
    if (disposed || opened) return;
    opened = true;
    const generation = openGeneration;
    const settings = await loadSettings();
    if (disposed || generation !== openGeneration) return;
    const appearance = await currentAppearance();
    if (disposed || generation !== openGeneration) return;
    const position = await storedPosition(settings);
    if (disposed || generation !== openGeneration) return;
    const shelfView = view === "shelf";
    const bookmarks = shelfView ? [] : await storedBookmarks(settings);
    if (disposed || generation !== openGeneration) return;
    const highlights = shelfView ? [] : await storedHighlights();
    if (disposed || generation !== openGeneration) return;
    const textOverride =
      shelfView || entry === null ? null : await library.loadTextOverride(entry.id);
    if (disposed || generation !== openGeneration) return;
    const importedFonts = shelfView ? [] : await fonts.list();
    if (disposed || generation !== openGeneration) return;
    const speed = shelfView || entry === null ? null : await storedSpeed(entry.id);
    if (disposed || generation !== openGeneration) return;
    const currentEntry = shelfView ? null : entry;
    let shelf: FrameShelfState;
    let savedView: ShelfViewSettings | null = null;
    if (shelfView) {
      shelf = { status: "loading", entries: [] };
      savedView = await library.loadShelfView();
    } else {
      try {
        shelf = frameShelfState(language, await library.loadShelf(), [], await storedStats());
      } catch {
        shelf = { status: "error", entries: [] };
      }
    }
    if (disposed || generation !== openGeneration) return;
    const message: FrameOpenMessage = {
      kind: "open",
      view: shelfView ? "shelf" : "document",
      entry: currentEntry === null ? null : frameEntry(currentEntry),
      position: currentEntry === null ? null : position,
      settings,
      textOverride,
      bookmarks: currentEntry === null ? [] : bookmarks,
      highlights: currentEntry === null ? [] : highlights,
      fonts: importedFonts.map(frameFont),
      size: currentEntry === null ? 0 : sizeFromFingerprint(currentEntry.fingerprint),
      labels: frameLabels(language, deps.returnLabel()),
      shelf,
      shelfLabels: frameShelfLabels(language),
      ...(savedView === null ? {} : { shelfView: savedView }),
      language,
      appearance,
      speed,
    };
    if (currentEntry !== null) readingClock.open(currentEntry.id, currentEntry.progress);
    if (shelfView) {
      post(message);
      void publishStats();
      if (importer?.state != null) drawImport();
      void refreshShelf();
      return;
    }
    if (currentEntry !== null && currentEntry.format === "pdf") {
      const bridge = startPdfBridge();
      message.pdf = bridge.pdf;
      message.pdfPort = bridge.port;
      post(message, [bridge.port]);
      void publishStats();
      return;
    }
    if (currentEntry !== null) {
      message.foliate = { source: foliateSource(), purify: purifySource() };
    }
    post(message);
    void publishStats();
    if (importer?.state != null) drawImport();
  }

  function sourceFor(documentId: string | undefined): DocumentSource | null {
    if (typeof documentId === "string") {
      return coverJobs.sourceFor(documentId);
    }
    if (entry === null) return null;
    return {
      grant: entry.grant,
      size: sizeFromFingerprint(entry.fingerprint),
      archive: documentArchive,
    };
  }

  function ensureArchive(source: DocumentSource | null): Promise<ZipArchive> {
    if (source === null) {
      return Promise.reject(new ZipError("corrupt", "No Document is open"));
    }
    const slot = source.archive;
    if (slot.archive !== null) return Promise.resolve(slot.archive);
    if (slot.opening !== null) return slot.opening;
    const opening = openZip(
      (offset, length) => readGrantRange(client, source.grant, offset, length),
      source.size
    )
      .then((opened) => {
        slot.archive = opened;
        return opened;
      })
      .finally(() => {
        slot.opening = null;
      });
    slot.opening = opening;
    return opening;
  }

  function zipCode(error: unknown): "corrupt" | "drm" | "missing" {
    return error instanceof ZipError ? error.code : "corrupt";
  }

  async function answerZipList(message: FrameZipListRequest): Promise<void> {
    try {
      const opened = await ensureArchive(sourceFor(message.documentId));
      post({
        kind: "zip-list",
        id: message.id,
        entries: opened.entries.map(({ name, size }) => ({ name, size })),
      });
    } catch (error) {
      post({ kind: "zip-error", id: message.id, code: zipCode(error) });
    }
  }

  async function answerZipEntry(message: FrameZipEntryRequest): Promise<void> {
    try {
      const opened = await ensureArchive(sourceFor(message.documentId));
      const { bytes, deflated } = await opened.stored(message.name);
      const buffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      post({ kind: "zip-data", id: message.id, buffer, deflated }, [buffer]);
    } catch (error) {
      post({ kind: "zip-error", id: message.id, code: zipCode(error) });
    }
  }

  async function applySettings(message: FrameSettingsMessage): Promise<void> {
    try {
      await library.saveSettings(clampSettings(message.settings));
    } catch {
      reportSaveFailure();
    }
  }

  async function importFont(): Promise<void> {
    try {
      const font = await fonts.importFont();
      if (disposed) return;
      if (font === null) {
        post({ kind: "fonts", fonts: (await fonts.list()).map(frameFont) });
        return;
      }
      post({ kind: "fonts", fonts: (await fonts.list()).map(frameFont), imported: font.id });
    } catch {
      if (!disposed)
        post({ kind: "fonts", fonts: (await fonts.list()).map(frameFont), error: "unreadable" });
    }
  }

  function announce(variant: "success" | "error", key: ReaderKey): void {
    void client.notifications.show({ variant, message: translate(language, key) }).catch(() => {});
  }

  async function exportHighlights(message: FrameHighlightsExportMessage): Promise<void> {
    if (entry === null || message.documentId !== entry.id) return;
    if (typeof message.markdown !== "string" || typeof message.html !== "string") return;
    const title = typeof message.title === "string" ? message.title : entry.title;
    if (message.target === "note") {
      try {
        await client.library.notes.create({
          title: format(translate(language, "highlights.noteTitle"), { title }).slice(0, 500),
          content: { html: message.html },
        });
        announce("success", "highlights.sent");
      } catch (error) {
        announce(
          "error",
          errorCode(error) === "permission-denied" ? "highlights.denied" : "highlights.sendFailed"
        );
      }
      return;
    }
    if (message.target !== "markdown") return;
    try {
      const name = `${title.replace(/[\\/:*?"<>|]/g, " ").trim() || "Highlights"} highlights.md`;
      const { status } = await client.files.save({
        name,
        mimeType: "text/markdown",
        bytes: Uint8Array.from(new TextEncoder().encode(message.markdown)),
      });
      if (status === "saved") announce("success", "highlights.exported");
    } catch {
      announce("error", "highlights.exportFailed");
    }
  }

  async function copyText(text: string): Promise<void> {
    try {
      await client.clipboard.writeText({ text });
    } catch {}
  }

  async function removeFont(fontId: string): Promise<void> {
    try {
      const kept = await fonts.remove(fontId);
      if (!disposed) post({ kind: "fonts", fonts: kept.map(frameFont) });
    } catch {
      reportSaveFailure();
    }
  }

  async function answerLookUp(id: number, word: string, language: string): Promise<void> {
    let definition: string | null = null;
    try {
      ({ definition } = await client.lookup.word({ word, language }));
    } catch {}
    if (!disposed) post({ kind: "lookup-result", id, definition });
  }

  async function answerFontRead(id: number, fontId: string): Promise<void> {
    try {
      const buffer = await fonts.read(fontId);
      post({ kind: "font-data", id, buffer }, [buffer]);
    } catch {
      post({ kind: "font-error", id });
    }
  }

  async function saveBookmarks(message: FrameBookmarksMessage): Promise<void> {
    if (typeof message.documentId !== "string" || message.documentId === "") return;
    const bookmarks = readBookmarks(message.bookmarks, await loadSettings());
    try {
      await client.storage.set({ key: bookmarksKey(message.documentId), value: bookmarks });
    } catch {
      reportSaveFailure();
    }
  }

  async function saveHighlights(message: FrameHighlightsMessage): Promise<void> {
    if (typeof message.documentId !== "string" || message.documentId === "") return;
    try {
      await client.storage.set({
        key: highlightsKey(message.documentId),
        value: readHighlights(message.highlights),
      });
    } catch {
      reportSaveFailure();
    }
  }

  async function applyTextOverride(message: FrameTextOverrideMessage): Promise<void> {
    try {
      await library.saveTextOverride(message.documentId, message.override);
    } catch {
      reportSaveFailure();
    }
  }

  async function answerRead(message: FrameReadMessage): Promise<void> {
    const id = message.id;
    const offset = Math.max(0, Math.floor(message.offset));
    const length = Math.max(0, Math.floor(message.length));
    const source = sourceFor(message.documentId);
    if (source === null || length === 0) {
      const empty = new ArrayBuffer(0);
      post({ kind: "bytes", id, buffer: empty }, [empty]);
      return;
    }
    try {
      const joined = await readGrantRange(client, source.grant, offset, length);
      post({ kind: "bytes", id, buffer: joined.buffer }, [joined.buffer]);
    } catch (error) {
      post({ kind: "read-error", id, code: errorCode(error) });
    }
  }

  async function savePosition(
    message: FramePositionMessage,
    current: ShelfEntry | null
  ): Promise<void> {
    if (current === null) return;
    try {
      await client.storage.set({
        key: positionKey(current.id),
        value: message.position,
      });
    } catch {
      reportSaveFailure();
    }
    const progress: ShelfProgress = message.progress;
    try {
      const next = await library.updateShelf((shelf) =>
        shelf.map((candidate) =>
          candidate.id === current.id ? withProgress(candidate, progress, Date.now()) : candidate
        )
      );
      const updated = next.find((candidate) => candidate.id === current.id);
      if (updated !== undefined && entry?.id === current.id) entry = updated;
    } catch {
      reportSaveFailure();
    }
  }

  async function applyMeta(message: FrameMetaMessage): Promise<void> {
    if (entry === null || metaApplied) return;
    metaApplied = true;
    const current = entry;
    try {
      const next = await library.updateShelf((shelf) =>
        updateEntry(shelf, current.id, (candidate) => {
          const updated: ShelfEntry = { ...candidate };
          delete updated.coverPending;
          if (typeof message.title === "string" && message.title.trim() !== "") {
            updated.title = message.title.trim();
          }
          if (typeof message.author === "string" && message.author.trim() !== "") {
            updated.author = message.author.trim();
          }
          if (typeof message.coverDataUrl === "string" && updated.coverDataUrl === undefined) {
            updated.coverDataUrl = message.coverDataUrl;
          }
          if (typeof message.pageCount === "number" && updated.progress !== null) {
            updated.progress = { ...updated.progress, pageCount: message.pageCount };
          }
          return JSON.stringify(updated) === JSON.stringify(candidate) ? null : updated;
        })
      );
      entry = next.find((candidate) => candidate.id === current.id) ?? current;
    } catch {}
  }

  async function markUnreadable(message: FrameLoadErrorMessage): Promise<void> {
    if (message.code === "timeout") return;
    if (entry === null) return;
    const current = entry;
    try {
      const next = await library.updateShelf((shelf) =>
        shelf.map((candidate) =>
          candidate.id === current.id
            ? { ...candidate, state: "unreadable" as const, reason: message.reason }
            : candidate
        )
      );
      const updated = next.find((candidate) => candidate.id === current.id);
      if (updated !== undefined && entry?.id === current.id) entry = updated;
    } catch {}
  }

  function locateNotice(reason: "cancelled" | "not-found" | "fingerprint-mismatch"): string | null {
    switch (reason) {
      case "fingerprint-mismatch":
        return translate(language, "shelf.locate.mismatch");
      case "not-found":
        return translate(language, "shelf.locate.notFound");
      default:
        return null;
    }
  }

  async function handleShelfCommand(message: FrameShelfCommandMessage): Promise<void> {
    const documentId = message.documentId ?? selectedDocumentId;
    try {
      switch (message.id) {
        case "openDocument": {
          if (documentId === null) return;
          const shelf = await library.loadShelf();
          const target = shelf.find((candidate) => candidate.id === documentId);
          if (target === undefined || (target.state ?? "ok") !== "ok") return;
          await deps.openEntry?.(target);
          return;
        }
        case "removeFromShelf": {
          if (documentId === null) return;
          try {
            const shelf = await library.loadShelf();
            const target = shelf.find((candidate) => candidate.id === documentId);
            if (target === undefined) return;
            const counts = await library.removalCounts(documentId);
            const copy = shelfRemovalCopy(
              language,
              target.title,
              counts,
              await storedReadingMs(documentId)
            );
            post({
              kind: "remove-counts",
              documentId,
              title: copy.title,
              body: copy.body,
              stats: copy.stats,
            });
          } catch {
            post({ kind: "shelf-result", message: translate(language, "shelf.remove.failed") });
          }
          return;
        }
        case "locateDocument": {
          if (documentId === null) return;
          try {
            const result = await library.locateAgain(documentId);
            await publishShelf(await library.loadShelf());
            if (result.ok) return;
            const notice = locateNotice(result.reason);
            if (notice !== null) post({ kind: "shelf-result", message: notice });
          } catch {
            post({ kind: "shelf-result", message: translate(language, "shelf.locate.failed") });
          }
          return;
        }
        case "openFile": {
          const picked = await library.openFileFlow();
          if (picked !== null) await deps.openEntry?.(picked);
          return;
        }
        case "importFiles":
        case "importFolder": {
          if (importer === null) return;
          if (hasCollisions(importer.state)) {
            post({
              kind: "shelf-result",
              message: translate(language, "shelf.import.resolveFirst"),
            });
            return;
          }
          try {
            await pickAndImport(
              client,
              importer,
              message.id === "importFiles" ? "files" : "folder",
              SUPPORTED_EXTENSIONS,
              { collect: await loadImportCollect() }
            );
          } catch {
            post({ kind: "shelf-result", message: translate(language, "shelf.import.failed") });
          }
          return;
        }
        case "cancelImport":
          importer?.cancel();
          return;
        case "dismissImport":
          importer?.dismiss();
          return;
      }
    } catch {
      post({ kind: "shelf-result", message: translate(language, "shelf.openFailed") });
    }
  }

  async function handleShelfRemove(message: FrameShelfRemoveMessage): Promise<void> {
    try {
      const shelf = await library.removeFromShelf(message.documentId);
      if (selectedDocumentId === message.documentId) selectedDocumentId = null;
      await publishShelf(shelf);
    } catch {
      post({ kind: "shelf-result", message: translate(language, "shelf.remove.failed") });
    }
  }

  async function handleShelfCollection(message: FrameShelfCollectionMessage): Promise<void> {
    try {
      let collections: Collection[];
      switch (message.action) {
        case "create":
          collections = await library.createCollection(message.name, message.documentId);
          break;
        case "rename":
          collections = await library.renameCollection(message.collectionId, message.name);
          break;
        case "delete":
          collections = await library.deleteCollection(message.collectionId);
          break;
        case "file":
          collections = await library.setInCollection(
            message.collectionId,
            message.documentId,
            message.member
          );
          break;
        default:
          return;
      }
      if (disposed || view !== "shelf") return;
      await publishShelf(await library.loadShelf(), collections);
    } catch {
      if (disposed) return;
      post({ kind: "shelf-result", message: translate(language, "shelf.collection.failed") });
    }
  }

  async function showShelf(): Promise<void> {
    await pendingPosition;
    if (disposed) return;
    view = "shelf";
    entry = null;
    releaseDocument();
    if (!disposed) await sendOpen();
    if (!disposed) deps.onViewChange?.("shelf");
  }

  async function handleBack(): Promise<void> {
    if (deps.shelfInFrame === true) {
      await showShelf();
      return;
    }
    try {
      await pendingPosition;
      await deps.navigateToShelf();
    } finally {
      dispose();
    }
  }

  function handleMessage(value: unknown): void {
    if (disposed) return;
    if (typeof value !== "object" || value === null) return;
    const message = value as FrameToWorkerMessage;
    switch (message.kind) {
      case "ready":
        if (!opened) void sendOpen();
        return;
      case "read":
        void answerRead(message);
        return;
      case "zip-list":
        void answerZipList(message);
        return;
      case "zip-entry":
        void answerZipEntry(message);
        return;
      case "settings":
        void applySettings(message);
        return;
      case "text-override":
        void applyTextOverride(message);
        return;
      case "font-import":
        void importFont();
        return;
      case "highlights":
        pendingHighlights = pendingHighlights.then(() => saveHighlights(message));
        return;
      case "bookmarks":
        pendingBookmarks = pendingBookmarks.then(() => saveBookmarks(message));
        return;
      case "highlights-export":
        void exportHighlights(message);
        return;
      case "lookup":
        if (typeof message.word === "string" && typeof message.language === "string") {
          void answerLookUp(message.id, message.word, message.language);
        }
        return;
      case "lookup-page":
        if (typeof message.word === "string" && typeof message.language === "string") {
          void client.lookup
            .openPage({ word: message.word, language: message.language })
            .catch(() => {});
        }
        return;
      case "copy-text":
        if (typeof message.text === "string") void copyText(message.text);
        return;
      case "font-remove":
        if (typeof message.fontId === "string") void removeFont(message.fontId);
        return;
      case "font-read":
        if (typeof message.fontId === "string") void answerFontRead(message.id, message.fontId);
        return;
      case "position": {
        const current = entry;
        pendingPosition = pendingPosition.then(() => savePosition(message, current));
        readingClock.turn(message.progress, message.words);
        return;
      }
      case "activity":
        readingClock.setActive(message.active === true);
        return;
      case "reading-input":
        readingClock.input();
        return;
      case "meta":
        void applyMeta(message);
        return;
      case "cover":
        void coverJobs.finish(message.documentId, message.coverDataUrl);
        return;
      case "load-error":
        void markUnreadable(message);
        return;
      case "shelf-select":
        selectedDocumentId = message.documentId;
        return;
      case "shelf-view":
        writeShelfView(message.settings);
        return;
      case "shelf-command":
        void handleShelfCommand(message);
        return;
      case "shelf-remove":
        void handleShelfRemove(message);
        return;
      case "shelf-collection":
        void handleShelfCollection(message);
        return;
      case "shelf-import":
        void handleShelfImport(message);
        return;
      case "back":
        void handleBack();
        return;
      case "closed":
        dispose();
        return;
      default:
        return;
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    void readingClock.close();
    deps.onDispose?.();
    unsubscribeImport?.();
    unsubscribeImport = null;
    if (importTimer !== null) {
      clearTimeout(importTimer);
      importTimer = null;
    }
    documentArchive = { archive: null, opening: null };
    coverJobs.end();
    if (pdfPort !== null) {
      try {
        pdfPort.close();
      } catch {}
      pdfPort = null;
    }
    if (core !== null) {
      core.dispose();
      core = null;
    }
    port.onmessage = null;
    try {
      port.close();
    } catch {}
  }

  const session: ReaderSession = {
    port,
    get disposed() {
      return disposed;
    },
    get view() {
      return view;
    },
    start(): void {
      port.onmessage = (event: MessageEvent) => handleMessage(event.data);
      port.start();
      unsubscribeImport = importer?.subscribe(onImportChange) ?? null;
    },
    setEntry(next: ShelfEntry | null): void {
      entry = next;
      if (next !== null) {
        view = "document";
        deps.onViewChange?.("document");
      }
      releaseDocument();
      if (!disposed) void sendOpen();
    },
    showShelf,
    setLanguage(next: string): void {
      language = next;
      post({
        kind: "language",
        language: next,
        labels: frameLabels(next, deps.returnLabel()),
        shelfLabels: frameShelfLabels(next),
      });
      if (importer?.state != null) drawImport();
    },
    setAppearance(next: Appearance): void {
      post({ kind: "appearance", appearance: next });
    },
    setVolumeKeys(delivered: boolean): void {
      post({ kind: "volume-keys", delivered });
    },
    command(id: FrameCommandId): void {
      post({ kind: "command", id });
    },
    dispose,
  };
  return session;
}
