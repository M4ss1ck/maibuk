import type {
  DocumentFormat,
  ReaderSettings,
  TextSettings,
  ShelfProgress,
  ShelfStatus,
  ShelfViewSettings,
} from "./shelf";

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

export type {
  ShelfCoverSize,
  ShelfLayout,
  ShelfSort,
  ShelfStatus,
  ShelfViewSettings,
} from "./shelf";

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

export interface FrameZipEntry {
  name: string;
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

export type FrameShelfCommandId =
  | "openDocument"
  | "removeFromShelf"
  | "locateDocument"
  | "openFile"
  | "importFiles"
  | "importFolder"
  | "cancelImport"
  | "dismissImport";

export interface FrameOpenMessage {
  kind: "open";
  view?: "shelf" | "document";
  entry: FrameEntry | null;
  position: ReadingPosition | null;
  settings: ReaderSettings;
  bookmarks?: Bookmark[] | null;
  highlights?: Highlight[] | null;
  textOverride?: TextSettings | null;
  fonts?: FrameFont[];
  size: number;
  labels: FrameLabels;
  shelf?: FrameShelfState;
  shelfLabels?: FrameShelfLabels;
  shelfView?: ShelfViewSettings;
  language: string;
  appearance: Appearance;
  speed?: number | null;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
  foliate?: FrameFoliate;
}

export interface FrameBytesMessage {
  kind: "bytes";
  id: number;
  buffer: ArrayBuffer;
}

export interface FrameReadErrorMessage {
  kind: "read-error";
  id: number;
  code: string;
}

export interface FrameCommandMessage {
  kind: "command";
  id: FrameCommandId;
}

export interface FrameLanguageMessage {
  kind: "language";
  language: string;
  labels?: FrameLabels;
  shelfLabels?: FrameShelfLabels;
}

export interface FrameAppearanceMessage {
  kind: "appearance";
  appearance: Appearance;
}

export interface FrameVolumeKeysMessage {
  kind: "volume-keys";
  delivered: boolean;
}

export interface FrameZipListMessage {
  kind: "zip-list";
  id: number;
  entries: FrameZipEntry[];
}

export interface FrameZipDataMessage {
  kind: "zip-data";
  id: number;
  buffer: ArrayBuffer;
  deflated: boolean;
}

export interface FrameZipErrorMessage {
  kind: "zip-error";
  id: number;
  code: "corrupt" | "drm" | "missing";
}

export interface FrameShelfMessage {
  kind: "shelf";
  state: FrameShelfState;
}

export interface FrameRemoveCountsMessage {
  kind: "remove-counts";
  documentId: string;
  title: string;
  body: string;
  stats: string;
}

export interface FrameShelfResultMessage {
  kind: "shelf-result";
  message?: string;
}

export interface FrameImportMessage {
  kind: "import";
  state: FrameImportState | null;
}

export interface FrameCoverJobMessage {
  kind: "cover-job";
  documentId: string;
  format: DocumentFormat;
  size: number;
  foliate?: string;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
}

export interface FrameFont {
  id: string;
  name: string;
  fileName: string;
  size: number;
}

export interface FrameFontsMessage {
  kind: "fonts";
  fonts: FrameFont[];
  imported?: string;
  error?: "unreadable";
}

export interface FrameLookUpResultMessage {
  kind: "lookup-result";
  id: number;
  definition: string | null;
}

export interface FrameFontDataMessage {
  kind: "font-data";
  id: number;
  buffer: ArrayBuffer;
}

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

export interface FrameReadingSpeedMessage {
  kind: "reading-speed";
  documentId: string;
  speed: number | null;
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

export interface FrameActivityMessage {
  kind: "activity";
  active: boolean;
}

export interface FrameReadingInputMessage {
  kind: "reading-input";
}

export interface FrameReadyMessage {
  kind: "ready";
}

export interface FrameReadMessage {
  kind: "read";
  id: number;
  offset: number;
  length: number;
  documentId?: string;
}

export interface FramePositionMessage {
  kind: "position";
  position: ReadingPosition;
  progress: ShelfProgress;
  words?: number;
}

export interface FrameMetaMessage {
  kind: "meta";
  title?: string;
  author?: string;
  pageCount?: number;
  coverDataUrl?: string;
}

export interface FrameCoverMessage {
  kind: "cover";
  documentId: string;
  coverDataUrl?: string;
}

export interface FrameBackMessage {
  kind: "back";
}

export interface FrameClosedMessage {
  kind: "closed";
}

export interface FrameLoadErrorMessage {
  kind: "load-error";
  code: "corrupt" | "encrypted" | "unsupported" | "timeout";
  reason: string;
}

export interface FrameZipListRequest {
  kind: "zip-list";
  id: number;
  documentId?: string;
}

export interface FrameZipEntryRequest {
  kind: "zip-entry";
  id: number;
  name: string;
  documentId?: string;
}

export interface FrameSettingsMessage {
  kind: "settings";
  settings: ReaderSettings;
}

export interface FrameHighlightsMessage {
  kind: "highlights";
  documentId: string;
  highlights: Highlight[];
}

export interface FrameHighlightsExportMessage {
  kind: "highlights-export";
  documentId: string;
  target: "note" | "markdown";
  title: string;
  markdown: string;
  html: string;
}

export interface FrameBookmarksMessage {
  kind: "bookmarks";
  documentId: string;
  bookmarks: Bookmark[];
}

export interface FrameTextOverrideMessage {
  kind: "text-override";
  documentId: string;
  override: TextSettings | null;
}

export interface FrameShelfCommandMessage {
  kind: "shelf-command";
  id: FrameShelfCommandId;
  documentId?: string;
}

export interface FrameShelfSelectMessage {
  kind: "shelf-select";
  documentId: string;
}

export interface FrameShelfRemoveMessage {
  kind: "shelf-remove";
  documentId: string;
}

export interface FrameShelfViewMessage {
  kind: "shelf-view";
  settings: ShelfViewSettings;
}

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

export type FrameShelfImportMessage =
  | {
      kind: "shelf-import";
      action: "resolve";
      choices: Record<string, "keep" | "replace" | "skip">;
    }
  | { kind: "shelf-import"; action: "collect"; collect: boolean };

export interface FrameFontImportMessage {
  kind: "font-import";
}

export interface FrameFontRemoveMessage {
  kind: "font-remove";
  fontId: string;
}

export interface FrameFontReadMessage {
  kind: "font-read";
  id: number;
  fontId: string;
}

export interface FrameLookUpMessage {
  kind: "lookup";
  id: number;
  word: string;
  language: string;
}

export interface FrameLookUpPageMessage {
  kind: "lookup-page";
  word: string;
  language: string;
}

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

export interface PdfCorePortMessage {
  kind: "maibuk:pdf-port";
  port: MessagePort;
}

export const PDF_INITIAL_CHUNK_BYTES = 1 << 20;
