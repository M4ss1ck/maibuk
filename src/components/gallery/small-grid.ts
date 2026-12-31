export type SmallGalleryId = "books" | "canvas" | "presentations";

const SMALL_GRID_CLASS: Record<SmallGalleryId, string> = {
  books:
    "grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-5 @max-[700px]:grid-cols-3 @max-[700px]:gap-3.5",
  canvas:
    "grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3.5 @max-[700px]:grid-cols-2 @max-[700px]:gap-3.5",
  presentations:
    "grid grid-cols-[repeat(auto-fill,minmax(164px,1fr))] gap-5 @max-[700px]:grid-cols-2 @max-[700px]:gap-3.5",
};

export function smallGridClass(gallery: SmallGalleryId): string {
  return SMALL_GRID_CLASS[gallery];
}
