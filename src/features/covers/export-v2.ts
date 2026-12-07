// Cover export core for the SVG designer (scene v2). The DPI and canvas guards
// are copied from the Maps export so a Cover raster stays inside what a browser
// can encode; this module imports nothing from a Plugin.

import { dataUrlToBytes, pxToPoints } from "@/features/covers/export";
import type { CoverDoc } from "@/features/covers/scene/schema";
import { type CoverMeasure, coverSceneSvg, rasterizeCoverSvg } from "@/features/covers/scene/svg";
import type { CoverSceneV2 } from "@/features/covers/scene/v2";

/** The DPI range an export offers, whatever a canvas could take. */
export const MIN_EXPORT_DPI = 72;
export const MAX_EXPORT_DPI = 1200;

/** The largest canvas side and area a browser encodes, in pixels. */
export const MAX_CANVAS_SIDE_PX = 16_384;
export const MAX_CANVAS_AREA_PX = 268_435_456;

export type CoverExportFormat = "png" | "jpeg" | "pdf" | "svg";

/** The pixel size a Cover takes at a target DPI. */
export function coverExportSize(doc: CoverDoc, dpi: number): { widthPx: number; heightPx: number } {
  return {
    widthPx: Math.round((doc.width * dpi) / doc.dpi),
    heightPx: Math.round((doc.height * dpi) / doc.dpi),
  };
}

/** The largest whole DPI whose raster stays inside both canvas guards. */
export function maxCoverDpi(doc: CoverDoc): number {
  const widthIn = doc.width / doc.dpi;
  const heightIn = doc.height / doc.dpi;
  const limit = Math.min(
    MAX_CANVAS_SIDE_PX / widthIn,
    MAX_CANVAS_SIDE_PX / heightIn,
    Math.sqrt(MAX_CANVAS_AREA_PX / (widthIn * heightIn))
  );
  return Math.min(MAX_EXPORT_DPI, Math.max(1, Math.floor(limit)));
}

/** A requested DPI rounded and kept inside the exportable range; an empty field (NaN) is the lowest. */
export function clampCoverDpi(doc: CoverDoc, dpi: number): number {
  if (Number.isNaN(dpi)) return MIN_EXPORT_DPI;
  return Math.min(Math.max(Math.round(dpi), MIN_EXPORT_DPI), maxCoverDpi(doc));
}

/** One standalone SVG: pictures travel as data URLs and hidden Layers are absent. */
export function coverExportSvg(scene: CoverSceneV2, measure: CoverMeasure): string {
  return coverSceneSvg(scene, measure);
}

/** The bytes, media type, and extension one export format writes. */
export async function exportCover(
  scene: CoverSceneV2,
  opts: { format: CoverExportFormat; dpi: number },
  measure: CoverMeasure
): Promise<{ bytes: Uint8Array; mimeType: string; ext: string }> {
  const dpi = clampCoverDpi(scene.doc, opts.dpi);
  const size = coverExportSize(scene.doc, dpi);
  const svg = coverExportSvg(scene, measure);

  if (opts.format === "svg") {
    return { bytes: new TextEncoder().encode(svg), mimeType: "image/svg+xml", ext: "svg" };
  }

  if (opts.format === "png" || opts.format === "jpeg") {
    const options =
      opts.format === "jpeg"
        ? { type: "image/jpeg" as const, quality: 0.92 }
        : { type: "image/png" as const };
    const dataUrl = await rasterizeCoverSvg(svg, size.widthPx, size.heightPx, options);
    return {
      bytes: dataUrlToBytes(dataUrl),
      mimeType: opts.format === "png" ? "image/png" : "image/jpeg",
      ext: opts.format === "png" ? "png" : "jpg",
    };
  }

  const { PDFDocument } = await import("pdf-lib");
  const pngDataUrl = await rasterizeCoverSvg(svg, size.widthPx, size.heightPx, {
    type: "image/png",
  });
  const pngBytes = dataUrlToBytes(pngDataUrl);

  const pdf = await PDFDocument.create();
  const widthPt = pxToPoints(scene.doc.width, scene.doc.dpi);
  const heightPt = pxToPoints(scene.doc.height, scene.doc.dpi);
  const page = pdf.addPage([widthPt, heightPt]);
  const png = await pdf.embedPng(pngBytes);
  page.drawImage(png, { x: 0, y: 0, width: widthPt, height: heightPt });

  return { bytes: await pdf.save(), mimeType: "application/pdf", ext: "pdf" };
}
