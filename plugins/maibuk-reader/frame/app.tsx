/** @jsxImportSource preact */

import { type ComponentChildren, createContext, createPortal, options, render } from "preact";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button, Icon, IconButton } from "./kit";
import { ReadingBars, StatusBar } from "./reading-chrome";
import type { TimeLeft } from "./reading-time";
import type { FrameReadingStats, FrameShelfEntry } from "./types";
import { DocumentStats, ReaderTabs, type ShelfTab, StatsView } from "./stats";
import type { ReadingTheme } from "./reading-theme";
import { type TextScope, TextSettings } from "./text-settings";
import { CustomStyle } from "./custom-style";
import { CodeView } from "./code-view";
import { BookmarksPanel } from "./bookmarks";
import type { HighlightGroup } from "./highlights-export";
import { HighlightsPanel } from "./highlights-list";
import {
  HighlightEditor,
  type HighlightEditorState,
  SelectionMenu,
  type SelectionMenuState,
} from "./highlight-ui";
import { LookUp, type LookUpState } from "./look-up";
import { useLayoutMode } from "./use-layout-mode";
import type {
  Bookmark,
  CodeViewState,
  CustomStyleResult,
  FrameFont,
  TextSettings as TextSettingsValue,
} from "./types";
import { TapZonePicker, type TapZoneLayout } from "./tap-zones";
import type { FrameShelfCollectionMessage, FrameShelfImportMessage } from "./protocol";
import {
  Shelf,
  type ShelfCollectionCommand,
  type ShelfCollectionRequest,
  type ShelfNotice,
  type ShelfRemoval,
} from "./shelf";
import type {
  Appearance,
  HighlightColor,
  FrameShelfCommandId,
  FrameImportState,
  FrameShelfLabels,
  FrameShelfState,
  ShelfViewSettings,
} from "./types";
import { useReducedMotion } from "./use-reduced-motion";

export const DEFAULT_APPEARANCE: Appearance = { colorScheme: "light", eink: false };

export type AppearanceSubscription = (listener: (appearance: Appearance) => void) => () => void;

const AppearanceContext = createContext<Appearance>(DEFAULT_APPEARANCE);

options.debounceRendering = (callback) => callback();

export interface ChromeLabels {
  stats: Record<string, string>;
  back: string;
  contents: string;
  find: string;
  previousPage: string;
  nextPage: string;
  zoomIn: string;
  zoomOut: string;
  increaseFontSize: string;
  decreaseFontSize: string;
  fitWidth: string;
  fitPage: string;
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
  passwordTitle: string;
  passwordLabel: string;
  passwordSubmit: string;
  passwordWrong: string;
  searchPlaceholder: string;
  searchNext: string;
  searchPrevious: string;
  searchClose: string;
}

export interface ToolbarState {
  pdf: boolean;
  fitWidthPressed: boolean;
  fitPagePressed: boolean;
  layoutPressed: boolean;
  fullscreenAvailable: boolean;
  fullscreen: boolean;
  flowing: boolean;
}

export type ReadingProgress =
  | { kind: "page"; page: number; count: number }
  | { kind: "percent"; percent: number };

export interface ReadingState {
  title: string;
  author: string;
  chapters: { title: string; fraction: number }[];
  chapter: string | null;
  progress: ReadingProgress | null;
  timeLeft: TimeLeft | null;
  statusBar: boolean;
  tapZones: TapZoneLayout;
  tapZonePicker: boolean;
  volumeKeys: boolean;
  readingTheme: ReadingTheme;
  eink: boolean;
  textSettings: boolean;
  reflowable: boolean;
  textScope: TextScope;
  text: TextSettingsValue;
  fontPicker: boolean;
  codeView: boolean;
  codeViewState: CodeViewState | null;
  customStyle: boolean;
  customStyleReport: CustomStyleResult;
  fonts: FrameFont[];
  fontImport: "idle" | "running" | "error";
  fontFallback: boolean;
  publisherFont: string | null;
  bars: boolean;
  bookmarks: Bookmark[] | null;
  bookmarkHere: string | null;
  highlightGroups: HighlightGroup[] | null;
  sidePanel: SidePanelTab;
  selectionMenu: SelectionMenuState | null;
  highlightEditor: HighlightEditorState | null;
  lookUp: LookUpState | null;
  previousChapter: boolean;
  nextChapter: boolean;
}

export type SidePanelTab = "contents" | "bookmarks" | "highlights";

export interface MessageState {
  hidden: boolean;
  text: string;
  error: boolean;
}

export interface PasswordState {
  visible: boolean;
  wrong: boolean;
}

export interface SurfacesState {
  contentsOpen: boolean;
  findOpen: boolean;
  focus: { target: "contents" | "find"; token: number } | null;
}

export interface SidePanelFocusRequest {
  tab: SidePanelTab;
  token: number;
}

export type FrameView = "shelf" | "document";

export interface ChromeState {
  view: FrameView;
  labels: ChromeLabels;
  toolbar: ToolbarState;
  pageIndicator: string;
  reading: ReadingState;
  zoomLevel: string;
  message: MessageState;
  password: PasswordState;
  surfaces: SurfacesState;
  sidePanelFocusRequest: SidePanelFocusRequest | null;
  shelf: FrameShelfState;
  shelfLabels: FrameShelfLabels | null;
  shelfNotice: ShelfNotice | null;
  shelfRemoval: ShelfRemoval | null;
  menuDocumentId: string | null;
  focusDocumentId: string | null;
  shelfView: ShelfViewSettings;
  language: string;
  shelfSearchRequest: number;
  shelfOptionsRequest: number;
  shelfCollectionRequest: ShelfCollectionRequest | null;
  importState: FrameImportState | null;
  importReportRequest: number;
  shelfTab: ShelfTab;
  readingStats: FrameReadingStats | null | undefined;
  documentStatsId: string | null;
}

export interface ChromeActions {
  back(): void;
  toggleContents(): void;
  openFind(): void;
  zoomIn(): void;
  zoomOut(): void;
  fitWidth(): void;
  fitPage(): void;
  toggleContinuous(): void;
  toggleFullscreen(): void;
  previousPage(): void;
  nextPage(): void;
  toggleBars(): void;
  seek(value: number): void;
  previousChapter(): void;
  nextChapter(): void;
  toggleStatusBar(): void;
  openTapZones(): void;
  closeTapZones(): void;
  setTapZones(layout: TapZoneLayout): void;
  setReadingTheme(theme: ReadingTheme): void;
  openTextSettings(): void;
  closeTextSettings(): void;
  setTextSetting(patch: Partial<TextSettingsValue>): void;
  setFontPicker(open: boolean): void;
  importFont(): void;
  removeFont(id: string): void;
  setTextScope(scope: TextScope): void;
  resetTextOverride(): void;
  openCustomStyle(): void;
  openCodeView(): void;
  closeCodeView(): void;
  highlightSelection(color: HighlightColor): void;
  noteSelection(): void;
  copySelection(): void;
  findSelection(): void;
  lookUpSelection(): void;
  closeLookUp(): void;
  openLookUpPage(): void;
  copyLookUpWord(): void;
  closeSelectionMenu(): void;
  saveHighlight(color: HighlightColor, note: string): void;
  deleteHighlight(): void;
  closeHighlightEditor(): void;
  toggleBookmark(): void;
  jumpToBookmark(id: string): void;
  removeBookmark(id: string): void;
  openHighlight(id: string): void;
  sendHighlightsToNote(): void;
  exportHighlights(): void;
  setSidePanel(tab: SidePanelTab): void;
  sidePanelDrawn(request: SidePanelFocusRequest): void;
  copyText(text: string): void;
  closeCustomStyle(): void;
  setCustomStyle(css: string): void;
  revertCustomStyle(): void;
  submitPassword(value: string): void;
  openDocumentStats(): void;
  shelfCommand(id: FrameShelfCommandId, documentId?: string): void;
  shelfSelect(documentId: string): void;
  shelfRemove(documentId: string): void;
  shelfViewChange(settings: ShelfViewSettings): void;
  shelfCollection(message: FrameShelfCollectionMessage): void;
  shelfImport(message: FrameShelfImportMessage): void;
}

export interface FrameBridge {
  current(): ChromeState;
  subscribe(listener: (state: ChromeState) => void): () => void;
  setView(view: FrameView): void;
  setLabels(labels: ChromeLabels): void;
  setToolbar(toolbar: ToolbarState): void;
  setPageIndicator(text: string): void;
  setReading(reading: ReadingState): void;
  setZoomLevel(text: string): void;
  setMessage(message: MessageState): void;
  setPassword(password: PasswordState): void;
  setSurfaces(surfaces: SurfacesState): void;
  setShelf(shelf: FrameShelfState): void;
  setShelfLabels(labels: FrameShelfLabels | null): void;
  setShelfNotice(notice: ShelfNotice | null): void;
  setShelfRemoval(removal: ShelfRemoval | null): void;
  setMenuDocumentId(documentId: string | null): void;
  setFocusDocumentId(documentId: string | null): void;
  setShelfView(settings: ShelfViewSettings): void;
  setLanguage(language: string): void;
  requestShelfSearch(): void;
  requestShelfOptions(): void;
  requestShelfCollection(command: ShelfCollectionCommand): void;
  setImportState(state: FrameImportState | null): void;
  requestImportReport(): void;
  setShelfTab(tab: ShelfTab): void;
  setDocumentStatsId(documentId: string | null): void;
  actions: ChromeActions;
}

interface ChromeValue {
  state: ChromeState;
  actions: ChromeActions;
}

const ChromeContext = createContext<ChromeValue | null>(null);

function useChrome(): ChromeValue {
  const value = useContext(ChromeContext);
  if (value === null) throw new Error("Reader chrome drawn outside its provider");
  return value;
}

export function FrameRoot({ children }: { children?: ComponentChildren }) {
  const appearance = useContext(AppearanceContext);
  const motion = useReducedMotion() ? "reduce" : "no-preference";
  const { colorScheme, eink } = appearance;

  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = {
      "data-color-scheme": root.getAttribute("data-color-scheme"),
      "data-eink": root.getAttribute("data-eink"),
      "data-motion": root.getAttribute("data-motion"),
    };
    const restore = (name: string, value: string | null) => {
      if (value === null) root.removeAttribute(name);
      else root.setAttribute(name, value);
    };
    restore("data-color-scheme", colorScheme);
    restore("data-eink", String(eink));
    restore("data-motion", motion);
    return () => {
      for (const [name, value] of Object.entries(previous)) restore(name, value);
    };
  }, [colorScheme, eink, motion]);

  return (
    <div
      data-color-scheme={appearance.colorScheme}
      data-eink={String(appearance.eink)}
      data-motion={motion}
    >
      {children}
    </div>
  );
}

function SearchBar() {
  const { state } = useChrome();
  const { labels, surfaces } = state;
  return (
    <div id="search-bar" hidden={!surfaces.findOpen}>
      <input
        id="search-input"
        type="search"
        autocomplete="off"
        placeholder={labels.searchPlaceholder}
      />
      <span id="search-status" aria-live="polite" />
      <IconButton id="search-previous" label={labels.searchPrevious} icon="up" />
      <IconButton id="search-next" label={labels.searchNext} icon="down" />
      <IconButton id="search-close" label={labels.searchClose} icon="close" />
    </div>
  );
}

const SIDE_TABS: readonly SidePanelTab[] = ["contents", "bookmarks", "highlights"];

function SidePanel() {
  const { state, actions } = useChrome();
  const { labels, reading } = state;
  const wide = useLayoutMode().mode === "wide";
  const tab = reading.sidePanel;
  const tabRefs = useRef<Partial<Record<SidePanelTab, HTMLButtonElement | null>>>({});
  const names: Record<SidePanelTab, string> = {
    contents: labels.contents,
    bookmarks: labels.bookmarks,
    highlights: labels.highlights,
  };
  const focusRequest = state.sidePanelFocusRequest;
  const contentsOpen = state.surfaces.contentsOpen;
  useLayoutEffect(() => {
    if (!focusRequest || !contentsOpen || tab !== focusRequest.tab) return;
    actions.sidePanelDrawn(focusRequest);
  }, [focusRequest, contentsOpen, tab, actions]);
  const onTabKey = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = SIDE_TABS[(SIDE_TABS.indexOf(tab) + step + SIDE_TABS.length) % SIDE_TABS.length];
    actions.setSidePanel(next);
    tabRefs.current[next]?.focus();
  };
  return (
    <aside
      id="contents"
      class={wide ? "side-panel" : "side-panel side-panel--sheet"}
      hidden={!state.surfaces.contentsOpen}
      aria-label={wide ? labels.sidePanelToggle : labels.contents}
    >
      {wide ? null : (
        <div class="side-panel__head">
          <span aria-hidden="true" class="side-panel__grab" />
          <h2 class="side-panel__title">{labels.sidePanelToggle}</h2>
          <Button onClick={actions.toggleContents}>{labels.done}</Button>
        </div>
      )}
      <div role="tablist" aria-label={labels.sidePanel} class="side-panel__tabs">
        {SIDE_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`side-tab-${id}`}
            class="side-panel__tab"
            aria-selected={tab === id}
            aria-controls={id === "contents" ? "contents-tree" : `${id}-panel`}
            tabIndex={tab === id ? 0 : -1}
            ref={(node) => {
              tabRefs.current[id] = node;
            }}
            onClick={() => actions.setSidePanel(id)}
            onKeyDown={onTabKey}
          >
            {names[id]}
          </button>
        ))}
      </div>
      <div
        id="contents-tree"
        role="tree"
        aria-labelledby="side-tab-contents"
        hidden={tab !== "contents"}
      />
      {tab === "bookmarks" ? (
        <BookmarksPanel
          bookmarks={reading.bookmarks}
          here={reading.bookmarkHere}
          labels={labels}
          language={state.language}
          onJump={actions.jumpToBookmark}
          onRemove={actions.removeBookmark}
        />
      ) : null}
      {tab === "highlights" ? (
        <HighlightsPanel
          groups={reading.highlightGroups}
          labels={labels}
          onOpen={actions.openHighlight}
          onSendToNote={actions.sendHighlightsToNote}
          onExport={actions.exportHighlights}
        />
      ) : null}
    </aside>
  );
}

function MessageArea() {
  const { state } = useChrome();
  return (
    <p
      id="message"
      hidden={state.message.hidden}
      data-error={state.message.error ? "true" : undefined}
    >
      {state.message.text}
    </p>
  );
}

function PasswordPrompt() {
  const { state, actions } = useChrome();
  const { password, labels } = state;
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!password.visible) return;
    setValue("");
    input.current?.focus();
  }, [password]);

  const submit = () => {
    if (value === "") {
      input.current?.focus();
      return;
    }
    actions.submitPassword(value);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: the Frame's markup draws a group, not a form fieldset.
    <div
      id="password-form"
      role="group"
      aria-labelledby="password-title"
      hidden={!password.visible}
    >
      <h2 id="password-title">{labels.passwordTitle}</h2>
      <label for="password-input" id="password-label">
        {labels.passwordLabel}
      </label>
      <input
        id="password-input"
        type="password"
        autocomplete="off"
        ref={input}
        value={value}
        onInput={(event) => setValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          // deprecated-api: Safari's IME-commit Enter has isComposing false; keyCode 229 is its only tell.
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter") submit();
        }}
      />
      <p id="password-error" hidden={!password.wrong}>
        {labels.passwordWrong}
      </p>
      <Button id="password-submit" onClick={submit}>
        {labels.passwordSubmit}
      </Button>
    </div>
  );
}

interface AppProps {
  appearance: Appearance;
  subscribe: AppearanceSubscription;
  bridge: FrameBridge;
}

function openDocumentRow(chrome: ChromeState): FrameShelfEntry | null {
  const { reading } = chrome;
  if (chrome.documentStatsId === null) return null;
  const progress = reading.progress;
  const fraction =
    progress === null
      ? 0
      : progress.kind === "page"
        ? (progress.page + 1) / Math.max(1, progress.count)
        : progress.percent / 100;
  return {
    id: chrome.documentStatsId,
    title: reading.title,
    author: reading.author,
    format: "",
    state: "ok",
    progressText: "",
    progressPercent: null,
    statusText: null,
    sizeText: null,
    timeLeftText: null,
    tone: 0,
    status: "reading",
    lastReadAt: 0,
    addedAt: 0,
    progress: fraction,
  };
}

function App({ appearance, subscribe, bridge }: AppProps) {
  const [current, setCurrent] = useState(appearance);
  useLayoutEffect(() => subscribe(setCurrent), [subscribe]);
  const [chrome, setChrome] = useState<ChromeState>(() => bridge.current());
  useLayoutEffect(() => bridge.subscribe(setChrome), [bridge]);

  const contentsToggleRef = useRef<HTMLButtonElement>(null);
  const findToggleRef = useRef<HTMLButtonElement>(null);

  const focusRequest = chrome.surfaces.focus;
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const toggle =
      focusRequest.target === "contents" ? contentsToggleRef.current : findToggleRef.current;
    if (toggle && !toggle.closest("[inert]")) toggle.focus();
    else document.getElementById("viewer")?.focus();
  }, [focusRequest]);

  const searchRoot = document.getElementById("search-root");
  const contentsRoot = document.getElementById("contents-root");
  const shelfRoot = document.getElementById("shelf-root");
  const viewer = document.getElementById("viewer");
  const statusRoot = document.getElementById("status-root");
  const tabs = (
    <ReaderTabs tab={chrome.shelfTab} labels={chrome.labels.stats} onTab={bridge.setShelfTab} />
  );
  const statsEntry =
    chrome.documentStatsId === null
      ? null
      : (chrome.shelf.entries.find((candidate) => candidate.id === chrome.documentStatsId) ??
        (chrome.view === "document" ? openDocumentRow(chrome) : null));
  const documentStats =
    statsEntry === null ? null : (
      <DocumentStats
        entry={statsEntry}
        stats={chrome.readingStats}
        labels={chrome.labels.stats}
        language={chrome.language}
        chapterMinutes={
          chrome.view === "document" && chrome.reading.timeLeft?.scope === "chapter"
            ? chrome.reading.timeLeft.minutes
            : null
        }
        onClose={() => bridge.setDocumentStatsId(null)}
      />
    );
  const shelf =
    chrome.view === "shelf" && chrome.shelfLabels !== null && chrome.shelfTab === "stats" ? (
      <StatsView
        stats={chrome.readingStats}
        entries={chrome.shelf.entries}
        labels={chrome.labels.stats}
        language={chrome.language}
        tabs={tabs}
        onOpenDocument={(documentId) => bridge.setDocumentStatsId(documentId)}
      />
    ) : chrome.view === "shelf" && chrome.shelfLabels !== null ? (
      <Shelf
        tabs={tabs}
        onDocumentStats={(documentId) => bridge.setDocumentStatsId(documentId)}
        documentStatsLabel={chrome.labels.stats.documentStats ?? ""}
        state={chrome.shelf}
        labels={chrome.shelfLabels}
        notice={chrome.shelfNotice}
        removal={chrome.shelfRemoval}
        menuDocumentId={chrome.menuDocumentId}
        focusDocumentId={chrome.focusDocumentId}
        settings={chrome.shelfView}
        language={chrome.language}
        searchRequest={chrome.shelfSearchRequest}
        optionsRequest={chrome.shelfOptionsRequest}
        collectionRequest={chrome.shelfCollectionRequest}
        importState={chrome.importState}
        importReportRequest={chrome.importReportRequest}
        onCollection={bridge.actions.shelfCollection}
        onImport={bridge.actions.shelfImport}
        onSettingsChange={bridge.actions.shelfViewChange}
        onCommand={bridge.actions.shelfCommand}
        onSelect={bridge.actions.shelfSelect}
        onMenuChange={(documentId) => bridge.setMenuDocumentId(documentId)}
        onRemove={bridge.actions.shelfRemove}
        onRemoveClose={() => bridge.setShelfRemoval(null)}
        onNoticeClose={() => bridge.setShelfNotice(null)}
      />
    ) : null;
  return (
    <AppearanceContext.Provider value={current}>
      <ChromeContext.Provider value={{ state: chrome, actions: bridge.actions }}>
        <FrameRoot>
          <ReadingBars
            state={chrome}
            actions={bridge.actions}
            contentsToggleRef={contentsToggleRef}
            findToggleRef={findToggleRef}
          />
          <span id="page-indicator" class="kit-visually-hidden" aria-live="polite">
            {chrome.view === "document" ? chrome.pageIndicator : ""}
          </span>
        </FrameRoot>
        {statusRoot ? createPortal(<StatusBar state={chrome} />, statusRoot) : null}
        {chrome.view === "document" && chrome.reading.bookmarkHere !== null ? (
          <span class="page-bookmark" aria-hidden="true">
            <Icon name="bookmark" />
          </span>
        ) : null}
        <TapZonePicker
          open={chrome.view === "document" && chrome.reading.tapZonePicker}
          layout={chrome.reading.tapZones}
          volumeKeys={chrome.reading.volumeKeys}
          labels={chrome.labels}
          onChange={bridge.actions.setTapZones}
          onClose={bridge.actions.closeTapZones}
        />
        <TextSettings
          open={chrome.view === "document" && chrome.reading.textSettings}
          title={chrome.reading.title}
          reflowable={chrome.reading.reflowable}
          scope={chrome.reading.textScope}
          text={chrome.reading.text}
          theme={chrome.reading.readingTheme}
          eink={chrome.reading.eink}
          labels={chrome.labels}
          onTheme={bridge.actions.setReadingTheme}
          onChange={bridge.actions.setTextSetting}
          onScope={bridge.actions.setTextScope}
          onReset={bridge.actions.resetTextOverride}
          onClose={bridge.actions.closeTextSettings}
          fonts={{
            picker: chrome.reading.fontPicker,
            list: chrome.reading.fonts,
            importState: chrome.reading.fontImport,
            fallback: chrome.reading.fontFallback,
            publisher: chrome.reading.publisherFont,
            onPicker: bridge.actions.setFontPicker,
            onImport: bridge.actions.importFont,
            onRemove: bridge.actions.removeFont,
          }}
          customStyleRules={chrome.reading.customStyleReport.rules}
          onCustomStyle={bridge.actions.openCustomStyle}
        />
        <SelectionMenu
          state={chrome.view === "document" ? chrome.reading.selectionMenu : null}
          labels={chrome.labels}
          onHighlight={bridge.actions.highlightSelection}
          onNote={bridge.actions.noteSelection}
          onLookUp={bridge.actions.lookUpSelection}
          onCopy={bridge.actions.copySelection}
          onFind={bridge.actions.findSelection}
          onClose={bridge.actions.closeSelectionMenu}
        />
        <LookUp
          state={chrome.view === "document" ? chrome.reading.lookUp : null}
          labels={chrome.labels}
          appLanguage={chrome.language}
          onClose={bridge.actions.closeLookUp}
          onOpenPage={bridge.actions.openLookUpPage}
          onCopy={bridge.actions.copyLookUpWord}
        />
        <HighlightEditor
          state={chrome.view === "document" ? chrome.reading.highlightEditor : null}
          labels={chrome.labels}
          onSave={bridge.actions.saveHighlight}
          onDelete={bridge.actions.deleteHighlight}
          onClose={bridge.actions.closeHighlightEditor}
        />
        <CodeView
          open={chrome.view === "document" && chrome.reading.codeView}
          state={chrome.reading.codeViewState}
          labels={chrome.labels}
          onCopy={bridge.actions.copyText}
          onClose={bridge.actions.closeCodeView}
        />
        <CustomStyle
          open={chrome.view === "document" && chrome.reading.customStyle}
          title={chrome.reading.title}
          scope={chrome.reading.textScope}
          css={chrome.reading.text.customStyle}
          report={chrome.reading.customStyleReport}
          labels={chrome.labels}
          onChange={bridge.actions.setCustomStyle}
          onScope={bridge.actions.setTextScope}
          onRevert={bridge.actions.revertCustomStyle}
          onClose={bridge.actions.closeCustomStyle}
        />
        {searchRoot ? createPortal(<SearchBar />, searchRoot) : null}
        {contentsRoot ? createPortal(<SidePanel />, contentsRoot) : null}
        {shelf !== null && shelfRoot ? createPortal(shelf, shelfRoot) : null}
        {documentStats}
        {viewer ? createPortal(<MessageArea />, viewer) : null}
        {viewer ? createPortal(<PasswordPrompt />, viewer) : null}
      </ChromeContext.Provider>
    </AppearanceContext.Provider>
  );
}

export function mountApp(
  root: HTMLElement,
  appearance: Appearance,
  subscribe: AppearanceSubscription,
  bridge: FrameBridge
) {
  render(<App appearance={appearance} subscribe={subscribe} bridge={bridge} />, root);
}

export function unmountApp(root: HTMLElement) {
  render(null, root);
}
