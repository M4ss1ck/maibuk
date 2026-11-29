/** @jsxImportSource preact */
/* Reading Themes (#953): the page palette a reflowable Document is drawn in,
   apart from Maibuk's Light or Dark. The bottom bar and the text settings sheet
   both offer it as a roving radio group; E-ink Mode offers Light and Black only
   and shows a stored Sepia as Light and a stored Dark as Black, keeping the
   stored choice for when E-ink Mode goes off. `entry.ts` owns the setting. */

import type { TargetedKeyboardEvent } from "preact";
import { useRef } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { Button, Dialog, Sheet } from "./kit";
import { fill } from "./shelf-query";
import { useLayoutMode } from "./use-layout-mode";

export type ReadingTheme = "light" | "sepia" | "dark" | "black";

export const READING_THEMES: readonly ReadingTheme[] = ["light", "sepia", "dark", "black"];

/** The two Reading Themes an E-ink panel can draw cleanly. */
export const EINK_READING_THEMES: readonly ReadingTheme[] = ["light", "black"];

/** A stored value as a Reading Theme; anything unknown is Light. */
export function toReadingTheme(value: unknown): ReadingTheme {
  return READING_THEMES.includes(value as ReadingTheme) ? (value as ReadingTheme) : "light";
}

/** The Reading Theme drawn: in E-ink Mode Sepia shows as Light and Dark as Black. */
export function shownReadingTheme(stored: unknown, eink: boolean): ReadingTheme {
  const theme = toReadingTheme(stored);
  if (!eink) return theme;
  return theme === "dark" || theme === "black" ? "black" : "light";
}

/** A Reading Theme's localized name: "Light", "Sepia", "Dark", or "Black". */
export function readingThemeName(theme: ReadingTheme, labels: ChromeLabels): string {
  const names: Record<ReadingTheme, string> = {
    light: labels.readingThemeLight,
    sepia: labels.readingThemeSepia,
    dark: labels.readingThemeDark,
    black: labels.readingThemeBlack,
  };
  return names[theme];
}

interface ReadingThemeControlProps {
  /** The stored Reading Theme. */
  theme: ReadingTheme;
  eink: boolean;
  labels: ChromeLabels;
  onChange: (theme: ReadingTheme) => void;
}

/**
 * The Reading Theme radio group: four "A" swatches in each theme's page and ink,
 * or, in E-ink Mode, a Light and a Black button with their names.
 */
export function ReadingThemeControl({ theme, eink, labels, onChange }: ReadingThemeControlProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const offered = eink ? EINK_READING_THEMES : READING_THEMES;
  const shown = shownReadingTheme(theme, eink);

  const select = (index: number) => {
    const count = offered.length;
    const next = offered[(index + count) % count] as ReadingTheme;
    onChange(next);
    buttons.current[(index + count) % count]?.focus();
  };
  const onKeyDown = (event: TargetedKeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      Home: 0,
      End: offered.length - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  return (
    <div
      role="radiogroup"
      aria-label={labels.readingTheme}
      class={`reading-themes${eink ? " reading-themes--eink" : ""}`}
    >
      {offered.map((value, index) => {
        const on = value === shown;
        const name = readingThemeName(value, labels);
        return (
          // biome-ignore lint/a11y/useSemanticElements: a Frame owns its roving radio group (ADR 0021).
          <button
            key={value}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={eink ? undefined : fill(labels.readingThemeName, { theme: name })}
            tabIndex={on ? 0 : -1}
            class="reading-theme"
            data-reading-swatch={value}
            onClick={() => select(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {eink ? (
              <>
                <span class="reading-theme__chip" aria-hidden="true" />
                {name}
              </>
            ) : (
              "A"
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TextSettingsProps extends ReadingThemeControlProps {
  open: boolean;
  onClose: () => void;
}

/**
 * The text settings sheet (a Dialog on Wide), drawn in Maibuk Light or Dark.
 * This ticket fills its Reading Theme row; #954 adds the rows below it.
 */
export function TextSettings({ open, onClose, ...control }: TextSettingsProps) {
  const { mode } = useLayoutMode();
  if (!open) return null;
  const { labels } = control;
  const body = (
    <div class="text-settings__row">
      <span class="text-settings__key">
        {labels.readingTheme}
        <span class="text-settings__note">{labels.readingThemeScope}</span>
      </span>
      <ReadingThemeControl {...control} />
    </div>
  );
  return mode === "narrow" ? (
    <Sheet
      open
      onClose={onClose}
      title={labels.textSettings}
      doneLabel={labels.done}
      class="text-settings"
    >
      {body}
    </Sheet>
  ) : (
    <Dialog
      open
      onClose={onClose}
      title={labels.textSettings}
      class="text-settings"
      actions={
        <Button variant="primary" onClick={onClose}>
          {labels.done}
        </Button>
      }
    >
      {body}
    </Dialog>
  );
}
