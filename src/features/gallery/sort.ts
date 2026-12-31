import type { SortDirection, SortState } from "@/features/data-table";

export const GALLERY_SORT_FIELDS = [
  "title",
  "date",
  "words",
  "status",
  "book",
  "slides",
  "nodes",
  "edges",
  "size",
] as const;

export type GallerySortField = (typeof GALLERY_SORT_FIELDS)[number];
export type GallerySort = "opened-desc" | `${GallerySortField}-${SortDirection}`;

export const BOOKS_SORTS = [
  "opened-desc",
  "title-asc",
  "title-desc",
  "date-desc",
  "date-asc",
  "words-desc",
  "words-asc",
  "status-asc",
  "status-desc",
] as const satisfies readonly GallerySort[];

export const NOTES_SORTS = [
  "title-asc",
  "title-desc",
  "date-desc",
  "date-asc",
  "book-asc",
  "book-desc",
] as const satisfies readonly GallerySort[];

export const CANVAS_SORTS = [
  "title-asc",
  "title-desc",
  "date-desc",
  "date-asc",
  "nodes-desc",
  "nodes-asc",
  "edges-desc",
  "edges-asc",
  "size-desc",
  "size-asc",
] as const satisfies readonly GallerySort[];

export const PRESENTATIONS_SORTS = [
  "title-asc",
  "title-desc",
  "date-desc",
  "date-asc",
  "slides-desc",
  "slides-asc",
  "book-asc",
  "book-desc",
] as const satisfies readonly GallerySort[];

export type BooksSort = (typeof BOOKS_SORTS)[number];
export type NotesGallerySort = (typeof NOTES_SORTS)[number];
export type CanvasSort = (typeof CANVAS_SORTS)[number];
export type PresentationsSort = (typeof PRESENTATIONS_SORTS)[number];

export function normalizeGallerySort<S extends GallerySort>(
  value: unknown,
  sorts: readonly S[],
  fallback: S
): S {
  return sorts.find((sort) => sort === value) ?? fallback;
}

export function gallerySortState(sort: GallerySort): SortState {
  for (const columnId of GALLERY_SORT_FIELDS) {
    if (sort === `${columnId}-asc`) return [{ columnId, direction: "asc" }];
    if (sort === `${columnId}-desc`) return [{ columnId, direction: "desc" }];
  }
  return [];
}

export function gallerySortFromState<S extends GallerySort>(
  state: SortState,
  sorts: readonly S[]
): S | undefined {
  const entry = state[0];
  if (entry === undefined) return undefined;
  return sorts.find((sort) => sort === `${entry.columnId}-${entry.direction}`);
}

export interface GallerySortReader<T> {
  language: string;
  read: Partial<Record<GallerySortField, (item: T) => string | number | null>>;
  isPinned?: (item: T) => boolean;
  byDefault?: (a: T, b: T) => number;
}

function compareValues(
  a: string | number | null,
  b: string | number | null,
  sign: number,
  collator: Intl.Collator
): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? sign : -sign;
  if (typeof a === "string" && typeof b === "string") {
    if (a === "" || b === "") return a === b ? 0 : a === "" ? -1 : 1;
    return collator.compare(a, b) * sign;
  }
  return (Number(a) - Number(b)) * sign;
}

export function sortGallery<T>(
  items: readonly T[],
  sort: GallerySort,
  { language, read, isPinned, byDefault }: GallerySortReader<T>
): T[] {
  const entry = gallerySortState(sort)[0];
  const field = GALLERY_SORT_FIELDS.find((candidate) => candidate === entry?.columnId);
  const readValue = field === undefined ? undefined : read[field];
  const sign = entry?.direction === "desc" ? -1 : 1;
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  return items
    .map((item) => {
      const value = readValue?.(item) ?? null;
      return {
        item,
        pinned: isPinned?.(item) ?? false,
        value: typeof value === "string" ? value.trim() : value,
      };
    })
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        compareValues(a.value, b.value, sign, collator) ||
        (byDefault?.(a.item, b.item) ?? 0)
    )
    .map(({ item }) => item);
}
