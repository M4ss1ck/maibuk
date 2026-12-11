/** @jsxImportSource preact */

import type { TargetedKeyboardEvent } from "preact";
import { useRef } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { fill } from "./shelf-query";

export type ReadingTheme = "light" | "sepia" | "dark" | "black";

export const READING_THEMES: readonly ReadingTheme[] = ["light", "sepia", "dark", "black"];

export const EINK_READING_THEMES: readonly ReadingTheme[] = ["light", "black"];

export function toReadingTheme(value: unknown): ReadingTheme {
  return READING_THEMES.includes(value as ReadingTheme) ? (value as ReadingTheme) : "light";
}

export function shownReadingTheme(stored: unknown, eink: boolean): ReadingTheme {
  const theme = toReadingTheme(stored);
  if (!eink) return theme;
  return theme === "dark" || theme === "black" ? "black" : "light";
}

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
  theme: ReadingTheme;
  eink: boolean;
  labels: ChromeLabels;
  onChange: (theme: ReadingTheme) => void;
}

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
