/** @jsxImportSource preact */
/* The reading view's chrome (#950): the one-line status bar under the page, and
   the top and bottom bars a center tap, Enter, M, or a hovering mouse brings up.
   The bars stay mounted while hidden, inert and out of the accessibility tree,
   so they can slide and fade both ways. `entry.ts` owns their state; this file
   only draws it and calls back through the actions. */

import type { RefObject } from "preact";
import { useRef, useState } from "preact/hooks";
import type {
  ChromeActions,
  ChromeLabels,
  ChromeState,
  ReadingProgress,
  ReadingState,
} from "./app";
import { IconButton, Menu, type MenuItem, Popover, Sheet } from "./kit";
import { ReadingThemeControl } from "./reading-theme";
import { fill } from "./shelf-query";
import { tapZoneName } from "./tap-zones";
import { useLayoutMode } from "./use-layout-mode";

/** The progress line: "p. 3 of 812", or a percent in a Flowing view. */
function progressText(labels: ChromeLabels, progress: ReadingProgress): string {
  return progress.kind === "page"
    ? fill(labels.statusPage, { page: progress.page, count: progress.count })
    : fill(labels.statusPercent, { percent: progress.percent });
}

/** The chapter a fraction of the Document falls in, or null before the first. */
function chapterAt(reading: ReadingState, fraction: number): string | null {
  let title: string | null = null;
  for (const chapter of reading.chapters) {
    if (chapter.fraction <= fraction + 1e-9) title = chapter.title;
  }
  return title;
}

/** The status bar: the chapter (or the Document's title) and the progress. */
export function StatusBar({ state }: { state: ChromeState }) {
  const { reading, labels } = state;
  if (state.view !== "document" || !reading.statusBar || reading.progress === null) return null;
  return (
    // The hidden page indicator announces page turns; this line stays quiet.
    <div class="reading-status" role="status" aria-live="off" aria-label={labels.readingStatus}>
      <span class="reading-status__chapter">{reading.chapter ?? reading.title}</span>
      <span class="reading-status__progress">
        {progressText(labels, reading.progress)}
        {reading.timeLeft
          ? ` · ${fill(
              reading.timeLeft.scope === "chapter"
                ? labels.statusChapterLeft
                : labels.statusBookLeft,
              { minutes: reading.timeLeft.minutes }
            )}`
          : ""}
      </span>
    </div>
  );
}

interface ScrubberProps {
  reading: ReadingState;
  labels: ChromeLabels;
  progress: ReadingProgress;
  draft: number | null;
  onDraft: (value: number | null) => void;
  onSeek: (value: number) => void;
}

/** The progress scrubber: a native range with chapter ticks behind it. */
function Scrubber({ reading, labels, progress, draft, onDraft, onSeek }: ScrubberProps) {
  const paged = progress.kind === "page";
  const min = paged ? 1 : 0;
  const max = paged ? Math.max(1, progress.count) : 100;
  const value = draft ?? (paged ? progress.page : progress.percent);
  const fraction = paged ? (value - 1) / Math.max(1, progress.count) : value / 100;
  const chapter = chapterAt(reading, fraction);
  const position = paged
    ? fill(labels.scrubberPage, { page: value, count: progress.count })
    : fill(labels.statusPercent, { percent: value });
  const valueText = chapter === null ? position : fill(labels.withChapter, { position, chapter });

  // The keys move the Reading Position directly, one page (or percent) at a
  // time, a tenth with Page Up and Down, and to either end with Home and End.
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as const;
    const big = Math.max(1, Math.round((max - min) / 10));
    let next: number | null = null;
    if (event.key in step) next = value + step[event.key as keyof typeof step];
    else if (event.key === "PageUp") next = value + big;
    else if (event.key === "PageDown") next = value - big;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    onDraft(null);
    onSeek(Math.min(max, Math.max(min, next)));
  };

  return (
    <div class="reading-scrubber">
      <div class="reading-scrubber__ticks" aria-hidden="true">
        {reading.chapters.map((tick, index) => (
          <span
            key={`${tick.title}-${tick.fraction}`}
            class={`reading-scrubber__tick${index === 0 ? " reading-scrubber__tick--first" : ""}`}
            style={{ left: `${Math.round(tick.fraction * 10000) / 100}%` }}
          />
        ))}
      </div>
      <input
        class="reading-scrubber__input"
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-label={labels.scrubber}
        aria-valuetext={valueText}
        onKeyDown={onKeyDown}
        onInput={(event) => onDraft(Number(event.currentTarget.value))}
        onChange={(event) => {
          // Read first: the Frame renders synchronously, so clearing the draft
          // puts the shown position back into the input at once.
          const next = Number(event.currentTarget.value);
          onDraft(null);
          onSeek(next);
        }}
      />
    </div>
  );
}

/** The More reading options rows: zoom or text size, fit, layout, status bar. */
function moreItems(state: ChromeState): MenuItem[] {
  const { labels, toolbar, reading } = state;
  const items: MenuItem[] = toolbar.flowing
    ? [
        { id: "decreaseFontSize", label: labels.decreaseFontSize, icon: "minus" },
        { id: "increaseFontSize", label: labels.increaseFontSize, icon: "plus" },
      ]
    : [
        { id: "zoomOut", label: labels.zoomOut, icon: "minus" },
        { id: "zoomIn", label: labels.zoomIn, icon: "plus", detail: state.zoomLevel },
        {
          id: "fitWidth",
          label: labels.fitWidth,
          checked: toolbar.fitWidthPressed,
          groupStart: true,
        },
        { id: "fitPage", label: labels.fitPage, checked: toolbar.fitPagePressed },
      ];
  if (toolbar.pdf) {
    items.push({
      id: "continuous",
      label: labels.continuousScroll,
      checked: toolbar.layoutPressed,
    });
  }
  items.push(
    {
      id: "tapZones",
      label: labels.tapZoneLayout,
      icon: "tap",
      detail: tapZoneName(reading.tapZones, labels),
      groupStart: true,
    },
    { id: "statusBar", label: labels.statusBar, checked: reading.statusBar },
    {
      id: "documentStats",
      label: labels.stats.documentStats ?? "",
      icon: "stats",
      groupStart: true,
    }
  );
  if (toolbar.flowing && reading.reflowable) {
    items.push({ id: "codeView", label: labels.codeView, icon: "code", groupStart: true });
  }
  return items;
}

/** Runs one More reading options row. */
function runMoreItem(id: string, actions: ChromeActions) {
  const run: Record<string, () => void> = {
    decreaseFontSize: actions.zoomOut,
    increaseFontSize: actions.zoomIn,
    zoomOut: actions.zoomOut,
    zoomIn: actions.zoomIn,
    fitWidth: actions.fitWidth,
    fitPage: actions.fitPage,
    continuous: actions.toggleContinuous,
    statusBar: actions.toggleStatusBar,
    tapZones: actions.openTapZones,
    codeView: actions.openCodeView,
    documentStats: actions.openDocumentStats,
  };
  run[id]?.();
}

interface ReadingBarsProps {
  state: ChromeState;
  actions: ChromeActions;
  contentsToggleRef: RefObject<HTMLButtonElement | null>;
  findToggleRef: RefObject<HTMLButtonElement | null>;
}

/** The top bar and the bottom bar, drawn for the Frame's layout mode. */
export function ReadingBars({
  state,
  actions,
  contentsToggleRef,
  findToggleRef,
}: ReadingBarsProps) {
  const { labels, toolbar, reading } = state;
  const { mode } = useLayoutMode();
  const wide = mode === "wide";
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const shown = state.view === "document" && reading.bars;
  const hiddenProps = shown ? {} : { inert: true, "aria-hidden": "true" as const };
  const chapter = reading.chapter ?? "";

  const fullscreen = toolbar.fullscreenAvailable ? (
    <IconButton
      id="fullscreen-toggle"
      label={toolbar.fullscreen ? labels.exitFullScreen : labels.fullScreen}
      icon="fullscreen"
      aria-pressed={toolbar.fullscreen}
      onClick={actions.toggleFullscreen}
    />
  ) : null;
  const contents = (
    <IconButton
      id="contents-toggle"
      label={wide ? labels.sidePanelToggle : labels.contents}
      icon="contents"
      aria-controls="contents"
      aria-expanded={state.surfaces.contentsOpen}
      buttonRef={contentsToggleRef}
      onClick={actions.toggleContents}
    />
  );
  const closeMenu = () => setMenuOpen(false);
  const menu = (
    <Menu
      open
      inline
      onClose={closeMenu}
      label={labels.moreOptions}
      items={moreItems(state)}
      // The Menu closes itself after a plain row; a check box row stays open.
      onSelect={(id) => runMoreItem(id, actions)}
    />
  );
  const progress = reading.progress;
  const metaProgress =
    progress === null
      ? ""
      : draft === null
        ? progressText(labels, progress)
        : progressText(
            labels,
            progress.kind === "page"
              ? { ...progress, page: draft }
              : { kind: "percent", percent: draft }
          );
  const metaChapter =
    draft === null || progress === null
      ? chapter
      : (chapterAt(
          reading,
          progress.kind === "page" ? (draft - 1) / Math.max(1, progress.count) : draft / 100
        ) ?? "");

  // The Shelf draws its own header; the reading bars belong to a Document.
  if (state.view !== "document") return null;
  return (
    <>
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the artboard names this header "Reading toolbar"; in the Frame body it is the banner landmark, which takes a label. */}
      <header
        class={`reading-bar reading-bar--top${wide ? " reading-bar--wide" : ""}`}
        aria-label={labels.readingToolbar}
        data-shown={String(shown)}
        {...hiddenProps}
      >
        <IconButton id="back" label={labels.back} icon="back" onClick={actions.back} />
        {wide ? contents : null}
        <div class="reading-bar__title">
          {wide ? (
            <>
              <span class="reading-bar__name">{reading.title}</span>
              <span class="reading-bar__detail">
                {reading.author !== "" && chapter !== ""
                  ? fill(labels.titleDetail, { author: reading.author, chapter })
                  : reading.author || chapter}
              </span>
            </>
          ) : (
            <>
              <p class="reading-bar__name">{reading.title}</p>
              <p class="reading-bar__detail">{chapter}</p>
            </>
          )}
        </div>
        {wide ? null : contents}
        <IconButton
          id="find-toggle"
          label={labels.find}
          icon="search"
          buttonRef={findToggleRef}
          onClick={actions.openFind}
        />
        <IconButton
          id="bookmark-toggle"
          label={reading.bookmarkHere === null ? labels.bookmarkAdd : labels.bookmarkRemove}
          title={labels.bookmarkTitle}
          icon="bookmark"
          aria-pressed={reading.bookmarkHere !== null}
          disabled={reading.bookmarks === null}
          onClick={actions.toggleBookmark}
        />
        {wide ? fullscreen : null}
        <IconButton
          id="reading-more"
          label={labels.moreOptions}
          icon="moreV"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          buttonRef={moreRef}
          onClick={() => setMenuOpen((open) => !open)}
        />
      </header>
      <section
        class="reading-bar reading-bar--bottom"
        aria-label={labels.readingControls}
        data-shown={String(shown)}
        {...hiddenProps}
      >
        <div class="reading-bar__scrub">
          <IconButton
            label={labels.previousChapter}
            icon="back"
            disabled={!reading.previousChapter}
            onClick={actions.previousChapter}
          />
          {progress === null ? (
            <span class="reading-scrubber" />
          ) : (
            <Scrubber
              reading={reading}
              labels={labels}
              progress={progress}
              draft={draft}
              onDraft={setDraft}
              onSeek={actions.seek}
            />
          )}
          <IconButton
            label={labels.nextChapter}
            icon="fwd"
            disabled={!reading.nextChapter}
            onClick={actions.nextChapter}
          />
        </div>
        <div class="reading-bar__meta">
          <span>{metaProgress}</span>
          <span>{metaChapter}</span>
        </div>
        <div class="reading-bar__controls">
          <ReadingThemeControl
            theme={reading.readingTheme}
            eink={reading.eink}
            labels={labels}
            onChange={actions.setReadingTheme}
          />
          <span class="reading-bar__spacer" />
          <button
            type="button"
            id="text-settings-toggle"
            class="reading-bar__text-settings"
            aria-label={labels.textSettings}
            aria-haspopup="dialog"
            onClick={actions.openTextSettings}
          >
            <span aria-hidden="true">Aa</span>
          </button>
          {wide ? null : fullscreen}
        </div>
      </section>
      {menuOpen && shown ? (
        wide ? (
          <Popover open onClose={closeMenu} triggerRef={moreRef} label={labels.moreOptions}>
            {menu}
          </Popover>
        ) : (
          <Sheet open onClose={closeMenu} title={labels.moreOptions} titleHidden>
            {menu}
          </Sheet>
        )
      ) : null}
    </>
  );
}
