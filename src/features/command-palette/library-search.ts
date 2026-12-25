import {
  searchPalette,
  type PaletteIndex,
  type PalettePage,
  type PaletteResult,
  type PaletteSection,
  type PaletteTranslate,
} from "@/features/command-palette/palette-index";
import type { SearchItemKind, SearchResult } from "@/features/search/types";

export interface SearchLibraryOptions {
  index: PaletteIndex;
  query: string;
  page: PalettePage;
  recent: readonly string[];
  openBookId?: string | null;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

export function searchLibrary({
  index,
  query,
  page,
  recent,
  openBookId,
}: SearchLibraryOptions): PaletteSection[] {
  return searchPalette(index, { mode: "library", query, page, recent, openBookId });
}

export const TEXT_SEARCH_LIMIT = 50;

export const TEXT_SEARCH_DEBOUNCE_MS = 200;

export const TEXT_SEARCH_INDEX_MIN_CHARS = 3;

const PAGE_TEXT_KINDS: Record<PalettePage, readonly SearchItemKind[] | undefined> = {
  root: undefined,
  chapters: ["chapter"],
  books: ["book"],
  notes: ["note"],
  canvases: ["canvas"],
  presentations: [],
};

export function textSearchKinds(page: PalettePage): readonly SearchItemKind[] | undefined {
  return PAGE_TEXT_KINDS[page];
}

export function isTextScanQuery(query: string, regex: boolean): boolean {
  return regex || query.length < TEXT_SEARCH_INDEX_MIN_CHARS;
}

export interface BuildTextResultsOptions {
  results: readonly SearchResult[];
  bookTitles: ReadonlyMap<string, string>;
  t: PaletteTranslate;
}

export function buildTextResults({
  results,
  bookTitles,
  t,
}: BuildTextResultsOptions): PaletteResult[] {
  return results.map((result) => {
    const bookTitle =
      result.kind === "book" || result.ids.bookId == null
        ? undefined
        : bookTitles.get(result.ids.bookId);
    const kindLabel = t(`commandPalette.kinds.${result.kind}`);
    const kind = typeof kindLabel === "string" && kindLabel !== "" ? kindLabel : result.kind;
    const nameParts = [kind, result.title];
    if (bookTitle) nameParts.push(bookTitle);
    nameParts.push(result.snippet.text);
    return {
      item: {
        key: `text:${result.kind}:${result.ids.itemId}`,
        kind: result.kind,
        id: result.ids.itemId,
        label: result.title,
        terms: [],
        state: "runnable",
        detail: bookTitle,
        bookId: result.ids.bookId ?? undefined,
        snippet: {
          text: result.snippet.text,
          highlights: result.snippet.highlights,
        },
        ...(result.ids.cardId ? { cardId: result.ids.cardId } : {}),
        matchCount: result.matchCount,
        accessibleName: nameParts.join(" "),
      },
      score: 0,
      highlights: [],
    };
  });
}
