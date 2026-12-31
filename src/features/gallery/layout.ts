export const GALLERY_LAYOUTS = ["cards", "small", "list"] as const;

export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number];

export const GALLERY_IDS = ["books", "notes", "canvas", "presentations"] as const;

export type GalleryId = (typeof GALLERY_IDS)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isGalleryLayout(value: unknown): value is GalleryLayout {
  return GALLERY_LAYOUTS.some((layout) => layout === value);
}

function toGalleryLayout(value: unknown): GalleryLayout {
  return isGalleryLayout(value) ? value : "cards";
}

export function normalizeGalleryLayouts(value: unknown): Record<GalleryId, GalleryLayout> {
  const source = isRecord(value) ? value : {};
  return {
    books: toGalleryLayout(source.books),
    notes: toGalleryLayout(source.notes),
    canvas: toGalleryLayout(source.canvas),
    presentations: toGalleryLayout(source.presentations),
  };
}

export function stepGalleryLayout(layout: GalleryLayout, by: 1 | -1): GalleryLayout {
  const index = GALLERY_LAYOUTS.indexOf(layout);
  const next = Math.min(Math.max(index + by, 0), GALLERY_LAYOUTS.length - 1);
  return GALLERY_LAYOUTS[next];
}
