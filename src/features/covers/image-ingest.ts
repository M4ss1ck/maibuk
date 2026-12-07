import { encodeCanvasImage, type EncodedCanvasImage } from "@/features/canvas/encodeCanvasImage";
import type { CoverDoc } from "@/features/covers/scene/schema";

/** Longest edge, in doc px, a Cover Picture may keep. */
export function coverImageCap(doc: CoverDoc): number {
  return Math.round(Math.max(doc.width, doc.height));
}

/** Encodes a Cover Image for a Cover, capped at the Cover's own size. */
export function ingestCoverImage(source: Blob, doc: CoverDoc): Promise<EncodedCanvasImage> {
  return encodeCanvasImage(source, {
    maxEdge: coverImageCap(doc),
    passthroughUnderCap: true,
  });
}

/** Adds a data URL to the picture pool, reusing an id when the URL is already there. */
export function addToImagePool(
  images: Record<string, string>,
  src: string,
  makeId: () => string
): { images: Record<string, string>; id: string } {
  const existing = Object.entries(images).find(([, value]) => value === src);
  if (existing) return { images, id: existing[0] };
  const id = makeId();
  return { images: { ...images, [id]: src }, id };
}
