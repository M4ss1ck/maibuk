/** @jsxImportSource preact */
/* The selection menu and the Highlight note editor (#959). The menu floats
   over the selected text in the Reading Theme's colors: a row of color
   swatches, then Note, Look up, Copy, and Find in Document. The note editor quotes the
   Highlight and edits its color and note; Narrow draws it as a sheet, Wide as
   a dialog. `entry.ts` owns the selection, the Highlights, and their storage. */

import { createPortal } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { HIGHLIGHT_COLORS, highlightFill, highlightSwatch } from "./highlights";
import { Button, Dialog, Icon, Sheet, useLayer } from "./kit";
import { fill } from "./shelf-query";
import type { Highlight, HighlightColor } from "./types";
import { useLayoutMode } from "./use-layout-mode";

/** Where the selection sits on screen, and whether a key press opened the menu. */
export interface SelectionMenuState {
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** Opened from the keyboard: focus moves onto the first swatch. */
  keyboard: boolean;
  /** The highest the menu may reach: below the Find bar or the top bar when shown. */
  ceiling: number;
}

/** The Highlight the note editor shows; `draft` has not been stored yet. */
export interface HighlightEditorState {
  highlight: Highlight;
  draft: boolean;
}

const COLOR_LABEL: Record<HighlightColor, Exclude<keyof ChromeLabels, "stats">> = {
  yellow: "colorYellow",
  green: "colorGreen",
  blue: "colorBlue",
  pink: "colorPink",
  purple: "colorPurple",
};

/** The menu's height, as drawn: the swatch row and the action row. */
const MENU_HEIGHT = 112;
const GAP = 10;

interface SelectionMenuProps {
  state: SelectionMenuState | null;
  labels: ChromeLabels;
  onHighlight: (color: HighlightColor) => void;
  onNote: () => void;
  onLookUp: () => void;
  onCopy: () => void;
  onFind: () => void;
  onClose: () => void;
}

export function SelectionMenu(props: SelectionMenuProps) {
  const { mode } = useLayoutMode();
  const { state, labels } = props;
  const { ref } = useLayer({
    active: state !== null,
    modal: false,
    onEscape: props.onClose,
    focusFirstControl: state?.keyboard ?? false,
  });
  if (state === null) return null;
  // Above the selection, as drawn, or below it when the top edge or a bar is too near.
  const above = state.top - MENU_HEIGHT - GAP >= state.ceiling;
  const top = above ? state.top - MENU_HEIGHT - GAP : state.bottom + GAP;
  const width = window.innerWidth;
  const style =
    mode === "narrow"
      ? { top: `${top}px`, left: "16px", right: "16px" }
      : {
          top: `${top}px`,
          left: `${Math.min(Math.max(8, (state.left + state.right) / 2 - 180), width - 368)}px`,
          width: "360px",
        };

  /** Arrow keys, Home, and End move through the menu's buttons, as a toolbar's do. */
  function onKeyDown(event: KeyboardEvent) {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>("button") ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const last = buttons.length - 1;
    const moves: Record<string, number> = {
      ArrowRight: at >= last ? 0 : at + 1,
      ArrowLeft: at <= 0 ? last : at - 1,
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  }

  return createPortal(
    <div
      ref={ref}
      class={`selection-menu${above ? "" : " selection-menu--below"}`}
      role="toolbar"
      aria-label={labels.selectionMenu}
      style={style}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would draw a border and legend the artboard does not have. */}
      <div class="selection-menu__colors" role="group" aria-label={labels.highlightGroup}>
        {HIGHLIGHT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            class="selection-menu__swatch"
            aria-label={fill(labels.highlightWith, {
              color: labels[COLOR_LABEL[color]].toLocaleLowerCase(),
            })}
            style={{ background: highlightSwatch(color) }}
            onClick={() => props.onHighlight(color)}
          />
        ))}
      </div>
      <div class="selection-menu__actions">
        <button type="button" class="selection-menu__action" onClick={props.onNote}>
          <Icon name="note" />
          {labels.selectionNote}
        </button>
        <button type="button" class="selection-menu__action" onClick={props.onLookUp}>
          <Icon name="lookup" />
          {labels.selectionLookUp}
        </button>
        <button type="button" class="selection-menu__action" onClick={props.onCopy}>
          <Icon name="copy" />
          {labels.selectionCopy}
        </button>
        <button type="button" class="selection-menu__action" onClick={props.onFind}>
          <Icon name="search" />
          {labels.selectionFind}
        </button>
      </div>
      <span class="selection-menu__arrow" aria-hidden="true" />
    </div>,
    document.body
  );
}

interface HighlightEditorProps {
  state: HighlightEditorState | null;
  labels: ChromeLabels;
  onSave: (color: HighlightColor, note: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function HighlightEditor(props: HighlightEditorProps) {
  const { mode } = useLayoutMode();
  const { state, labels } = props;
  const [color, setColor] = useState<HighlightColor>("yellow");
  const [note, setNote] = useState("");
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const id = state?.highlight.id ?? "";
  // Each Highlight the editor opens on starts from its stored color and note.
  useLayoutEffect(() => {
    if (!state) return;
    setColor(state.highlight.color);
    setNote(state.highlight.note);
  }, [id, state === null]);
  const open = state !== null;
  if (!state) return null;
  const highlight = state.highlight;

  /** The color radio group: arrows move and choose, one tab stop. */
  function onRadioKey(event: KeyboardEvent) {
    const at = HIGHLIGHT_COLORS.indexOf(color);
    const last = HIGHLIGHT_COLORS.length - 1;
    const moves: Record<string, number> = {
      ArrowRight: at >= last ? 0 : at + 1,
      ArrowDown: at >= last ? 0 : at + 1,
      ArrowLeft: at <= 0 ? last : at - 1,
      ArrowUp: at <= 0 ? last : at - 1,
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setColor(HIGHLIGHT_COLORS[next]);
    radios.current[next]?.focus();
  }

  const body = (
    <div class="highlight-editor">
      {mode === "narrow" ? (
        <div class="highlight-editor__head">
          <p class="highlight-editor__title" aria-hidden="true">
            {labels.highlightTitle}
          </p>
          <span class="highlight-editor__where">{highlight.where}</span>
        </div>
      ) : highlight.where !== "" ? (
        <p class="highlight-editor__where">{highlight.where}</p>
      ) : null}
      <blockquote class="highlight-editor__quote" style={{ background: highlightFill(color) }}>
        {highlight.text}
      </blockquote>
      <p id={`hl-color-${id}`} class="highlight-editor__label">
        {labels.highlightColor}
      </p>
      <div
        class="highlight-editor__colors"
        role="radiogroup"
        aria-labelledby={`hl-color-${id}`}
        onKeyDown={onRadioKey}
      >
        {HIGHLIGHT_COLORS.map((choice, index) => (
          // biome-ignore lint/a11y/useSemanticElements: a Frame owns its roving radio group (ADR 0021), as Sort by does.
          <button
            key={choice}
            ref={(element) => {
              radios.current[index] = element;
            }}
            type="button"
            role="radio"
            class="highlight-editor__swatch"
            aria-checked={choice === color ? "true" : "false"}
            aria-label={labels[COLOR_LABEL[choice]]}
            tabIndex={choice === color ? 0 : -1}
            style={{ background: highlightSwatch(choice) }}
            onClick={() => setColor(choice)}
          >
            {choice === color ? <Icon name="check" /> : null}
          </button>
        ))}
      </div>
      <label for={`hl-note-${id}`} class="highlight-editor__label">
        {labels.highlightNote}
      </label>
      <textarea
        id={`hl-note-${id}`}
        class="highlight-editor__note"
        rows={4}
        value={note}
        onInput={(event) => setNote((event.currentTarget as HTMLTextAreaElement).value)}
      />
    </div>
  );
  const actions = (
    <div class="highlight-editor__actions">
      <Button variant="destructive" onClick={props.onDelete}>
        <Icon name="trash" />
        {labels.highlightDelete}
      </Button>
      <span class="highlight-editor__spacer" />
      <Button onClick={props.onClose}>{labels.highlightCancel}</Button>
      <Button variant="primary" onClick={() => props.onSave(color, note)}>
        {labels.highlightSave}
      </Button>
    </div>
  );
  return mode === "narrow" ? (
    <Sheet
      open={open}
      onClose={props.onClose}
      title={labels.highlightTitle}
      titleHidden
      footer={actions}
      class="highlight-editor-sheet"
    >
      {body}
    </Sheet>
  ) : (
    <Dialog
      open={open}
      onClose={props.onClose}
      title={labels.highlightTitle}
      actions={actions}
      class="highlight-editor-dialog"
    >
      {body}
    </Dialog>
  );
}
