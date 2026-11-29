/** @jsxImportSource preact */
/*
 * The Highlights tab of the side panel (#961), as drawn in "Highlights list":
 * color filters, the count, the Highlights grouped by chapter in Document
 * order, and Send to Note and Export Markdown. `entry.ts` owns the list; a
 * row jumps to its Highlight and opens the note editor there, which edits
 * or deletes it.
 */

import { useState } from "preact/hooks";
import type { HighlightGroup } from "./highlights-export";
import { HIGHLIGHT_COLORS, highlightSwatch } from "./highlights";
import { Button, Chip, Icon } from "./kit";
import { fill } from "./shelf-query";
import type { HighlightColor } from "./types";

export interface HighlightsLabels {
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
  colorYellow: string;
  colorGreen: string;
  colorBlue: string;
  colorPink: string;
  colorPurple: string;
}

export interface HighlightsPanelProps {
  /** The open Document's Highlights by chapter; null when they could not be read. */
  groups: HighlightGroup[] | null;
  labels: HighlightsLabels;
  onOpen(id: string): void;
  onSendToNote(): void;
  onExport(): void;
}

function colorName(labels: HighlightsLabels, color: HighlightColor): string {
  const names: Record<HighlightColor, string> = {
    yellow: labels.colorYellow,
    green: labels.colorGreen,
    blue: labels.colorBlue,
    pink: labels.colorPink,
    purple: labels.colorPurple,
  };
  return names[color];
}

export function HighlightsPanel(props: HighlightsPanelProps) {
  const { groups, labels } = props;
  const [only, setOnly] = useState<HighlightColor | null>(null);
  const all = groups ?? [];
  const total = all.reduce((sum, group) => sum + group.items.length, 0);
  const shown = all
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => only === null || item.highlight.color === only),
    }))
    .filter((group) => group.items.length > 0);
  const items = shown.flatMap((group) => group.items);
  const notes = items.filter((item) => item.highlight.note !== "").length;

  let body = null;
  if (groups === null) {
    body = (
      <p class="bookmarks__state" role="alert">
        {labels.highlightsError}
      </p>
    );
  } else if (total === 0) {
    body = <p class="bookmarks__state">{labels.highlightsEmpty}</p>;
  } else if (items.length === 0) {
    body = (
      <p class="bookmarks__state">
        {fill(labels.highlightsNoMatch, { color: colorName(labels, only ?? "yellow") })}
      </p>
    );
  } else {
    body = (
      <>
        <p class="bookmarks__count">
          {fill(items.length === 1 ? labels.highlightsCountOne : labels.highlightsCountOther, {
            count: items.length,
            notes,
          })}
        </p>
        {shown.map((group, index) => (
          <section
            key={`${index}-${group.title}`}
            aria-label={group.title === "" ? undefined : group.title}
          >
            {group.title === "" ? null : <h3 class="highlights__chapter">{group.title}</h3>}
            <ul class="highlights__list">
              {group.items.map(({ highlight, spot }) => (
                <li key={highlight.id} class="highlights__item">
                  <button
                    type="button"
                    class="highlights__jump"
                    onClick={() => props.onOpen(highlight.id)}
                  >
                    <span
                      class="highlights__dot"
                      aria-hidden="true"
                      style={{ background: highlightSwatch(highlight.color) }}
                    />
                    <span class="highlights__text">
                      <span class="highlights__quote">{highlight.text}</span>
                      {highlight.note === "" ? null : (
                        <span class="highlights__note">
                          <Icon name="note" />
                          {highlight.note}
                        </span>
                      )}
                    </span>
                    {spot === "" ? null : <span class="highlights__spot">{spot}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  }

  return (
    <div
      id="highlights-panel"
      role="tabpanel"
      aria-labelledby="side-tab-highlights"
      class="bookmarks highlights"
    >
      {total === 0 ? null : (
        <div role="group" aria-label={labels.highlightsFilter} class="highlights__filters">
          <Chip pressed={only === null} onPressedChange={() => setOnly(null)}>
            {labels.highlightsAll}
          </Chip>
          {HIGHLIGHT_COLORS.map((color) => (
            <Chip
              key={color}
              pressed={only === color}
              onPressedChange={(pressed) => setOnly(pressed ? color : null)}
            >
              <span
                class="highlights__dot"
                aria-hidden="true"
                style={{ background: highlightSwatch(color) }}
              />
              {colorName(labels, color)}
            </Chip>
          ))}
        </div>
      )}
      <div class="highlights__body">{body}</div>
      {total === 0 ? null : (
        <div class="highlights__actions">
          <Button variant="primary" onClick={props.onSendToNote}>
            <Icon name="note" />
            {labels.highlightsSendToNote}
          </Button>
          <Button onClick={props.onExport}>
            <Icon name="export" />
            {labels.highlightsExport}
          </Button>
        </div>
      )}
    </div>
  );
}
