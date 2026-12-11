/** @jsxImportSource preact */

import type { TargetedKeyboardEvent } from "preact";
import { useRef } from "preact/hooks";
import { Button, Chip, Icon, IconButton, Segmented, type SegmentedOption } from "./kit";
import { fill } from "./shelf-query";
import type {
  FrameCollection,
  FrameShelfLabels,
  ShelfCoverSize,
  ShelfLayout,
  ShelfSort,
  ShelfStatus,
  ShelfViewSettings,
} from "./types";

export const SHELF_FORMATS: readonly string[] = ["pdf", "epub", "mobi", "azw3", "fb2", "cbz"];

export const SHELF_SORTS: readonly ShelfSort[] = ["recent", "title", "author", "progress", "added"];

export const SHELF_STATUSES: readonly ShelfStatus[] = ["new", "reading", "finished"];

export function defaultDescending(sort: ShelfSort): boolean {
  return sort !== "title" && sort !== "author";
}

export const DEFAULT_SHELF_VIEW: Readonly<ShelfViewSettings> = Object.freeze({
  layout: "grid",
  coverSize: "medium",
  sort: "recent",
  descending: true,
  formats: [],
  statuses: [],
  search: "",
  collection: null,
});

export function defaultShelfView(): ShelfViewSettings {
  return { ...DEFAULT_SHELF_VIEW, formats: [], statuses: [] };
}

export function clearFilters(settings: ShelfViewSettings): ShelfViewSettings {
  return { ...settings, formats: [], statuses: [], search: "", collection: null };
}

export function withSort(settings: ShelfViewSettings, sort: ShelfSort): ShelfViewSettings {
  if (settings.sort === sort) return settings;
  return { ...settings, sort, descending: defaultDescending(sort) };
}

export function toggled<T extends string>(list: readonly T[], value: T, order: readonly T[]): T[] {
  const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  return order.filter((item) => next.includes(item));
}

export function sortLabel(labels: FrameShelfLabels, sort: ShelfSort): string {
  switch (sort) {
    case "recent":
      return labels.sortRecent;
    case "title":
      return labels.sortTitle;
    case "author":
      return labels.sortAuthor;
    case "progress":
      return labels.sortProgress;
    case "added":
      return labels.sortAdded;
  }
}

export function directionLabel(
  labels: FrameShelfLabels,
  sort: ShelfSort,
  descending: boolean
): string {
  switch (sort) {
    case "title":
    case "author":
      return descending ? labels.zToA : labels.aToZ;
    case "progress":
      return descending ? labels.mostReadFirst : labels.leastReadFirst;
    default:
      return descending ? labels.newestFirst : labels.oldestFirst;
  }
}

export function sortSummary(labels: FrameShelfLabels, settings: ShelfViewSettings): string {
  if (settings.sort === "recent" && settings.descending) return labels.recentFirst;
  return fill(labels.sortSummary, {
    sort: sortLabel(labels, settings.sort),
    direction: directionLabel(labels, settings.sort, settings.descending),
  });
}

export function statusLabel(labels: FrameShelfLabels, status: ShelfStatus): string {
  switch (status) {
    case "new":
      return labels.statusNew;
    case "reading":
      return labels.statusReading;
    case "finished":
      return labels.statusFinished;
  }
}

export function layoutViewLabel(labels: FrameShelfLabels, layout: ShelfLayout): string {
  switch (layout) {
    case "grid":
      return labels.gridView;
    case "list":
      return labels.listView;
    case "compact":
      return labels.compactView;
  }
}

function layoutOptions(
  labels: FrameShelfLabels,
  iconOnly: boolean
): Array<SegmentedOption<ShelfLayout>> {
  return [
    { value: "grid", label: labels.layoutGrid, icon: "grid", iconOnly },
    { value: "list", label: labels.layoutList, icon: "list", iconOnly },
    { value: "compact", label: labels.layoutCompact, icon: "compact", iconOnly },
  ];
}

function coverOptions(
  labels: FrameShelfLabels,
  short: boolean
): Array<SegmentedOption<ShelfCoverSize>> {
  const option = (value: ShelfCoverSize, label: string, text: string) =>
    short ? { value, label, text } : { value, label };
  return [
    option("small", labels.coverSmall, labels.coverSmallShort),
    option("medium", labels.coverMedium, labels.coverMediumShort),
    option("large", labels.coverLarge, labels.coverLargeShort),
  ];
}

export interface ShelfOptionsControlProps {
  labels: FrameShelfLabels;
  settings: ShelfViewSettings;
  onChange: (settings: ShelfViewSettings) => void;
}

export function LayoutControl({
  labels,
  settings,
  onChange,
  compact = false,
}: ShelfOptionsControlProps & { compact?: boolean }) {
  return (
    <Segmented
      label={labels.layoutLabel}
      value={settings.layout}
      options={layoutOptions(labels, compact)}
      onChange={(layout) => onChange({ ...settings, layout })}
      class={compact ? "shelf-segmented" : "shelf-segmented shelf-segmented--fill"}
    />
  );
}

export function CoverSizeControl({
  labels,
  settings,
  onChange,
  compact = false,
}: ShelfOptionsControlProps & { compact?: boolean }) {
  return (
    <Segmented
      label={labels.coverSize}
      value={settings.coverSize}
      options={coverOptions(labels, compact)}
      onChange={(coverSize) => onChange({ ...settings, coverSize })}
      class={compact ? "shelf-segmented" : "shelf-segmented shelf-segmented--fill"}
    />
  );
}

export function SortOptions({ labels, settings, onChange }: ShelfOptionsControlProps) {
  const radios = useRef<Array<HTMLButtonElement | null>>([]);

  const choose = (index: number) => {
    const sort = SHELF_SORTS[(index + SHELF_SORTS.length) % SHELF_SORTS.length];
    if (sort === undefined) return;
    onChange(withSort(settings, sort));
    radios.current[SHELF_SORTS.indexOf(sort)]?.focus();
  };

  const onKeyDown = (event: TargetedKeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        event.preventDefault();
        choose(index + 1);
        return;
      case "ArrowUp":
      case "ArrowLeft":
        event.preventDefault();
        choose(index - 1);
        return;
      case "Home":
        event.preventDefault();
        choose(0);
        return;
      case "End":
        event.preventDefault();
        choose(SHELF_SORTS.length - 1);
        return;
      default:
        return;
    }
  };

  return (
    <div class="shelf-sort" role="radiogroup" aria-label={labels.sortBy}>
      {SHELF_SORTS.map((sort, index) => {
        const chosen = settings.sort === sort;
        return (
          <div key={sort} class="shelf-sort__row">
            {/* biome-ignore lint/a11y/useSemanticElements: a Frame owns its roving radio group (ADR 0021), as the kit Segmented does. */}
            <button
              ref={(node) => {
                radios.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={chosen ? 0 : -1}
              class="shelf-sort__option"
              onClick={() => choose(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span class="shelf-sort__check">{chosen ? <Icon name="check" /> : null}</span>
              {sortLabel(labels, sort)}
            </button>
            {chosen ? (
              <button
                type="button"
                class="shelf-sort__reverse"
                aria-label={fill(labels.reverseOrderValue, {
                  direction: directionLabel(labels, sort, settings.descending),
                })}
                onClick={() => onChange({ ...settings, descending: !settings.descending })}
              >
                <Icon name="sort" />
                {directionLabel(labels, sort, settings.descending)}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function StatusChips({ labels, settings, onChange }: ShelfOptionsControlProps) {
  return (
    <div class="shelf-chips shelf-chips--wrap">
      {SHELF_STATUSES.map((status) => {
        const pressed = settings.statuses.includes(status);
        return (
          <Chip
            key={status}
            pressed={pressed}
            onPressedChange={() =>
              onChange({
                ...settings,
                statuses: toggled(settings.statuses, status, SHELF_STATUSES),
              })
            }
          >
            {pressed ? <Icon name="check" /> : null}
            {statusLabel(labels, status)}
          </Chip>
        );
      })}
    </div>
  );
}

export function FormatChips({ settings, onChange }: ShelfOptionsControlProps) {
  return (
    <div class="shelf-chips shelf-chips--wrap">
      {SHELF_FORMATS.map((format) => {
        const pressed = settings.formats.includes(format);
        return (
          <Chip
            key={format}
            pressed={pressed}
            onPressedChange={() =>
              onChange({
                ...settings,
                formats: toggled(settings.formats, format, SHELF_FORMATS),
              })
            }
          >
            {pressed ? <Icon name="check" /> : null}
            {format.toUpperCase()}
          </Chip>
        );
      })}
    </div>
  );
}

function Section({ label, children }: { label: string; children: preact.ComponentChildren }) {
  return (
    <section class="shelf-options__section" aria-label={label}>
      <p class="shelf-options__label" aria-hidden="true">
        {label}
      </p>
      {children}
    </section>
  );
}

export type ShelfOptionsPart = "all" | "sort" | "filters";

export function ShelfOptions({
  labels,
  settings,
  onChange,
  part = "all",
  collection = null,
  pickerOpen = false,
  onCollectionPicker,
  onCollectionMenu,
}: ShelfOptionsControlProps & {
  part?: ShelfOptionsPart;
  collection?: FrameCollection | null;
  pickerOpen?: boolean;
  onCollectionPicker?: (anchor: HTMLElement) => void;
  onCollectionMenu?: (anchor: HTMLElement) => void;
}) {
  const all = part === "all";
  return (
    <div class="shelf-options">
      {all ? (
        <Section label={labels.layout}>
          <LayoutControl labels={labels} settings={settings} onChange={onChange} />
        </Section>
      ) : null}
      {all && settings.layout === "grid" ? (
        <Section label={labels.coverSize}>
          <CoverSizeControl labels={labels} settings={settings} onChange={onChange} />
        </Section>
      ) : null}
      {all || part === "sort" ? (
        <Section label={labels.sortBy}>
          <SortOptions labels={labels} settings={settings} onChange={onChange} />
        </Section>
      ) : null}
      {all || part === "filters" ? (
        <>
          <Section label={labels.status}>
            <StatusChips labels={labels} settings={settings} onChange={onChange} />
          </Section>
          <Section label={labels.format}>
            <FormatChips labels={labels} settings={settings} onChange={onChange} />
          </Section>
          {onCollectionPicker === undefined ? null : (
            <Section label={labels.collection}>
              <div class="shelf-options__picker-row">
                <Button
                  class="shelf-options__picker"
                  aria-haspopup="dialog"
                  aria-expanded={pickerOpen}
                  aria-label={fill(labels.collectionChip, {
                    name: collection?.name ?? labels.anyCollection,
                  })}
                  onClick={(event) => onCollectionPicker(event.currentTarget)}
                >
                  <span class="shelf-options__picker-text">
                    {collection?.name ?? labels.anyCollection}
                  </span>
                  <Icon name="down" />
                </Button>
                {collection === null || onCollectionMenu === undefined ? null : (
                  <span class="shelf-options__picker-more">
                    <IconButton
                      label={fill(labels.moreForCollection, { name: collection.name })}
                      icon="moreV"
                      onClick={(event) => onCollectionMenu(event.currentTarget)}
                    />
                  </span>
                )}
              </div>
            </Section>
          )}
        </>
      ) : null}
    </div>
  );
}
