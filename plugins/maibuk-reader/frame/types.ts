export type FrameZoom = number | "width" | "page";

export interface PagePosition {
  kind: "page";
  page: number;
  zoom: FrameZoom;
}

export interface CfiPosition {
  kind: "cfi";
  cfi: string;
}

export interface SectionPosition {
  kind: "section";
  index: number;
  fraction: number;
}

export type ReadingPosition = PagePosition | CfiPosition | SectionPosition;

export interface Bookmark {
  id: string;
  position: ReadingPosition;
  createdAt: number;
  where: string;
  text: string;
}

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";

export interface Highlight {
  id: string;
  section: number;
  start: number;
  end: number;
  color: HighlightColor;
  note: string;
  text: string;
  where: string;
  createdAt: number;
}

export interface Appearance {
  colorScheme: "light" | "dark";
  eink: boolean;
}

export interface FrameEntry {
  id: string;
  title: string;
  author: string;
  format: string;
}

export type ShelfLayout = "grid" | "list" | "compact";

export type ShelfCoverSize = "small" | "medium" | "large";

export type ShelfSort = "recent" | "title" | "author" | "progress" | "added";

export type ShelfStatus = "new" | "reading" | "finished";

export interface ShelfViewSettings {
  layout: ShelfLayout;
  coverSize: ShelfCoverSize;
  sort: ShelfSort;
  descending: boolean;
  formats: string[];
  statuses: ShelfStatus[];
  search: string;
  collection: string | null;
}

export interface FrameReadingStats {
  days: Record<string, number>;
  documents: Record<
    string,
    {
      ms: number;
      sessions: number;
      read: number;
      finishedAt?: number;
      words?: number;
      wordMs?: number;
    }
  >;
  sessions: { documentId: string; start: number; end: number; ms: number }[];
}

export interface FrameReadingStatsMessage {
  kind: "reading-stats";
  stats: FrameReadingStats | null;
}

export interface FrameShelfEntry {
  id: string;
  title: string;
  author: string;
  format: string;
  state: "ok" | "missing" | "needs-permission" | "unreadable";
  coverDataUrl?: string;
  coverPending?: boolean;
  progressText: string;
  progressPercent: number | null;
  statusText: string | null;
  sizeText: string | null;
  timeLeftText: string | null;
  tone: number;
  status: ShelfStatus;
  lastReadAt: number;
  addedAt: number;
  progress: number;
  collections?: string[];
}

export interface ReaderSettings {
  fontSize: number;
  lineWidth: string;
  pdfFit: "width" | "page";
  pdfLayout: "single" | "continuous";
  statusBar?: boolean;
  tapZones?: "sides" | "updown" | "right" | "left" | "off";
  readingTheme?: "light" | "sepia" | "dark" | "black";
  lineHeight?: number;
  margins?: number;
  alignment?: TextAlignment;
  hyphenation?: boolean;
  paragraphSpacing?: ParagraphSpacing;
  publisherStyles?: boolean;
  font?: string;
  customStyle?: string;
}

export type TextAlignment = "publisher" | "left" | "justify";

export type ParagraphSpacing = "publisher" | "none" | "spaced";

export interface TextSettings {
  fontSize: number;
  lineHeight: number;
  margins: number;
  alignment: TextAlignment;
  hyphenation: boolean;
  paragraphSpacing: ParagraphSpacing;
  publisherStyles: boolean;
  font: string;
  customStyle: string;
}

export interface FrameFont {
  id: string;
  name: string;
  fileName: string;
  size: number;
}

export interface FramePdf {
  displaySource: string;
  css: string;
}

export interface FrameFoliate {
  source: string;
  purify: string;
}

export interface FrameZipEntry {
  name: string;
  size: number;
}

export interface FrameLabels {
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
  codeViewUnavailable: string;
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

export interface FrameShelfLabels {
  shelf: string;
  import: string;
  importFiles: string;
  emptyTitle: string;
  emptyDescription: string;
  loading: string;
  error: string;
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
  shownOf: string;
  searchLabel: string;
  searchPlaceholder: string;
  closeSearch: string;
  clearSearch: string;
  searchMatchesOne: string;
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
  statusChip: string;
  formatChip: string;
  removeFilter: string;
  clearFilters: string;
  noMatch: string;
  remembered: string;
  collections: string;
  newCollection: string;
  newCollectionName: string;
  add: string;
  railHint: string;
  collection: string;
  anyCollection: string;
  collectionChip: string;
  moreForCollection: string;
  collectionName: string;
  create: string;
  renameCollection: string;
  renameAction: string;
  rename: string;
  deleteAction: string;
  deleteCollectionTitle: string;
  deleteCollectionBody: string;
  delete: string;
  duplicateCollection: string;
  noCollections: string;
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
  reportStorage: string;
  reportStorageHint: string;
  reportDetails: string;
  reportNone: string;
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

export interface FrameImportUnreadable {
  name: string;
  reason: string;
}

export interface FrameImportCollision {
  id: string;
  title: string;
  author: string;
  fileName: string;
  existingText: string;
  newText: string;
  replaceWarning: string;
  choiceLabel: string;
}

export interface FrameImportReport {
  subtitle: string;
  added: string[];
  alreadyOnShelf: string[];
  relinked: string[];
  unreadable: FrameImportUnreadable[];
  storageFailures: string[];
  duplicatesText: string;
  collisions: FrameImportCollision[];
  showMoreOne: string;
  showMoreOther: string;
  chosenCount: string;
  chosen: string;
  collectionText: string;
  collectionFailedText: string;
}

export interface FrameImportState {
  status: "running" | "done" | "failed";
  source: "files" | "folder";
  title: string;
  processed: number;
  found: number;
  progressText: string;
  countsText: string;
  report: FrameImportReport;
}

export interface FrameShelfState {
  status: "loading" | "ready" | "error";
  entries: FrameShelfEntry[];
  collections?: FrameCollection[];
  importCollect?: boolean;
}

export interface FrameCollection {
  id: string;
  name: string;
}

export type FrameShelfCommandId =
  | "openDocument"
  | "removeFromShelf"
  | "locateDocument"
  | "openFile"
  | "importFiles"
  | "importFolder"
  | "cancelImport"
  | "dismissImport";

export interface CustomStyleRemoval {
  line: number;
  start: number;
  end: number;
  text: string;
}

export interface CodeViewSource {
  markupPath: string;
  stylesPath: string;
  markupFile: string;
  markupShown: string;
  stylesFile: string;
  stylesShown: string;
}

export type CodeViewState = { kind: "source"; source: CodeViewSource } | { kind: "unavailable" };

export interface CustomStyleResult {
  css: string;
  rules: number;
  removed: CustomStyleRemoval[];
}
