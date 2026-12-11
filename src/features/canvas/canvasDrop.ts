import { encodeCanvasImage, type EncodedCanvasImage } from "@/features/canvas/encodeCanvasImage";
import { fitCanvasImageSize } from "@/features/canvas/imageEncoding";
import type { CanvasNode, CanvasPosition } from "@/features/canvas/types";

export const CANVAS_DROP_CASCADE = 24;

const IMAGE_MIME_BY_EXTENSION = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["svg", "image/svg+xml"],
  ["bmp", "image/bmp"],
  ["avif", "image/avif"],
]);

export async function droppedImageNodes(
  files: File[],
  at: CanvasPosition,
  encode: (source: string | Blob) => Promise<EncodedCanvasImage> = encodeCanvasImage
): Promise<{ nodes: CanvasNode[]; skipped: number }> {
  const nodes: CanvasNode[] = [];
  let skipped = 0;

  for (const file of files) {
    let encoded: EncodedCanvasImage;
    try {
      encoded = await encode(file);
    } catch {
      skipped += 1;
      continue;
    }
    nodes.push({
      id: crypto.randomUUID(),
      kind: "image",
      src: encoded.src,
      ...fitCanvasImageSize(encoded.width, encoded.height),
      fileName: file.name || undefined,
      position: {
        x: at.x + nodes.length * CANVAS_DROP_CASCADE,
        y: at.y + nodes.length * CANVAS_DROP_CASCADE,
      },
    });
  }

  return { nodes, skipped };
}

export function imageMimeFromPath(path: string): string {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return IMAGE_MIME_BY_EXTENSION.get(extension) ?? "application/octet-stream";
}
