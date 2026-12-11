import type {
  FrameCollection,
  FrameShelfEntry,
  ShelfCoverSize,
  ShelfSort,
  ShelfViewSettings,
} from "./types";

export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : ""
  );
}

export interface FoldedText {
  folded: string;
  map: number[];
}

export function fold(text: string): FoldedText {
  let folded = "";
  const map: number[] = [];
  let index = 0;
  for (const char of text) {
    const piece = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    for (let unit = 0; unit < piece.length; unit += 1) {
      map.push(index);
    }
    folded += piece;
    index += char.length;
  }
  map[folded.length] = text.length;
  return { folded, map };
}

export function searchTokens(search: string): string[] {
  return fold(search)
    .folded.split(/\s+/)
    .filter((token) => token.length > 0);
}

export function matchesSearch(
  entry: Pick<FrameShelfEntry, "title" | "author">,
  search: string
): boolean {
  const tokens = searchTokens(search);
  if (tokens.length === 0) return true;
  const haystack = fold(`${entry.title} ${entry.author}`).folded;
  return tokens.every((token) => haystack.includes(token));
}

export function matchRanges(text: string, search: string): Array<[number, number]> {
  const tokens = searchTokens(search);
  if (tokens.length === 0) return [];
  const { folded, map } = fold(text);
  const found: Array<[number, number]> = [];
  for (const token of tokens) {
    let from = folded.indexOf(token);
    while (from !== -1) {
      const last = from + token.length - 1;
      const start = map[from];
      const lastStart = map[last];
      const codePoint = text.codePointAt(lastStart) ?? 0;
      const end = lastStart + (codePoint > 0xffff ? 2 : 1);
      found.push([start, end]);
      from = folded.indexOf(token, from + 1);
    }
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const range of found) {
    const previous = merged[merged.length - 1];
    if (previous && range[0] <= previous[1]) {
      previous[1] = Math.max(previous[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  return merged;
}

export function activeCollection(
  settings: Pick<ShelfViewSettings, "collection">,
  collections: readonly FrameCollection[]
): FrameCollection | null {
  if (settings.collection === null) return null;
  return collections.find((collection) => collection.id === settings.collection) ?? null;
}

export function filterShelf<T extends FrameShelfEntry>(
  entries: readonly T[],
  settings: Pick<ShelfViewSettings, "formats" | "statuses" | "search" | "collection">,
  collections: readonly FrameCollection[] = []
): T[] {
  const collection = activeCollection(settings, collections);
  return entries.filter(
    (entry) =>
      (settings.formats.length === 0 || settings.formats.includes(entry.format)) &&
      (settings.statuses.length === 0 || settings.statuses.includes(entry.status)) &&
      (collection === null || (entry.collections ?? []).includes(collection.id)) &&
      matchesSearch(entry, settings.search)
  );
}

export function collectionCounts(
  entries: readonly Pick<FrameShelfEntry, "collections">[],
  collections: readonly FrameCollection[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const collection of collections) counts.set(collection.id, 0);
  for (const entry of entries) {
    for (const id of new Set(entry.collections ?? [])) {
      const count = counts.get(id);
      if (count !== undefined) counts.set(id, count + 1);
    }
  }
  return counts;
}

const collators = new Map<string, Intl.Collator>();

function collatorFor(language: string): Intl.Collator {
  const cached = collators.get(language);
  if (cached) return cached;
  const options: Intl.CollatorOptions = { sensitivity: "base", numeric: true };
  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(language, options);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    collator = new Intl.Collator(undefined, options);
  }
  collators.set(language, collator);
  return collator;
}

function compareNumbers(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortShelf<T extends FrameShelfEntry>(
  entries: readonly T[],
  sort: ShelfSort,
  descending: boolean,
  language: string
): T[] {
  const collator = collatorFor(language);
  const direction = descending ? -1 : 1;

  const keyed = (a: T, b: T): number => {
    switch (sort) {
      case "recent":
        return compareNumbers(a.lastReadAt, b.lastReadAt) * direction;
      case "progress":
        return compareNumbers(a.progress, b.progress) * direction;
      case "added":
        return compareNumbers(a.addedAt, b.addedAt) * direction;
      case "title":
        return collator.compare(a.title, b.title) * direction;
      case "author": {
        const aBlank = a.author === "";
        const bBlank = b.author === "";
        if (aBlank !== bBlank) return aBlank ? 1 : -1;
        return collator.compare(a.author, b.author) * direction;
      }
    }
  };

  return [...entries].sort((a, b) => {
    const primary = keyed(a, b);
    if (primary !== 0) return primary;
    const byTitle = collator.compare(a.title, b.title);
    if (byTitle !== 0) return byTitle;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function queryShelf<T extends FrameShelfEntry>(
  entries: readonly T[],
  settings: ShelfViewSettings,
  language: string,
  collections: readonly FrameCollection[] = []
): T[] {
  return sortShelf(
    filterShelf(entries, settings, collections),
    settings.sort,
    settings.descending,
    language
  );
}

export function hasActiveFilters(
  settings: Pick<ShelfViewSettings, "formats" | "statuses" | "search" | "collection">,
  collections: readonly FrameCollection[] = []
): boolean {
  return (
    settings.formats.length > 0 ||
    settings.statuses.length > 0 ||
    searchTokens(settings.search).length > 0 ||
    activeCollection(settings, collections) !== null
  );
}

export const COVER_WIDTHS: Readonly<Record<ShelfCoverSize, number>> = {
  small: 88,
  medium: 128,
  large: 176,
};

export function gridColumns(wide: boolean, width: number, coverSize: ShelfCoverSize): number {
  const cover = COVER_WIDTHS[coverSize];
  if (!wide) {
    return Math.max(1, Math.round((width - 32) / cover));
  }
  return Math.max(1, Math.floor((width - 48 + 24) / (cover + 24)));
}
