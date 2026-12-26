import { encodeCanvasImage, type EncodedCanvasImage } from "@/features/canvas/encodeCanvasImage";
import { isAnimatedImage } from "@/lib/animated-image";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import type { DesignScene } from "@/features/design/scene/model";

export function designImageCap(doc: DesignDoc): number {
  return Math.round(Math.max(doc.width, doc.height));
}

export async function ingestDesignImage(
  source: Blob,
  doc: DesignDoc,
  keepAnimated: boolean
): Promise<EncodedCanvasImage> {
  const animated = keepAnimated && isAnimatedImage(new Uint8Array(await source.arrayBuffer()));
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

export function imageRefs(scene: DesignScene): string[] {
  const refs = scene.layers.flatMap((layer) => {
    if (layer.kind === "picture") return [layer.image];
    return layer.kind === "media" && layer.poster !== null ? [layer.poster] : [];
  });
  if (scene.background.type === "image") refs.push(scene.background.image);
  return refs;
}

export function pruneImages(scene: DesignScene): DesignScene {
  const refs = new Set(imageRefs(scene));
  const ids = Object.keys(scene.images);
  if (ids.every((id) => refs.has(id))) return scene;
  const images: Record<string, string> = {};
  for (const id of ids) {
    if (refs.has(id)) images[id] = scene.images[id];
  }
  return { ...scene, images };
}
