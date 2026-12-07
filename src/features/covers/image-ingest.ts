import { encodeCanvasImage, type EncodedCanvasImage } from "@/features/canvas/encodeCanvasImage";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { CoverSceneV2 } from "@/features/covers/scene/v2";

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

/** Drops pool entries no Picture Layer or image Background still points at, before a save. */
export function pruneImages(scene: CoverSceneV2): CoverSceneV2 {
  const refs = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.kind === "picture") refs.add(layer.image);
  }
  if (scene.background.type === "image") refs.add(scene.background.image);
  const ids = Object.keys(scene.images);
  if (ids.every((id) => refs.has(id))) return scene;
  const images: Record<string, string> = {};
  for (const id of ids) {
    if (refs.has(id)) images[id] = scene.images[id];
  }
  return { ...scene, images };
}
