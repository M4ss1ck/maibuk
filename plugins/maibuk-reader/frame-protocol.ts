/**
 * Reader's Frame wire protocol (#653): the messages the Plugin Worker and the
 * reading Frame exchange over the Frame's MessagePort. The host never parses
 * them (`docs/plugins/frame-ui.md`), so this file is the one place both sides
 * agree on. `frame/entry.ts` declares these shapes again and cannot import this
 * module: the build bundles it to `assets/ui/reader.js` as a classic script in
 * an opaque origin, so a relative import would fail closed.
 *
 * Every message starts with `kind`. The Worker opens the Document, answers byte
 * reads, forwards Commands, and saves the Reading Position the Frame reports.
 * The Frame owns pdf.js, the page canvas, the text layer, Contents, search, and
 * the password form. Imports only `@/plugin-sdk` and this Plugin's files.
 */

import type {
  DocumentFormat,
  ReaderSettings,
  TextSettings,
  ShelfProgress,
  ShelfStatus,
  ShelfViewSettings,
} from "./shelf";

/** The page fit a fresh Document opens with, or a numeric zoom scale. */
export type FrameZoom = number | "width" | "page";

/** Where the author was in a fixed-page Document: a PDF, a CBZ, or a fixed-layout EPUB. */
export interface PagePosition {
  kind: "page";
  /** Zero-based page index. */
  page: number;
  /** The zoom the author left the page at. */
  zoom: FrameZoom;
}

/** Where the author was in a reflowable EPUB, by its canonical fragment identifier. */
export interface CfiPosition {
  kind: "cfi";
  /** An `epubcfi(…)` string from foliate's `epubcfi.js`. */
  cfi: string;
}

/** Where the author was in a format with no fragment identifier, by spine index. */
export interface SectionPosition {
  kind: "section";
  /** Zero-based spine (or section) index. */
  index: number;
  /** How far into the section the author was, from 0 to 1. */
  fraction: number;
}

/** Where the author was in a Document. */
export type ReadingPosition = PagePosition | CfiPosition | SectionPosition;

/**
 * A spot the author marked on purpose (#958), stored with its format's own
 * locator. `where` and `text` are what the Bookmarks list shows for it.
 */
export interface Bookmark {
  id: string;
  position: ReadingPosition;
  /** When the author made it, in milliseconds since the epoch. */
  createdAt: number;
  /** The chapter and page, such as "Chapter I · p. 3". */
  where: string;
  /** The page's first words, or "" when the page has no text. */
  text: string;
}

/** The five Highlight colors (#959); the stored color never changes. */
export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";

/**
 * A stretch of a reflowable Document's text the author marked (#959). It is
 * anchored by character offsets into its section's text, which no font size,
 * text setting, or Reading Theme changes, so it redraws at the same words.
 */
export interface Highlight {
  id: string;
  /** The section index the text is in. */
  section: number;
  /** The first character's offset in the section's text. */
  start: number;
  /** The offset just past the last character. */
  end: number;
  color: HighlightColor;
  /** The author's note, or "" for none. */
  note: string;
  /** The highlighted text, as the note editor quotes it. */
  text: string;
  /** The chapter and page it was made on, such as "Chapter I · p. 3". */
  where: string;
  /** When the author made it, in milliseconds since the epoch. */
  createdAt: number;
}

/**
 * The appearance Maibuk draws with: the resolved color scheme and whether
 * E-ink Mode is applied, exactly what `appearance.get` serves.
 */
export interface Appearance {
  colorScheme: "light" | "dark";
  eink: boolean;
}

/** The Document fields the Frame draws; the File Grant never leaves the Worker. */
export interface FrameEntry {
  id: string;
  title: string;
  author: string;
  format: string;
}

export type {
  ShelfCoverSize,
  ShelfLayout,
  ShelfSort,
  ShelfStatus,
  ShelfViewSettings,
} from "./shelf";

/**
 * One Shelf row the Frame draws (#944). The File Grant and Fingerprint stay in
 * the Worker, so the Frame never sees where the author's file lives.
 */
export interface FrameShelfEntry {
  id: string;
  title: string;
  author: string;
  format: string;
  /** Whether the file can be read right now. */
  state: "ok" | "missing" | "needs-permission" | "unreadable";
  /** Generated-cover artwork, when the Document has one. */
  coverDataUrl?: string;
  /** True from Import until the Frame looked for the file's own cover (#948). */
  coverPending?: boolean;
  /** The localized progress line, already formatted. */
  progressText: string;
  /** The whole percentage the drawn progress bar shows, or null when unknown. */
  progressPercent: number | null;
  /** The localized state line, or null when the Document is readable. */
  statusText: string | null;
  /** The localized file size, such as "2.4 MB", or null when unknown. */
  sizeText: string | null;
  /** The localized time left to finish, such as "5 h left", or null when unknown. */
  timeLeftText: string | null;
  /** One of the generated cover's eight tones, stable for the Document id. */
  tone: number;
  /** New, reading, or finished, decided by the Worker from the stored progress. */
  status: ShelfStatus;
  /** Milliseconds since the Unix epoch: the last read, or the Import when never read. */
  lastReadAt: number;
  /** Milliseconds since the Unix epoch when the Document was imported. */
  addedAt: number;
  /** How far through the Document the author is, 0 to 1; 0 when new. */
  progress: number;
  /** The ids of the Collections the Document is filed in (#946); absent means none. */
  collections?: string[];
}

/** The localized UI strings the Frame shows, built by the Worker from i18n. */
export interface FrameLabels {
  /** The Stats tab's and Document stats' strings (#964), keyed without `viewer.stats.`. */
  stats?: Record<string, string>;
  back: string;
  contents: string;
  contentsEmpty: string;
  find: string;
  searchPlaceholder: string;
  searchNext: string;
  searchPrevious: string;
  searchClose: string;
  searchNoMatches: string;
  searchMatches: string;
  pageOf: string;
  pageLabeled: string;
  zoomIn: string;
  zoomOut: string;
  fitWidth: string;
  fitPage: string;
  zoomLevel: string;
  loading: string;
  empty: string;
  previousPage: string;
  nextPage: string;
  passwordTitle: string;
  passwordLabel: string;
  passwordSubmit: string;
  passwordWrong: string;
  errorCorrupt: string;
  errorEncrypted: string;
  errorUnsupported: string;
  errorGeneric: string;
  errorDrm: string;
  errorDamaged: string;
  errorTooLarge: string;
  errorTimeout: string;
  sectionPage: string;
  increaseFontSize: string;
  decreaseFontSize: string;
  continuousScroll: string;
  fullScreen: string;
  exitFullScreen: string;
  readingToolbar: string;
  readingControls: string;
  readingStatus: string;
  moreOptions: string;
  scrubber: string;
  previousChapter: string;
  nextChapter: string;
  statusBar: string;
  statusPage: string;
  statusPercent: string;
  /** The time left in the chapter (#963). */
  statusChapterLeft: string;
  /** The time left in the book, with no chapter ahead (#963). */
  statusBookLeft: string;
  scrubberPage: string;
  withChapter: string;
  titleDetail: string;
  tapZoneLayout: string;
  tapZoneHint: string;
  tapZonePreview: string;
  tapZoneSides: string;
  tapZoneUpDown: string;
  tapZoneRight: string;
  tapZoneLeft: string;
  tapZoneOff: string;
  tapZoneBack: string;
  tapZoneForward: string;
  tapZoneMenu: string;
  tapZoneSwipes: string;
  tapZoneOffNote: string;
  tapZoneVolumeKeys: string;
  done: string;
  readingTheme: string;
  readingThemeLight: string;
  readingThemeSepia: string;
  readingThemeDark: string;
  readingThemeBlack: string;
  readingThemeName: string;
  readingThemeScope: string;
  textSettings: string;
  textScope: string;
  textScopeAll: string;
  textScopeDocument: string;
  textScopeAllNote: string;
  textScopeDocumentNote: string;
  textScopeReset: string;
  textFont: string;
  textPublisher: string;
  fontRow: string;
  fontBack: string;
  fontBundled: string;
  fontSystem: string;
  fontYours: string;
  fontPublisher: string;
  fontPublisherNote: string;
  fontPublisherNamed: string;
  fontLiterataNote: string;
  fontAtkinsonNote: string;
  fontDyslexicNote: string;
  fontMonoNote: string;
  fontSystemSerif: string;
  fontSystemSerifNote: string;
  fontSystemSans: string;
  fontSystemSansNote: string;
  fontFile: string;
  fontRemove: string;
  fontImport: string;
  fontImportNote: string;
  fontImporting: string;
  fontImportError: string;
  fontFallback: string;
  textSize: string;
  textSizeSmaller: string;
  textSizeLarger: string;
  textPixels: string;
  textLineHeight: string;
  textMargins: string;
  textAlignment: string;
  textAlignLeft: string;
  textAlignJustify: string;
  textHyphenation: string;
  textParagraphSpacing: string;
  textSpacingNone: string;
  textSpacingSpaced: string;
  publisherStyles: string;
  publisherStylesNote: string;
  customStyle: string;
  customStyleRow: string;
  customStyleNone: string;
  customStyleRule: string;
  customStyleRules: string;
  customStyleClose: string;
  customStyleSnippets: string;
  customStyleSnippetIndents: string;
  customStyleSnippetLeft: string;
  customStyleSnippetDropCaps: string;
  customStyleSnippetFonts: string;
  customStyleSnippetLineHeight: string;
  customStyleFileAll: string;
  customStyleFileDocument: string;
  customStyleLine: string;
  customStyleLines: string;
  customStyleRemoved: string;
  customStyleRemovedMany: string;
  customStyleOnLine: string;
  customStyleOnLines: string;
  customStyleNetwork: string;
  customStyleOrder: string;
  customStyleRevert: string;
  codeView: string;
  codeViewClose: string;
  codeViewReadOnly: string;
  codeViewVersion: string;
  codeViewFile: string;
  codeViewShown: string;
  codeViewCopy: string;
  codeViewSource: string;
  codeViewMarkup: string;
  codeViewStyles: string;
  codeViewFileCaption: string;
  codeViewShownCaption: string;
  codeViewFileLabel: string;
  codeViewShownLabel: string;
  bookmarkAdd: string;
  bookmarkRemove: string;
  bookmarkTitle: string;
  sidePanel: string;
  sidePanelToggle: string;
  bookmarks: string;
  bookmarksCountOne: string;
  bookmarksCountOther: string;
  bookmarksEmpty: string;
  bookmarksError: string;
  bookmarksHint: string;
  bookmarkRemoveNamed: string;
  bookmarkHere: string;
  bookmarkToday: string;
  bookmarkYesterday: string;
  highlights: string;
  highlightsFilter: string;
  highlightsAll: string;
  highlightsCountOne: string;
  highlightsCountOther: string;
  highlightsEmpty: string;
  highlightsError: string;
  highlightsNoMatch: string;
  highlightsSendToNote: string;
  highlightsExport: string;
  bookmarkPage: string;
  bookmarkPercent: string;
  selectionMenu: string;
  highlightGroup: string;
  highlightWith: string;
  colorYellow: string;
  colorGreen: string;
  colorBlue: string;
  colorPink: string;
  colorPurple: string;
  selectionNote: string;
  selectionLookUp: string;
  selectionCopy: string;
  lookUpTitle: string;
  lookUpClose: string;
  lookUpFromDocument: string;
  lookUpFromApp: string;
  lookUpLoading: string;
  lookUpNotFound: string;
  lookUpAttribution: string;
  lookUpWiktionary: string;
  lookUpCopy: string;
  selectionFind: string;
  highlightTitle: string;
  highlightColor: string;
  highlightNote: string;
  highlightDelete: string;
  highlightCancel: string;
  highlightSave: string;
}

/** The localized Shelf strings the Frame shows, built by the Worker from i18n. */
export interface FrameShelfLabels {
  shelf: string;
  import: string;
  importFiles: string;
  emptyTitle: string;
  emptyDescription: string;
  loading: string;
  error: string;
  /** "{{count}} Document", for exactly one. */
  documentsCountOne: string;
  documentsCountOther: string;
  open: string;
  remove: string;
  locate: string;
  missing: string;
  moreFor: string;
  removeConfirm: string;
  cancel: string;
  newLabel: string;
  finishedLabel: string;
  documentActions: string;
  dismiss: string;
  allDocuments: string;
  /** Placeholders: {{shown}}, {{total}}. */
  shownOf: string;
  searchLabel: string;
  searchPlaceholder: string;
  closeSearch: string;
  clearSearch: string;
  /** Placeholders: {{count}}, {{layout}}, {{search}}. */
  searchMatchesOne: string;
  /** Placeholders: {{count}}, {{layout}}, {{search}}. */
  searchMatchesOther: string;
  gridView: string;
  listView: string;
  compactView: string;
  viewOptions: string;
  viewOptionsTitle: string;
  reset: string;
  done: string;
  layout: string;
  layoutLabel: string;
  layoutGrid: string;
  layoutList: string;
  layoutCompact: string;
  coverSize: string;
  coverSmall: string;
  coverMedium: string;
  coverLarge: string;
  coverSmallShort: string;
  coverMediumShort: string;
  coverLargeShort: string;
  sortBy: string;
  sortRecent: string;
  sortTitle: string;
  sortAuthor: string;
  sortProgress: string;
  sortAdded: string;
  reverseOrder: string;
  sortSummary: string;
  reverseOrderValue: string;
  sortByValue: string;
  newestFirst: string;
  oldestFirst: string;
  aToZ: string;
  zToA: string;
  mostReadFirst: string;
  leastReadFirst: string;
  recentFirst: string;
  filters: string;
  status: string;
  format: string;
  all: string;
  statusNew: string;
  statusReading: string;
  statusFinished: string;
  /** Placeholders: {{status}}. */
  statusChip: string;
  /** Placeholders: {{format}}. */
  formatChip: string;
  /** Placeholders: {{filter}}. */
  removeFilter: string;
  clearFilters: string;
  noMatch: string;
  /** Placeholders: {{shown}}, {{total}}. */
  remembered: string;
  collections: string;
  newCollection: string;
  newCollectionName: string;
  add: string;
  railHint: string;
  collection: string;
  anyCollection: string;
  /** Placeholders: {{name}}. */
  collectionChip: string;
  /** Placeholders: {{name}}. */
  moreForCollection: string;
  collectionName: string;
  create: string;
  renameCollection: string;
  renameAction: string;
  rename: string;
  deleteAction: string;
  /** Placeholders: {{name}}. */
  deleteCollectionTitle: string;
  deleteCollectionBody: string;
  delete: string;
  duplicateCollection: string;
  noCollections: string;
  /* Import (#948) */
  importDescription: string;
  importFilesOption: string;
  importFilesHint: string;
  importFolderOption: string;
  importFolderHint: string;
  importFolder: string;
  importClose: string;
  importProgressLabel: string;
  importCancel: string;
  importViewReport: string;
  importDismiss: string;
  importKeepReading: string;
  reportTitle: string;
  reportAdded: string;
  reportAlreadyOnShelf: string;
  reportRelinked: string;
  reportRelinkedShort: string;
  reportUnreadable: string;
  reportUnreadableHint: string;
  reportDetails: string;
  reportNone: string;
  /* Import collisions (#949) */
  reportCollisionsTile: string;
  reportCollisions: string;
  reportCollisionsHint: string;
  applyToAll: string;
  applyToAllLabel: string;
  keepBoth: string;
  replace: string;
  skip: string;
  onTheShelf: string;
  newFile: string;
  closeDecideLater: string;
  applyChoices: string;
  importCollectFolder: string;
  importCollectFolderHint: string;
}

/** One file the Import could not open, its reason already localized. */
export interface FrameImportUnreadable {
  name: string;
  reason: string;
}

/** One collision as the report draws it (#949); every string already localized. */
export interface FrameImportCollision {
  id: string;
  title: string;
  author: string;
  /** The new file's name, as the host gave it. */
  fileName: string;
  /** The Shelf Document, such as "EPUB · 1.8 MB · read 34%". */
  existingText: string;
  /** The new file, such as "EPUB · 2.4 MB". */
  newText: string;
  /** What Replace drops, shown when Replace is chosen. */
  replaceWarning: string;
  /** The row's radio group label, such as "Choice for Middlemarch". */
  choiceLabel: string;
}

/** The finished Import's report as the Frame draws it (#948); strings already localized. */
export interface FrameImportReport {
  /** Where the files came from, how many, and when it finished. */
  subtitle: string;
  added: string[];
  alreadyOnShelf: string[];
  relinked: string[];
  unreadable: FrameImportUnreadable[];
  /** The line about duplicates added once, or "" when there were none. */
  duplicatesText: string;
  /** Collisions waiting for the author's choice (#949). */
  collisions: FrameImportCollision[];
  /** The "Show 5 more collisions" template; {{count}} is filled in by the Frame. */
  showMoreOne: string;
  showMoreOther: string;
  /** The footer's "7 of 9" template with {{chosen}} and {{total}}, and the words after it. */
  chosenCount: string;
  chosen: string;
  /** The line naming the folder's Collection, or "" when the Import filed none. */
  collectionText: string;
}

/** The background Import as the Shelf's ProgressCard draws it (#948). */
export interface FrameImportState {
  status: "running" | "done";
  source: "files" | "folder";
  /** The card's title, such as `Importing "Library"`. */
  title: string;
  processed: number;
  found: number;
  /** Such as "128 of 312 files". */
  progressText: string;
  /** Such as "96 added · 22 already on Shelf · 3 relinked · 1 unreadable". */
  countsText: string;
  report: FrameImportReport;
}

/** What the Shelf draws: its loading, ready, or error state and its rows. */
export interface FrameShelfState {
  status: "loading" | "ready" | "error";
  entries: FrameShelfEntry[];
  /** The author's Collections in the order they were made (#946); absent means none. */
  collections?: FrameCollection[];
  /** Whether a folder Import files its Documents in a Collection named after it (#949). */
  importCollect?: boolean;
}

/** One Collection the Shelf draws: its id and the author's name for it. */
export interface FrameCollection {
  id: string;
  name: string;
}

/** One entry in the archive a reflowable Document is packed in. */
export interface FrameZipEntry {
  /** The entry's path inside the archive, with `/` separators. */
  name: string;
  /** The entry's uncompressed size in bytes. */
  size: number;
}

/** The pdf.js resources the Worker hands the Frame when a PDF opens. */
export interface FramePdf {
  /** pdf.js's display module source, imported from a `blob:` URL. */
  displaySource: string;
  /** pdf.js's viewer CSS, which carries the text-layer rules. */
  css: string;
}

/**
 * The modules the Frame evaluates for a reflowable or fixed-layout Document:
 * foliate's parsers and DOMPurify, each imported from a `blob:` URL.
 */
export interface FrameFoliate {
  /** foliate-js's parser modules, bundled into one self-contained ESM module. */
  source: string;
  /** DOMPurify's browser ESM build. */
  purify: string;
}

/** The reading Commands the Frame handles while it is mounted. */
export type FrameCommandId =
  | "chooseFont"
  | "codeView"
  | "toggleBookmark"
  | "showBookmarks"
  | "showHighlights"
  | "sendHighlightsToNote"
  | "exportHighlights"
  | "highlightSelection"
  | "noteSelection"
  | "lookUpSelection"
  | "customStyle"
  | "importFont"
  | "searchShelf"
  | "showShelfOptions"
  | "clearShelfFilters"
  | "newCollection"
  | "renameCollection"
  | "deleteCollection"
  | "nextPage"
  | "previousPage"
  | "firstPage"
  | "lastPage"
  | "findInDocument"
  | "toggleContents"
  | "zoomIn"
  | "zoomOut"
  | "fitWidth"
  | "fitPage"
  | "increaseFontSize"
  | "decreaseFontSize"
  | "toggleContinuousScroll"
  | "toggleReadingBars"
  | "toggleFullScreen"
  | "previousChapter"
  | "nextChapter"
  | "toggleStatusBar"
  | "chooseTapZoneLayout"
  | "textSettings"
  | "backToShelf"
  | "removeFromShelf"
  | "locateDocument"
  | "viewImportReport"
  | "showStats"
  | "documentStats";

/** The Shelf Commands the Frame sends to the Worker. */
export type FrameShelfCommandId =
  | "openDocument"
  | "removeFromShelf"
  | "locateDocument"
  | "openFile"
  | "importFiles"
  | "importFolder"
  | "cancelImport"
  | "dismissImport";

/* Worker -> Frame */

/** Opens the Frame on the Shelf or on one Document. `pdfPort` is transferred alongside the message. */
export interface FrameOpenMessage {
  kind: "open";
  /** Which view the Frame shows; absent means the Document view. */
  view?: "shelf" | "document";
  entry: FrameEntry | null;
  position: ReadingPosition | null;
  settings: ReaderSettings;
  /** The open Document's Bookmarks (#958); null when storage could not be read. */
  bookmarks?: Bookmark[] | null;
  /** The Document's Highlights (#959); null when the Worker could not read them. */
  highlights?: Highlight[] | null;
  /** The open Document's text settings override (#954); absent or null follows `settings`. */
  textOverride?: TextSettings | null;
  /** The imported fonts the font picker lists (#955). */
  fonts?: FrameFont[];
  /** The file's size in bytes; the Frame never reads the whole file. */
  size: number;
  labels: FrameLabels;
  /** The Shelf state the Frame draws when it opens on the Shelf. */
  shelf?: FrameShelfState;
  /** The Shelf's localized strings, rebuilt in the app language. */
  shelfLabels?: FrameShelfLabels;
  /** The Shelf's remembered view, sort, filters, and search (#945). */
  shelfView?: ShelfViewSettings;
  language: string;
  /** The appearance Maibuk draws with right now. */
  appearance: Appearance;
  /**
   * The open Document's reading speed from Reading Stats (#963), as the
   * fraction of it read per millisecond; null until enough time is counted.
   */
  speed?: number | null;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
  /** The parsers and sanitizer a non-PDF Document needs. */
  foliate?: FrameFoliate;
}

/** Answers one `read`. The `buffer` is transferred. */
export interface FrameBytesMessage {
  kind: "bytes";
  id: number;
  buffer: ArrayBuffer;
}

/** Refuses one `read`; `code` is a Plugin API error code such as `file-missing`. */
export interface FrameReadErrorMessage {
  kind: "read-error";
  id: number;
  code: string;
}

/** Forwards one reading Command to the mounted Frame. */
export interface FrameCommandMessage {
  kind: "command";
  id: FrameCommandId;
}

/** Tells the Frame the app language changed, so it re-labels its own chrome. */
export interface FrameLanguageMessage {
  kind: "language";
  language: string;
  /** The same labels, rebuilt in the new language. */
  labels?: FrameLabels;
  /** The Shelf's labels and row copy, rebuilt in the new language. */
  shelfLabels?: FrameShelfLabels;
}

/** Tells the Frame Maibuk's appearance changed, so it redraws in it. */
export interface FrameAppearanceMessage {
  kind: "appearance";
  appearance: Appearance;
}

/** Tells the Frame whether the volume keys turn pages on this device (#999). */
export interface FrameVolumeKeysMessage {
  kind: "volume-keys";
  delivered: boolean;
}

/** Lists every entry of the archive the Document is packed in. */
export interface FrameZipListMessage {
  kind: "zip-list";
  id: number;
  entries: FrameZipEntry[];
}

/**
 * Answers one `zip-entry` with the entry as the archive stores it. The Frame
 * inflates `deflated` bytes with `DecompressionStream("deflate-raw")` and
 * decodes text itself, so the Plugin Worker never does either.
 */
export interface FrameZipDataMessage {
  kind: "zip-data";
  id: number;
  /** Transferred. */
  buffer: ArrayBuffer;
  /** True when `buffer` is raw deflate, false when the entry is stored as is. */
  deflated: boolean;
}

/** Refuses one archive request; `code` is `corrupt`, `drm`, or `missing`. */
export interface FrameZipErrorMessage {
  kind: "zip-error";
  id: number;
  code: "corrupt" | "drm" | "missing";
}

/** Replaces the Shelf the Frame draws with its loading, ready, or error state. */
export interface FrameShelfMessage {
  kind: "shelf";
  state: FrameShelfState;
}

/** The localized Remove from Shelf copy for one Document, built from real counts. */
export interface FrameRemoveCountsMessage {
  kind: "remove-counts";
  documentId: string;
  /** The dialog's heading, already localized. */
  title: string;
  /** The line naming what is deleted too, already localized. */
  body: string;
  /** The line promising Reading Stats are kept, already localized. */
  stats: string;
}

/** Answers a Shelf Command; `message` is a localized notice, or omitted when it succeeded. */
export interface FrameShelfResultMessage {
  kind: "shelf-result";
  message?: string;
}

/** The background Import changed: a file was sorted, it finished, or it was dismissed (null). */
export interface FrameImportMessage {
  kind: "import";
  state: FrameImportState | null;
}

/**
 * Asks the Shelf Frame for one Document's own cover (#948). The Frame reads it
 * with reads and archive requests that carry this `documentId`, draws the
 * cover with the engine it opens Documents with, and answers with `cover`.
 * One job runs at a time; a later `open` cancels it.
 */
export interface FrameCoverJobMessage {
  kind: "cover-job";
  documentId: string;
  format: DocumentFormat;
  /** The file's size in bytes. */
  size: number;
  /** foliate-js's parsers, for every format but PDF. */
  foliate?: string;
  /** pdf.js's display module and its core's port, for a PDF. */
  pdf?: FramePdf;
  pdfPort?: MessagePort;
}

/** An imported font as the Frame lists it (#955); its File Grant stays in the Worker. */
export interface FrameFont {
  id: string;
  name: string;
  fileName: string;
  size: number;
}

/** The imported fonts after an import or a removal (#955). */
export interface FrameFontsMessage {
  kind: "fonts";
  fonts: FrameFont[];
  /** The font just imported, which the picker selects. */
  imported?: string;
  /** Set when the picked file was not a font Reader can read. */
  error?: "unreadable";
}

/** Answers one `lookup` (#962): the sanitized definition, null when none was found. */
export interface FrameLookUpResultMessage {
  kind: "lookup-result";
  id: number;
  definition: string | null;
}

/** Answers one `font-read` with the font file's bytes. */
export interface FrameFontDataMessage {
  kind: "font-data";
  id: number;
  buffer: ArrayBuffer;
}

/** Refuses one `font-read`: the font, its file, or its File Grant is gone. */
export interface FrameFontErrorMessage {
  kind: "font-error";
  id: number;
}

export type WorkerToFrameMessage =
  | FrameLookUpResultMessage
  | FrameFontsMessage
  | FrameFontDataMessage
  | FrameFontErrorMessage
  | FrameOpenMessage
  | FrameBytesMessage
  | FrameReadErrorMessage
  | FrameCommandMessage
  | FrameLanguageMessage
  | FrameAppearanceMessage
  | FrameVolumeKeysMessage
  | FrameZipListMessage
  | FrameZipDataMessage
  | FrameZipErrorMessage
  | FrameShelfMessage
  | FrameRemoveCountsMessage
  | FrameShelfResultMessage
  | FrameImportMessage
  | FrameCoverJobMessage
  | FrameReadingSpeedMessage
  | FrameReadingStatsMessage;

/** A Document's reading speed after Reading Stats changed (#963). */
export interface FrameReadingSpeedMessage {
  kind: "reading-speed";
  documentId: string;
  /** The fraction of the Document read per millisecond, or null. */
  speed: number | null;
}

/** Reading Stats as the Frame draws them (#964): the record the Worker stores. */
export interface FrameReadingStats {
  /** Counted time per local day, keyed `YYYY-MM-DD`. */
  days: Record<string, number>;
  documents: Record<
    string,
    {
      ms: number;
      sessions: number;
      read: number;
      finishedAt?: number;
      /** Words on the pages read forward, and the time spent on them: words per minute. */
      words?: number;
      wordMs?: number;
    }
  >;
  sessions: { documentId: string; start: number; end: number; ms: number }[];
}

/** Reading Stats after they load or change (#964); null when storage refuses the read. */
export interface FrameReadingStatsMessage {
  kind: "reading-stats";
  stats: FrameReadingStats | null;
}

/* Frame -> Worker */

/**
 * Whether Reader is the part of Maibuk in use (#963): its Frame holds focus
 * and shows. A Reading Session counts only while it is.
 */
export interface FrameActivityMessage {
  kind: "activity";
  active: boolean;
}

/** The author gave input in the Frame (#963), sent at most every few seconds. */
export interface FrameReadingInputMessage {
  kind: "reading-input";
}

/** The Frame finished loading and is ready for `open`. */
export interface FrameReadyMessage {
  kind: "ready";
}

/** Asks for `length` bytes at `offset`; the Worker answers `bytes` or `read-error`. */
export interface FrameReadMessage {
  kind: "read";
  id: number;
  offset: number;
  length: number;
  /** The cover job's Document this read is for; the open Document when absent (#948). */
  documentId?: string;
}

/** Reports where the author is; the Frame debounces it before sending. */
export interface FramePositionMessage {
  kind: "position";
  position: ReadingPosition;
  progress: ShelfProgress;
  /**
   * Words on the page the previous report named (#964), when the Frame counted
   * them: the words the author read before this turn. Reading Stats turn them
   * into words per minute.
   */
  words?: number;
}

/** The Document's own title, author, page count, and optional cover. */
export interface FrameMetaMessage {
  kind: "meta";
  title?: string;
  author?: string;
  pageCount?: number;
  coverDataUrl?: string;
}

/**
 * Answers a `cover-job`: the Document's own cover as a small JPEG data URL, or
 * none when it has none or could not be read (#948).
 */
export interface FrameCoverMessage {
  kind: "cover";
  documentId: string;
  coverDataUrl?: string;
}

/** Leaves the reading surface for the Shelf. */
export interface FrameBackMessage {
  kind: "back";
}

/**
 * The Frame is going away without a Back (the page was hidden: the author left
 * Reader by the sidebar). The Worker releases what the Document holds, since
 * nothing else tells it the Frame is gone.
 */
export interface FrameClosedMessage {
  kind: "closed";
}

/**
 * The Frame could not open the Document. `timeout` is transient (the source
 * stopped answering); the Worker keeps the Document openable so the author can
 * retry, while the other codes mark it unreadable. `reason` is the localized
 * message the Frame already showed.
 */
export interface FrameLoadErrorMessage {
  kind: "load-error";
  code: "corrupt" | "encrypted" | "unsupported" | "timeout";
  reason: string;
}

/** Asks the Worker to list the archive's entries. */
export interface FrameZipListRequest {
  kind: "zip-list";
  id: number;
  /** The cover job's Document; the open Document when absent (#948). */
  documentId?: string;
}

/** Asks for one archive entry, answered with `zip-data` or `zip-error`. */
export interface FrameZipEntryRequest {
  kind: "zip-entry";
  id: number;
  name: string;
  /** The cover job's Document; the open Document when absent (#948). */
  documentId?: string;
}

/** Reports a settings change the Frame made, such as a font size step. */
export interface FrameSettingsMessage {
  kind: "settings";
  settings: ReaderSettings;
}

/** Stores one Document's Highlights (#959). */
export interface FrameHighlightsMessage {
  kind: "highlights";
  documentId: string;
  highlights: Highlight[];
}

/**
 * Sends the open Document's Highlights out of Reader (#961): to a new Note
 * through `library:write`, or to a Markdown file through `files:save`. The
 * Frame writes both forms, since only it knows the chapter titles.
 */
export interface FrameHighlightsExportMessage {
  kind: "highlights-export";
  documentId: string;
  target: "note" | "markdown";
  title: string;
  markdown: string;
  html: string;
}

/** Stores one Document's Bookmarks, newest first (#958). */
export interface FrameBookmarksMessage {
  kind: "bookmarks";
  documentId: string;
  bookmarks: Bookmark[];
}

/** Sets or (with null) clears one Document's text settings override (#954). */
export interface FrameTextOverrideMessage {
  kind: "text-override";
  documentId: string;
  override: TextSettings | null;
}

/** Runs one Shelf Command; `documentId` names the row it acts on. */
export interface FrameShelfCommandMessage {
  kind: "shelf-command";
  id: FrameShelfCommandId;
  documentId?: string;
}

/** Selects one row in the Shelf grid. */
export interface FrameShelfSelectMessage {
  kind: "shelf-select";
  documentId: string;
}

/** Confirms removal of one Document from the Shelf. */
export interface FrameShelfRemoveMessage {
  kind: "shelf-remove";
  documentId: string;
}

/** The author changed the Shelf's view, sort, filters, or search; the Worker stores it (#945). */
export interface FrameShelfViewMessage {
  kind: "shelf-view";
  settings: ShelfViewSettings;
}

/**
 * Creates, renames, or deletes a Collection, or files a Document in one or
 * takes it out (#946). The Worker stores the change and sends the Shelf again.
 */
export type FrameShelfCollectionMessage =
  | { kind: "shelf-collection"; action: "create"; name: string; documentId?: string }
  | { kind: "shelf-collection"; action: "rename"; collectionId: string; name: string }
  | { kind: "shelf-collection"; action: "delete"; collectionId: string }
  | {
      kind: "shelf-collection";
      action: "file";
      collectionId: string;
      documentId: string;
      member: boolean;
    };

/**
 * Applies a choice for every collision of the finished Import, or remembers
 * the folder Collection option (#949).
 */
export type FrameShelfImportMessage =
  | {
      kind: "shelf-import";
      action: "resolve";
      choices: Record<string, "keep" | "replace" | "skip">;
    }
  | { kind: "shelf-import"; action: "collect"; collect: boolean };

/** Asks the Worker to pick a font file and keep its File Grant (#955). */
export interface FrameFontImportMessage {
  kind: "font-import";
}

/** Forgets one imported font and releases its File Grant (#955). */
export interface FrameFontRemoveMessage {
  kind: "font-remove";
  fontId: string;
}

/** Asks for one imported font's bytes (#955). */
export interface FrameFontReadMessage {
  kind: "font-read";
  id: number;
  fontId: string;
}

/** Looks a word up through the host's Word Lookup (#962); answered by `lookup-result`. */
export interface FrameLookUpMessage {
  kind: "lookup";
  id: number;
  word: string;
  language: string;
}

/** Opens a word's Wiktionary page in the system browser (#962). */
export interface FrameLookUpPageMessage {
  kind: "lookup-page";
  word: string;
  language: string;
}

/** Puts text the author copied from Code view on the clipboard (#957). */
export interface FrameCopyTextMessage {
  kind: "copy-text";
  text: string;
}

export type FrameToWorkerMessage =
  | FrameLookUpMessage
  | FrameLookUpPageMessage
  | FrameCopyTextMessage
  | FrameHighlightsExportMessage
  | FrameFontImportMessage
  | FrameFontRemoveMessage
  | FrameFontReadMessage
  | FrameReadyMessage
  | FrameReadMessage
  | FramePositionMessage
  | FrameActivityMessage
  | FrameReadingInputMessage
  | FrameMetaMessage
  | FrameCoverMessage
  | FrameBackMessage
  | FrameClosedMessage
  | FrameLoadErrorMessage
  | FrameZipListRequest
  | FrameZipEntryRequest
  | FrameSettingsMessage
  | FrameTextOverrideMessage
  | FrameBookmarksMessage
  | FrameHighlightsMessage
  | FrameShelfCommandMessage
  | FrameShelfSelectMessage
  | FrameShelfRemoveMessage
  | FrameShelfViewMessage
  | FrameShelfCollectionMessage
  | FrameShelfImportMessage;

/**
 * The Worker's handoff of one MessagePort to the nested pdf.js core Worker.
 * The bootstrap module in `loaders.ts` receives it and calls
 * `WorkerMessageHandler.initializeFromPort(port)`.
 */
export interface PdfCorePortMessage {
  kind: "maibuk:pdf-port";
  port: MessagePort;
}

/** The largest initial read the Frame asks for when it opens a PDF. */
export const PDF_INITIAL_CHUNK_BYTES = 1 << 20;
