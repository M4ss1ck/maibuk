/** @jsxImportSource preact */
/* The Reader Frame's Preact app (#942, #944). It draws the toolbar, the search
   bar, the Contents panel and its tree, the page indicator, the message area,
   the password prompt, and the Shelf, and re-renders them in place when
   Maibuk's language, the reading state, or the Shelf changes, so the UI
   `entry.ts` wires never reloads or reopens. The Contents and Find engines stay
   non-React: they keep writing the tree and the status line, while the app
   publishes their open state and owns the toggles' `aria-expanded` and
   post-close focus. The viewer/stage stays with `entry.ts`.

   The Frame is bundled as one classic script, so this file takes Preact's
   automatic runtime and nothing else. */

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
  CodeViewSource,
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

/** The appearance the Frame draws with until Maibuk hands it another. */
export const DEFAULT_APPEARANCE: Appearance = { colorScheme: "light", eink: false };

/** Calls `listener` on every appearance change; returns the unsubscribe. */
export type AppearanceSubscription = (listener: (appearance: Appearance) => void) => () => void;

/** The appearance every Frame component draws with. */
const AppearanceContext = createContext<Appearance>(DEFAULT_APPEARANCE);

/* The chrome is small, and a protocol message that changes it must show before
   the Frame answers the next message, so render synchronously instead of on a
   microtask. */
options.debounceRendering = (callback) => callback();

/** The labels the ported controls draw, as the Frame's catalogs render them. */
export interface ChromeLabels {
  /** The Stats tab's and Document stats' strings (#964). */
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

/** The toolbar state `entry.ts` computes from the open Document. */
export interface ToolbarState {
  /** A PDF is open: Continuous scroll applies. */
  pdf: boolean;
  fitWidthPressed: boolean;
  fitPagePressed: boolean;
  layoutPressed: boolean;
  fullscreenAvailable: boolean;
  fullscreen: boolean;
  /** A reflowable Document turns the zoom buttons into font-size steps. */
  flowing: boolean;
}

/** How far through the Document the author is: a page, or a percent when Flowing. */
export type ReadingProgress =
  | { kind: "page"; page: number; count: number }
  | { kind: "percent"; percent: number };

/** The reading chrome's state (#950): bars, status bar, scrubber, and chapter. */
export interface ReadingState {
  title: string;
  author: string;
  /** Where each chapter starts, as a fraction of the Document. */
  chapters: { title: string; fraction: number }[];
  /** The chapter shown, or null before the first or without an outline. */
  chapter: string | null;
  progress: ReadingProgress | null;
  /** The time left from the author's own speed (#963), or null until Reading Stats know it. */
  timeLeft: TimeLeft | null;
  /** The status bar setting: global, remembered by the Worker. */
  statusBar: boolean;
  /** The Tap Zone Layout setting (#951): global, remembered by the Worker. */
  tapZones: TapZoneLayout;
  /** The Tap Zone Layout picker is open. */
  tapZonePicker: boolean;
  /** The volume keys turn pages on this device (Android), so the picker says so. */
  volumeKeys: boolean;
  /** The stored Reading Theme (#953): global, remembered by the Worker. */
  readingTheme: ReadingTheme;
  /** E-ink Mode is on, so only Light and Black are offered. */
  eink: boolean;
  /** The text settings sheet is open. */
  textSettings: boolean;
  /** The open Document reflows, so the sheet offers its text settings (#954). */
  reflowable: boolean;
  /** What the sheet edits: the defaults, or this Document's override. */
  textScope: TextScope;
  /** The text settings in that scope. */
  text: TextSettingsValue;
  /** The font picker shows over the text settings sheet (#955). */
  fontPicker: boolean;
  /** Code view is open (#957). */
  codeView: boolean;
  /** The section on screen Code view shows, or null while it reads. */
  codeViewSource: CodeViewSource | null;
  /** The Custom Style editor is open (#956). */
  customStyle: boolean;
  /** The sanitizer's result for the Custom Style in the scope shown. */
  customStyleReport: CustomStyleResult;
  /** The imported fonts the picker lists. */
  fonts: FrameFont[];
  /** An import running, failed, or neither. */
  fontImport: "idle" | "running" | "error";
  /** The Document is set to an imported font that is gone, so it reads in Publisher. */
  fontFallback: boolean;
  /** The family the book's styles set, when they name one. */
  publisherFont: string | null;
  /** The top and bottom bars are shown. */
  bars: boolean;
  /** The open Document's Bookmarks, newest first; null when they could not be read (#958). */
  bookmarks: Bookmark[] | null;
  /** The Bookmark at the spot on screen, or null. */
  bookmarkHere: string | null;
  /** The open Document's Highlights by chapter; null when they could not be read (#961). */
  highlightGroups: HighlightGroup[] | null;
  /** The side panel's tab. */
  sidePanel: SidePanelTab;
  /** The selection menu over the selected text, or null (#959). */
  selectionMenu: SelectionMenuState | null;
  /** The Highlight note editor, or null (#959). */
  highlightEditor: HighlightEditorState | null;
  /** The Look up popover over the selected word, or null (#962). */
  lookUp: LookUpState | null;
  previousChapter: boolean;
  nextChapter: boolean;
}

/** A tab of the reading side panel (#958). */
export type SidePanelTab = "contents" | "bookmarks" | "highlights";

/** The message area's state: the Missing and error surfaces share it. */
export interface MessageState {
  hidden: boolean;
  text: string;
  error: boolean;
}

/** The password prompt's state. */
export interface PasswordState {
  visible: boolean;
  wrong: boolean;
}

/** The two surfaces the non-React engines show and hide. */
export interface SurfacesState {
  contentsOpen: boolean;
  findOpen: boolean;
  /** A close that returns focus to a toggle; the token makes repeats fire. */
  focus: { target: "contents" | "find"; token: number } | null;
}

/** The Frame's two views: the Shelf, or one open Document. */
export type FrameView = "shelf" | "document";

/** Everything the ported surfaces draw. */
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
  /** The Shelf the Worker last sent. */
  shelf: FrameShelfState;
  /** The Shelf's localized strings, or null until the Worker sends them. */
  shelfLabels: FrameShelfLabels | null;
  /** A failed Shelf action's dismissible notice. */
  shelfNotice: ShelfNotice | null;
  /** The Remove from Shelf confirmation, or null. */
  shelfRemoval: ShelfRemoval | null;
  /** The Shelf row whose Document menu is open. */
  menuDocumentId: string | null;
  /** The Shelf row that takes focus the next time the grid draws. */
  focusDocumentId: string | null;
  /** The Shelf's view, sort, filters, and search the Worker remembers (#945). */
  shelfView: ShelfViewSettings;
  /** The app language; it decides how the Shelf sorts names. */
  language: string;
  /** Bumped when a host Command asks to focus the Shelf's search. */
  shelfSearchRequest: number;
  /** Bumped when a host Command asks to open the Shelf's view and filter options. */
  shelfOptionsRequest: number;
  /** The latest host Collection Command for the Shelf (#946), or null. */
  shelfCollectionRequest: ShelfCollectionRequest | null;
  /** The Worker's background Import, running or finished, or null (#948). */
  importState: FrameImportState | null;
  /** Bumped when the View import report Command asks the Shelf to open the report. */
  importReportRequest: number;
  /** Which tab the Shelf page shows (#964). */
  shelfTab: ShelfTab;
  /** Reading Stats: undefined until the Worker sends them, null when it could not read them. */
  readingStats: FrameReadingStats | null | undefined;
  /** The Document whose stats are open, or null. */
  documentStatsId: string | null;
}

/** What the ported controls ask `entry.ts` to do. */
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
  /** Moves to a scrubber value: a page number, or a percent when Flowing. */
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
  /** Opens the font picker, or goes back to the text settings sheet (#955). */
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
  /** Adds a Bookmark at the spot on screen, or removes the one there (#958). */
  toggleBookmark(): void;
  jumpToBookmark(id: string): void;
  removeBookmark(id: string): void;
  /** Goes to a Highlight and opens its note editor (#961). */
  openHighlight(id: string): void;
  sendHighlightsToNote(): void;
  exportHighlights(): void;
  /** Shows a side panel tab; the panel stays open. */
  setSidePanel(tab: SidePanelTab): void;
  /** Puts text on the clipboard through the Worker (#957). */
  copyText(text: string): void;
  closeCustomStyle(): void;
  setCustomStyle(css: string): void;
  revertCustomStyle(): void;
  submitPassword(value: string): void;
  /** Opens the open Document's stats (#964). */
  openDocumentStats(): void;
  shelfCommand(id: FrameShelfCommandId, documentId?: string): void;
  shelfSelect(documentId: string): void;
  shelfRemove(documentId: string): void;
  /** The author changed the Shelf's view, sort, filters, or search. */
  shelfViewChange(settings: ShelfViewSettings): void;
  /** The author made, renamed, deleted, or filed into a Collection (#946). */
  shelfCollection(message: FrameShelfCollectionMessage): void;
  /** The author applied collision choices or changed the folder Collection option (#949). */
  shelfImport(message: FrameShelfImportMessage): void;
}

/** The small bridge `entry.ts` hands the app: its state in, its actions out. */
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

/** The ported chrome's current state and the actions it fires. */
function useChrome(): ChromeValue {
  const value = useContext(ChromeContext);
  if (value === null) throw new Error("Reader chrome drawn outside its provider");
  return value;
}

/** The Frame's drawn root: its data attributes are the appearance it shows. */
export function FrameRoot({ children }: { children?: ComponentChildren }) {
  const appearance = useContext(AppearanceContext);
  const motion = useReducedMotion() ? "reduce" : "no-preference";
  const { colorScheme, eink } = appearance;

  // The Frame's chrome includes portals drawn outside this wrapper, so the
  // attributes also go on the Frame document's root, where every descendant
  // and any selector on the root can see them. The cleanup puts back whatever
  // the document carried before this root wrote its values.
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

/** The search bar: the query, the status line, and the Find engine's controls. */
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

/** The side panel's tabs, in drawn order. */
const SIDE_TABS: readonly SidePanelTab[] = ["contents", "bookmarks", "highlights"];

/**
 * The side panel (#958): Contents, Bookmarks and Highlights tabs over the tree the
 * Contents engine draws into and the Bookmarks list. Narrow, it is a sheet
 * with a title row and Done.
 */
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

/** The Missing and error surface. */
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

/** The password prompt: the Open button and Enter send it, never a form. */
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

/** Holds the appearance and the chrome state, and redraws when either changes. */
/** The open Document as a Shelf row, for a Document the Shelf does not list (#964). */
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
  // A layout effect subscribes during mount, before any port message can
  // arrive: an ordinary effect lands on the next frame, and an `open` that
  // finished first would be lost.
  useLayoutEffect(() => subscribe(setCurrent), [subscribe]);
  const [chrome, setChrome] = useState<ChromeState>(() => bridge.current());
  useLayoutEffect(() => bridge.subscribe(setChrome), [bridge]);

  const contentsToggleRef = useRef<HTMLButtonElement>(null);
  const findToggleRef = useRef<HTMLButtonElement>(null);

  // A surface closing returns focus to its toolbar toggle. The request carries
  // a token so a repeated close fires again, and a silent reset sends none.
  // A layout effect, not an effect: Preact 11 defers effects through a timer,
  // and a focus return that lands late steals focus from a surface the author
  // just opened (the legacy wiring focused the button synchronously).
  const focusRequest = chrome.surfaces.focus;
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const toggle =
      focusRequest.target === "contents" ? contentsToggleRef.current : findToggleRef.current;
    // With the bars hidden their toolbar is inert and its toggle cannot take
    // focus; the page takes it, or focus stays on the closed surface's hidden
    // field and every reading key is lost (#961).
    if (toggle && !toggle.closest("[inert]")) toggle.focus();
    else document.getElementById("viewer")?.focus();
  }, [focusRequest]);

  // The surfaces live where the legacy markup held them: the bar between the
  // toolbar and `#body`, the panel inside `#body` beside the stage.
  const searchRoot = document.getElementById("search-root");
  const contentsRoot = document.getElementById("contents-root");
  // The Shelf fills `#body` above the reading surface, the way the markup the
  // Worker once drew in the host did.
  const shelfRoot = document.getElementById("shelf-root");
  // The message and password prompt live in `#viewer`, beside the stage the
  // legacy wiring draws; portals keep them in that same place and order.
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
          {/* Page turns are announced here, whether or not the status bar shows. */}
          <span id="page-indicator" class="kit-visually-hidden" aria-live="polite">
            {chrome.view === "document" ? chrome.pageIndicator : ""}
          </span>
        </FrameRoot>
        {statusRoot ? createPortal(<StatusBar state={chrome} />, statusRoot) : null}
        {chrome.view === "document" && chrome.reading.bookmarkHere !== null ? (
          // The ribbon the artboard draws at the page's top edge while a Bookmark is here.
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
          source={chrome.reading.codeViewSource}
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

/** Mounts the Preact app into `root` (the Frame's `#app-root`). */
export function mountApp(
  root: HTMLElement,
  appearance: Appearance,
  subscribe: AppearanceSubscription,
  bridge: FrameBridge
) {
  render(<App appearance={appearance} subscribe={subscribe} bridge={bridge} />, root);
}

/**
 * Unmounts the app from `root`, so every effect it ran (the Shelf's document
 * key listener among them) is torn down with the Frame.
 */
export function unmountApp(root: HTMLElement) {
  render(null, root);
}
