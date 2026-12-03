/**
 * The Reader Frame's shared Document shapes (#941): what the Worker hands the
 * Frame to draw, and where the author was in it. Every Frame module that draws
 * or reports a Document takes these instead of declaring its own copy.
 *
 * These mirror `../frame-protocol.ts`, the Plugin Worker's copy. The Frame may
 * not import it (see `entry.ts`), so the shapes stay duplicated; a change lands
 * on both sides at once.
 */

/** The page fit a fresh Document opens with, or a numeric zoom scale. */
export type FrameZoom = number | "width" | "page";

/** Where the author was in a fixed-page Document. */
export interface PagePosition {
  kind: "page";
  page: number;
  zoom: FrameZoom;
}

/** Where the author was in a reflowable Document, by its canonical fragment identifier. */
export interface CfiPosition {
  kind: "cfi";
  cfi: string;
}

/** Where the author was in a format with no fragment identifier, by spine index. */
export interface SectionPosition {
  kind: "section";
  index: number;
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
 * E-ink Mode is applied, exactly as the host serves them.
 */
export interface Appearance {
  colorScheme: "light" | "dark";
  eink: boolean;
}

/** The Document fields the Frame draws. */
export interface FrameEntry {
  id: string;
  title: string;
  author: string;
  format: string;
}

/** How the Shelf lays its Documents out (#945). */
export type ShelfLayout = "grid" | "list" | "compact";

/** The grid's cover width: 88, 128, or 176 px. */
export type ShelfCoverSize = "small" | "medium" | "large";

/** The orders the Shelf sorts by. */
export type ShelfSort = "recent" | "title" | "author" | "progress" | "added";

/**
 * Where the author is in a Document: never opened, started, or at its last
 * page (progress at 99% or more).
 */
export type ShelfStatus = "new" | "reading" | "finished";

/**
 * The Shelf's view, sort, filters, and search, as Reader remembers them on
 * this device (#945). An empty filter list means no filter.
 */
export interface ShelfViewSettings {
  layout: ShelfLayout;
  coverSize: ShelfCoverSize;
  sort: ShelfSort;
  /** True when the sort runs from the largest value (newest, most read, Z) down. */
  descending: boolean;
  formats: string[];
  statuses: ShelfStatus[];
  search: string;
  /** The Collection the Shelf is narrowed to, by id, or null for every Document (#946). */
  collection: string | null;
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

/** One Shelf row the Frame draws; the File Grant and Fingerprint stay in the Worker. */
export interface FrameShelfEntry {
  id: string;
  title: string;
  author: string;
  format: string;
  state: "ok" | "missing" | "needs-permission" | "unreadable";
  coverDataUrl?: string;
  /** True from Import until the Frame looked for the file's own cover (#948). */
  coverPending?: boolean;
  progressText: string;
  progressPercent: number | null;
  statusText: string | null;
  /** The localized file size, such as "2.4 MB", or null when unknown. */
  sizeText: string | null;
  /** The localized time left to finish, such as "5 h left", or null when unknown. */
  timeLeftText: string | null;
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

/** The Reader settings the Worker hands the Frame. */
export interface ReaderSettings {
  fontSize: number;
  lineWidth: string;
  pdfFit: "width" | "page";
  pdfLayout: "single" | "continuous";
  /** Whether the status bar sits under the page; absent means shown. */
  statusBar?: boolean;
  /** The Tap Zone Layout (#951); absent means Sides. */
  tapZones?: "sides" | "updown" | "right" | "left" | "off";
  /** The Reading Theme (#953); absent means Light. */
  readingTheme?: "light" | "sepia" | "dark" | "black";
  /* The text settings (#954); each absent field means its default. */
  lineHeight?: number;
  margins?: number;
  alignment?: TextAlignment;
  hyphenation?: boolean;
  paragraphSpacing?: ParagraphSpacing;
  publisherStyles?: boolean;
  /** The font the page reads in (#955). */
  font?: string;
  /** The author's Custom Style (#956). */
  customStyle?: string;
}

/** How a paragraph is aligned (#954). */
export type TextAlignment = "publisher" | "left" | "justify";

/** The space between paragraphs (#954). */
export type ParagraphSpacing = "publisher" | "none" | "spaced";

/** The text settings a Document can override (#954). */
export interface TextSettings {
  fontSize: number;
  lineHeight: number;
  margins: number;
  alignment: TextAlignment;
  hyphenation: boolean;
  paragraphSpacing: ParagraphSpacing;
  publisherStyles: boolean;
  /** Publisher, a bundled font, a system font, or `user:<id>` (#955). */
  font: string;
  /** The author's own CSS, drawn after Publisher Styles and the text settings (#956). */
  customStyle: string;
}

/** An imported font as the Frame lists it (#955). */
export interface FrameFont {
  id: string;
  name: string;
  fileName: string;
  size: number;
}

/** The pdf.js resources the Worker hands the Frame when a PDF opens. */
export interface FramePdf {
  displaySource: string;
  css: string;
}

/** The modules the Frame evaluates for a reflowable or fixed-layout Document. */
export interface FrameFoliate {
  source: string;
  purify: string;
}

/** One entry in the archive a reflowable Document is packed in. */
export interface FrameZipEntry {
  name: string;
  size: number;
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
  statusChapterLeft: string;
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

/** The localized Shelf strings the Frame shows. */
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

/** One load the sanitizer removed from Custom Style (#956), by its place in the source. */
export interface CustomStyleRemoval {
  /** 1-based line the removed text starts on. */
  line: number;
  start: number;
  end: number;
  text: string;
}

/**
 * The section on screen for Code view (#957): its markup and styles as the
 * file has them and as Reader draws them after the sanitizer.
 */
export interface CodeViewSource {
  /** The section's path in the archive, or "" when the format has none. */
  markupPath: string;
  /** The first style sheet's path, or the section's when it has none. */
  stylesPath: string;
  markupFile: string;
  markupShown: string;
  stylesFile: string;
  stylesShown: string;
}

/** Custom Style after the sanitizer (#956). */
export interface CustomStyleResult {
  css: string;
  rules: number;
  removed: CustomStyleRemoval[];
}
