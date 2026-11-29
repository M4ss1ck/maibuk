/** @jsxImportSource preact */
/* The font picker (#955): the page of the text settings sheet that picks the
   Publisher font, a bundled font, a system font, or one the author imported.
   Imported fonts stay on this device through their File Grants; a Document set
   to one that is gone reads in the Publisher font. `entry.ts` owns the list,
   the import, and the bytes. */

import { useLayoutEffect, useRef } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { BUNDLED_FONTS, fontFamilyFor } from "./fonts";
import { Icon } from "./kit";
import { fill } from "./shelf-query";
import type { FrameFont } from "./types";

/** What the text settings sheet hands its font page. */
export interface FontPickerState {
  picker: boolean;
  list: FrameFont[];
  importState: "idle" | "running" | "error";
  fallback: boolean;
  /** The family the book's styles set, when they name one. */
  publisher: string | null;
  onPicker: (open: boolean) => void;
  onImport: () => void;
  onRemove: (id: string) => void;
}

interface FontPickerProps {
  fonts: FontPickerState;
  /** The font picked in the scope shown. */
  font: string;
  /** "All Documents" or "This Document", drawn beside the title. */
  scopeLabel: string;
  title: string;
  /** Draws the "Font" heading; a Wide Dialog draws its own title instead. */
  heading: boolean;
  labels: ChromeLabels;
  onPick: (font: string) => void;
}

/** One font option: a radio, the font's name drawn in it, and a note under it. */
function FontOption(props: {
  value: string;
  checked: boolean;
  name: string;
  note: string;
  family: string | null;
  onPick: (font: string) => void;
}) {
  return (
    <label class="font-picker__option">
      <input
        type="radio"
        name="reader-font"
        value={props.value}
        checked={props.checked}
        data-autofocus={props.checked ? "" : undefined}
        onChange={() => props.onPick(props.value)}
      />
      <span class="font-picker__text">
        <span
          class="font-picker__name"
          style={props.family ? { fontFamily: props.family } : undefined}
        >
          {props.name}
        </span>
        <span class="font-picker__note">{props.note}</span>
      </span>
    </label>
  );
}

/** The font page's header and list, drawn inside the text settings Sheet or Dialog. */
export function FontPicker(props: FontPickerProps) {
  const { labels, fonts } = props;
  const list = useRef<HTMLDivElement>(null);
  // The picked font's radio takes focus as the page opens, so the arrows move the choice.
  useLayoutEffect(() => {
    const checked = list.current?.querySelector<HTMLInputElement>("input:checked");
    checked?.focus();
  }, []);
  const picked = fonts.fallback ? "publisher" : props.font;
  const publisherNote =
    fonts.publisher && props.title
      ? fill(labels.fontPublisherNamed, { font: fonts.publisher, title: props.title })
      : labels.fontPublisherNote;
  const option = (value: string, name: string, note: string) => (
    <FontOption
      value={value}
      checked={picked === value}
      name={name}
      note={note}
      family={fontFamilyFor(value)}
      onPick={props.onPick}
    />
  );
  return (
    <div class="font-picker">
      <div class="font-picker__header">
        <button
          type="button"
          class="font-picker__icon"
          aria-label={labels.fontBack}
          onClick={() => fonts.onPicker(false)}
        >
          <Icon name="back" />
        </button>
        {props.heading ? (
          <h2 class="font-picker__title">{labels.textFont}</h2>
        ) : (
          <span class="font-picker__title" />
        )}
        <span class="font-picker__scope">{props.scopeLabel}</span>
      </div>
      <div class="font-picker__list" role="radiogroup" aria-label={labels.textFont} ref={list}>
        <p class="font-picker__label">{labels.textPublisher}</p>
        <FontOption
          value="publisher"
          checked={picked === "publisher"}
          name={labels.fontPublisher}
          note={publisherNote}
          family={fonts.publisher ? `"${fonts.publisher}", serif` : null}
          onPick={props.onPick}
        />
        <p class="font-picker__label">{labels.fontBundled}</p>
        {BUNDLED_FONTS.map((font) => option(font.id, font.name, labels[font.note]))}
        <p class="font-picker__label">{labels.fontSystem}</p>
        {option("system-serif", labels.fontSystemSerif, labels.fontSystemSerifNote)}
        {option("system-sans", labels.fontSystemSans, labels.fontSystemSansNote)}
        <p class="font-picker__label">{labels.fontYours}</p>
        {fonts.list.map((font) => (
          <div class="font-picker__user" key={font.id}>
            {option(
              `user:${font.id}`,
              font.name,
              fill(labels.fontFile, {
                file: font.fileName,
                size: String(Math.max(1, Math.round(font.size / 1024))),
              })
            )}
            <button
              type="button"
              class="font-picker__icon"
              aria-label={fill(labels.fontRemove, { font: font.name })}
              onClick={() => fonts.onRemove(font.id)}
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
        <div class="font-picker__import">
          <button
            type="button"
            class="font-picker__import-button"
            disabled={fonts.importState === "running"}
            onClick={fonts.onImport}
          >
            <Icon name="import" />
            {fonts.importState === "running" ? labels.fontImporting : labels.fontImport}
          </button>
          {fonts.importState === "error" ? (
            <p class="font-picker__error" role="alert">
              {labels.fontImportError}
            </p>
          ) : null}
          <p class="font-picker__hint">{labels.fontImportNote}</p>
        </div>
        <div class="font-picker__fallback">
          <Icon name="alert" />
          <span>{labels.fontFallback}</span>
        </div>
      </div>
    </div>
  );
}
