import type { Page } from "@playwright/test";

export interface InkBox {
  x: number;
  y: number;
  width: number;
}

export const PAPER_MAX_SUM = 300;

export async function countInkPixels(
  page: Page,
  pngBase64: string,
  boxes: readonly InkBox[],
  paperMaxSum = PAPER_MAX_SUM
): Promise<number[]> {
  return page.evaluate(
    async ({ data, regions, limit }) => {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("this page cannot draw a canvas");
      context.drawImage(bitmap, 0, 0);
      return regions.map((region) => {
        const side = Math.max(1, Math.round(region.width * bitmap.width));
        const left = Math.min(
          Math.max(0, Math.round(region.x * bitmap.width - side / 2)),
          bitmap.width - side
        );
        const top = Math.min(
          Math.max(0, Math.round(region.y * bitmap.height - side / 2)),
          bitmap.height - side
        );
        const { data: pixels } = context.getImageData(left, top, side, side);
        let ink = 0;
        for (let at = 0; at < pixels.length; at += 4) {
          if (pixels[at] + pixels[at + 1] + pixels[at + 2] <= limit) ink += 1;
        }
        return ink;
      });
    },
    { data: pngBase64, regions: boxes, limit: paperMaxSum }
  );
}

export async function inkBands(
  page: Page,
  pngBase64: string,
  paperMaxSum = PAPER_MAX_SUM
): Promise<[number, number][]> {
  return page.evaluate(
    async ({ data, limit }) => {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("this page cannot draw a canvas");
      context.drawImage(bitmap, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const bands: [number, number][] = [];
      let start = -1;
      for (let row = 0; row < bitmap.height; row += 1) {
        let inked = false;
        for (let column = 0; column < bitmap.width && !inked; column += 1) {
          const at = (row * bitmap.width + column) * 4;
          inked = pixels[at] + pixels[at + 1] + pixels[at + 2] <= limit;
        }
        if (inked && start === -1) start = row;
        if (!inked && start !== -1) {
          bands.push([start, row - 1]);
          start = -1;
        }
      }
      if (start !== -1) bands.push([start, bitmap.height - 1]);
      return bands;
    },
    { data: pngBase64, limit: paperMaxSum }
  );
}
