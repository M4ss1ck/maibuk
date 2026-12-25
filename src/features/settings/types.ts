import type { MetricsCategory, MetricsSettings } from "@/features/metrics/types";
import { DEFAULT_METRICS_SETTINGS } from "@/features/metrics/settings";
import type { SceneBreakDescriptor } from "@/components/editor/extensions/scene-break-utils";
import type { ToolbarConfig } from "@/features/settings/toolbar-config";
import type { BookStatus } from "@/features/books/types";
import type {
  NotesFilters,
  NotesListViewMode,
  NotesSidebarSort,
  NotesSortOption,
  NotesTreeGroupMode,
} from "@/components/notes/notes-list-model";

export { DEFAULT_METRICS_SETTINGS };
export type { MetricsCategory, MetricsSettings };
import { DEFAULT_NOTES_SORT } from "@/components/notes/notes-list-model";

export type { NotesListViewMode, NotesSidebarSort, NotesSortOption, NotesTreeGroupMode };

export interface CanvasFilters {
  dateFrom: string;
  dateTo: string;
  searchTextBoxes: boolean;
  showAdvanced: boolean;
}

export const DEFAULT_CANVAS_FILTERS: CanvasFilters = {
  dateFrom: "",
  dateTo: "",
  searchTextBoxes: false,
  showAdvanced: false,
};

const CANVAS_SORTS: readonly NotesSortOption[] = [
  "title-asc",
  "title-desc",
  "date-desc",
  "date-asc",
];

export function normalizeCanvasSort(value: unknown): NotesSortOption {
  return CANVAS_SORTS.find((sort) => sort === value) ?? DEFAULT_NOTES_SORT;
}

export function normalizeCanvasFilters(value: unknown): CanvasFilters {
  const candidate = (value && typeof value === "object" ? value : {}) as Partial<
    Record<keyof CanvasFilters, unknown>
  >;
  const text = (field: unknown) => (typeof field === "string" ? field : "");

  return {
    dateFrom: text(candidate.dateFrom),
    dateTo: text(candidate.dateTo),
    searchTextBoxes: candidate.searchTextBoxes === true,
    showAdvanced: candidate.showAdvanced === true,
  };
}

export type FontSize = 14 | 16 | 18 | 20;
export type FontFamily = "serif" | "sans" | "mono";
export type ExportFormat = "epub" | "pdf";
export type Language = "en" | "es";
export type HtmlEditorTheme = "default" | "one-dark" | "dracula" | "one-light";
export type ChapterListView = "normal" | "compact";
export type BackupListPageSize = 5 | 10 | 25 | 50;

export const DEFAULT_PRIMARY_COLOR = "#3B82F6";
export const DEFAULT_TAURI_BACKUP_RETENTION = 20;
export const DEFAULT_WEB_BACKUP_RETENTION = 5;
export const DEFAULT_BACKUP_LIST_PAGE = 1;
export const DEFAULT_BACKUP_LIST_PAGE_SIZE: BackupListPageSize = 10;
export const BACKUP_LIST_PAGE_SIZE_OPTIONS: BackupListPageSize[] = [5, 10, 25, 50];

export const EDITOR_ZOOM_MIN = 30;
export const EDITOR_ZOOM_MAX = 300;
export const EDITOR_ZOOM_STEP = 10;
export const DEFAULT_EDITOR_ZOOM = 100;

export function clampEditorZoom(percent: number): number {
  if (!Number.isFinite(percent)) return DEFAULT_EDITOR_ZOOM;
  const snapped = Math.round(percent / EDITOR_ZOOM_STEP) * EDITOR_ZOOM_STEP;
  return Math.max(EDITOR_ZOOM_MIN, Math.min(EDITOR_ZOOM_MAX, snapped));
}

export const MAIN_SIDEBAR_MODES = ["full", "compact", "hidden"] as const;
export type MainSidebarMode = (typeof MAIN_SIDEBAR_MODES)[number];

export function normalizeMainSidebarMode(value: unknown): MainSidebarMode {
  return typeof value === "string" && (MAIN_SIDEBAR_MODES as readonly string[]).includes(value)
    ? (value as MainSidebarMode)
    : "full";
}

export const MAIN_SIDEBAR_MIN_WIDTH = 200;
export const MAIN_SIDEBAR_MAX_WIDTH = 480;
export const MAIN_SIDEBAR_COMPACT_WIDTH = 64;

export const SIDE_PANEL_MIN_WIDTH = 200;
export const SLIDE_SORTER_MIN_WIDTH = 144;
export const SLIDE_SORTER_MAX_WIDTH = 480;
export const SIDE_PANEL_MAX_WIDTH = 480;

export const EDITOR_CONTENT_WIDTH_MIN = 480;
export const EDITOR_CONTENT_WIDTH_MAX = 1400;
export const EDITOR_CONTENT_WIDTH_STEP = 20;
export const EDITOR_CONTENT_WIDTH_FULL = 100000;
export const DEFAULT_EDITOR_CONTENT_WIDTH = 720;

export type EditorContentWidthPresetLabelKey =
  "editor.widthNarrow" | "editor.widthComfortable" | "editor.widthWide" | "editor.widthFull";

export interface EditorContentWidthPreset {
  labelKey: EditorContentWidthPresetLabelKey;
  value: number;
}

export const EDITOR_CONTENT_WIDTH_PRESETS: EditorContentWidthPreset[] = [
  { labelKey: "editor.widthNarrow", value: 600 },
  { labelKey: "editor.widthComfortable", value: DEFAULT_EDITOR_CONTENT_WIDTH },
  { labelKey: "editor.widthWide", value: 960 },
  { labelKey: "editor.widthFull", value: EDITOR_CONTENT_WIDTH_FULL },
];

export function clampEditorContentWidth(px: number): number {
  if (!Number.isFinite(px)) return DEFAULT_EDITOR_CONTENT_WIDTH;
  if (px >= EDITOR_CONTENT_WIDTH_FULL) return EDITOR_CONTENT_WIDTH_FULL;
  const snapped = Math.round(px / EDITOR_CONTENT_WIDTH_STEP) * EDITOR_CONTENT_WIDTH_STEP;
  return Math.max(EDITOR_CONTENT_WIDTH_MIN, Math.min(EDITOR_CONTENT_WIDTH_MAX, snapped));
}

export interface EditorPagePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const EDITOR_PAGE_PADDING_MIN = 0;
export const EDITOR_PAGE_PADDING_MAX = 96;
export const EDITOR_PAGE_PADDING_STEP = 8;
export const DEFAULT_EDITOR_PAGE_PADDING = 32;

export function clampEditorPagePadding(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EDITOR_PAGE_PADDING;
  const snapped = Math.round(value / EDITOR_PAGE_PADDING_STEP) * EDITOR_PAGE_PADDING_STEP;
  return Math.max(EDITOR_PAGE_PADDING_MIN, Math.min(EDITOR_PAGE_PADDING_MAX, snapped));
}

export function getDefaultBackupRetention(isWeb: boolean): number {
  return isWeb ? DEFAULT_WEB_BACKUP_RETENTION : DEFAULT_TAURI_BACKUP_RETENTION;
}

export type PasteCleanupPreset = "keepAll" | "matchBook" | "plainText" | "custom";

export type PasteStructuralOptionKey =
  "demoteHeadings" | "stripLinks" | "flattenLists" | "removeImages" | "unwrapFormattingTags";

export interface PasteCleanupOptions {
  demoteHeadings: boolean;
  stripLinks: boolean;
  flattenLists: boolean;
  removeImages: boolean;
  unwrapFormattingTags: boolean;
  strippedProperties: string[];
}

export type PasteRuleTarget =
  | "fontFamily"
  | "textColor"
  | "backgroundColor"
  | "styleDeclaration"
  | "cssClass"
  | "tag"
  | "cssSelector";

export type PasteRuleAction = "removeStyle" | "unwrap" | "delete";

export interface PasteCleanupRule {
  id: string;
  enabled: boolean;
  label: string;
  target: PasteRuleTarget;
  value: string;
  action: PasteRuleAction;
}

export interface PasteCleanupSettings {
  preset: PasteCleanupPreset;
  options: PasteCleanupOptions;
  rules: PasteCleanupRule[];
}

export interface Settings {
  appFontSize: FontSize;
  appFont: FontFamily;
  primaryColor: string;

  autoSave: boolean;
  alwaysOnTop: boolean;
  launchOnStartup: boolean;
  closeToTray: boolean;
  trayResourceUsage: boolean;
  language: Language;
  spellCheckEnabled: boolean;
  customDictionary: string[];
  dictionaryOpenInBrowser: boolean;

  pluginDevelopmentMode: boolean;

  lastSceneBreak: SceneBreakDescriptor;
  sceneBreakPresets: SceneBreakDescriptor[];

  showInlineFootnotes: boolean;
  showOutlineRail: boolean;
  showNotesChapter: boolean;
  bookSidePanelTab: "footnotes" | "notes";
  hideKeyboardHints: boolean;

  defaultExportFormat: ExportFormat;

  backupRetention: number;
  backupDirectory: string | null;
  backupListPage: number;
  backupListPageSize: BackupListPageSize;

  mainSidebarWidth: number;
  mainSidebarMode: MainSidebarMode;
  sidebarWidth: number;
  notesSidebarWidth: number;
  slideSorterWidth: number;
  slidePropertiesOpen: boolean | null;
  slideDetailsOpen: boolean | null;
  toolbarExpanded: boolean;
  toolbarConfig: ToolbarConfig;
  editorContentWidth: number;
  editorPagePadding: EditorPagePadding;
  editorShowBorder: boolean;
  editorAutoClose: boolean;
  editorOpeningMarks: boolean;
  chapterListView: ChapterListView;
  showChapterOutline: boolean;
  notesListView: NotesListViewMode;
  notesListSort: NotesSidebarSort;
  notesTreeSort: NotesSidebarSort;
  notesSort: NotesSortOption;
  notesFilters: NotesFilters;
  booksStatusFilter: BookStatus[];
  canvasSearch: string;
  canvasSort: NotesSortOption;
  canvasFilters: CanvasFilters;
  notesTreeGroupMode: NotesTreeGroupMode;
  notesCollapsedGroups: string[];
  notesExpandedEmptyGroups: string[];
  htmlEditorLightTheme: HtmlEditorTheme;
  htmlEditorDarkTheme: HtmlEditorTheme;
  htmlPanelHeight: number;

  editorZoom: number;

  pasteCleanup: PasteCleanupSettings;
  promptMarkdownOnPaste: boolean;

  metrics: MetricsSettings;

  autoSync: boolean;
  diagnosticLogEnabled: boolean;
}

export const PASTE_STRUCTURAL_OPTION_KEYS: PasteStructuralOptionKey[] = [
  "demoteHeadings",
  "stripLinks",
  "flattenLists",
  "removeImages",
  "unwrapFormattingTags",
];

export const PASTE_CLEANUP_PRESET_VALUES: PasteCleanupPreset[] = [
  "keepAll",
  "matchBook",
  "plainText",
  "custom",
];

export const PASTE_RULE_TARGET_VALUES: PasteRuleTarget[] = [
  "fontFamily",
  "textColor",
  "backgroundColor",
  "styleDeclaration",
  "cssClass",
  "tag",
  "cssSelector",
];

export const PASTE_RULE_ACTION_VALUES: PasteRuleAction[] = ["removeStyle", "unwrap", "delete"];

export const PASTE_RULE_TARGET_META: Record<PasteRuleTarget, { example: string }> = {
  fontFamily: { example: "-webkit-standard" },
  textColor: { example: "rgb(51, 51, 51)" },
  backgroundColor: { example: "yellow" },
  styleDeclaration: { example: "span { font-size: medium; color: rgb(0, 0, 0); }" },
  cssClass: { example: "MsoNormal" },
  tag: { example: "span" },
  cssSelector: { example: 'span[style*="font-size"]' },
};

export const BOOK_STRIP_PROPERTIES: string[] = [
  "color",
  "background-color",
  "font-family",
  "font-size",
  "line-height",
  "letter-spacing",
  "margin-top",
  "margin-bottom",
  "margin-left",
  "padding-left",
  "text-indent",
];

export const PASTE_STRIP_COMMON_PROPERTIES = [
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-decoration",
  "text-indent",
  "text-transform",
  "margin-top",
  "margin-bottom",
  "margin-left",
  "padding-left",
] as const;

function buildStructuralOptions(enabled: boolean) {
  return {
    demoteHeadings: enabled,
    stripLinks: enabled,
    flattenLists: enabled,
    removeImages: enabled,
    unwrapFormattingTags: enabled,
  };
}

export const PASTE_CLEANUP_PRESETS: Record<
  Exclude<PasteCleanupPreset, "custom">,
  PasteCleanupOptions
> = {
  keepAll: { ...buildStructuralOptions(false), strippedProperties: [] },
  matchBook: {
    ...buildStructuralOptions(false),
    strippedProperties: [...BOOK_STRIP_PROPERTIES],
  },
  plainText: {
    ...buildStructuralOptions(true),
    strippedProperties: [...BOOK_STRIP_PROPERTIES, "font-weight", "font-style", "text-decoration"],
  },
};

export const FONT_SIZE_OPTIONS: { value: FontSize; label: string }[] = [
  { value: 14, label: "Small" },
  { value: 16, label: "Medium" },
  { value: 18, label: "Large" },
  { value: 20, label: "Extra Large" },
];

export const FONT_OPTIONS: { value: FontFamily; label: string }[] = [
  { value: "serif", label: "Serif (Literata)" },
  { value: "sans", label: "Sans-serif (Inter)" },
  { value: "mono", label: "Monospace" },
];

export const EXPORT_FORMAT_OPTIONS: { value: ExportFormat; label: string }[] = [
  { value: "epub", label: "EPUB" },
  { value: "pdf", label: "PDF" },
];

export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
];

export function normalizeLanguage(value: string | null | undefined): Language {
  return value === "es" ? "es" : "en";
}
