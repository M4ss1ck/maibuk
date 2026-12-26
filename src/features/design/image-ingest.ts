import { encodeCanvasImage, type EncodedCanvasImage } from "@/features/canvas/encodeCanvasImage";
import { isAnimatedImage } from "@/lib/animated-image";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import type { DesignScene } from "@/features/design/scene/model";

export function designImageCap(doc: DesignDoc): number {
  return Math.round(Math.max(doc.width, doc.height));
}

export async function ingestDesignImage(source: Blob, doc: DesignDoc): Promise<EncodedCanvasImage> {
  const animated = isAnimatedImage(new Uint8Array(await source.arrayBuffer()));
  return encodeCanvasImage(source, {
    keepOriginal: animated,
    maxEdge: designImageCap(doc),
    passthroughUnderCap: true,
  });
}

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

export function pruneImages(scene: DesignScene): DesignScene {
  const refs = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.kind === "picture") refs.add(layer.image);
    if (layer.kind === "media" && layer.poster !== null) refs.add(layer.poster);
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
