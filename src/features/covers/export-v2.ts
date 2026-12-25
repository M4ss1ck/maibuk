import { dataUrlToBytes, pxToPoints } from "@/features/design/units";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import {
  type DesignMeasure,
  designSceneSvg,
  rasterizeDesignSvg,
} from "@/features/design/scene/svg";
import type { DesignScene } from "@/features/design/scene/model";

export const MIN_EXPORT_DPI = 72;
export const MAX_EXPORT_DPI = 1200;

export const MAX_CANVAS_SIDE_PX = 16_384;
export const MAX_CANVAS_AREA_PX = 268_435_456;

export type CoverExportFormat = "png" | "jpeg" | "pdf" | "svg";

export function coverExportSize(
  doc: DesignDoc,
  dpi: number
): { widthPx: number; heightPx: number } {
  return {
    widthPx: Math.round((doc.width * dpi) / doc.dpi),
    heightPx: Math.round((doc.height * dpi) / doc.dpi),
  };
}

export function maxCoverDpi(doc: DesignDoc): number {
  const widthIn = doc.width / doc.dpi;
  const heightIn = doc.height / doc.dpi;
  const limit = Math.min(
    MAX_CANVAS_SIDE_PX / widthIn,
    MAX_CANVAS_SIDE_PX / heightIn,
    Math.sqrt(MAX_CANVAS_AREA_PX / (widthIn * heightIn))
  );
  return Math.min(MAX_EXPORT_DPI, Math.max(1, Math.floor(limit)));
}

export function clampCoverDpi(doc: DesignDoc, dpi: number): number {
  if (Number.isNaN(dpi)) return MIN_EXPORT_DPI;
  return Math.min(Math.max(Math.round(dpi), MIN_EXPORT_DPI), maxCoverDpi(doc));
}

export function coverExportSvg(scene: DesignScene, measure: DesignMeasure): string {
  return designSceneSvg(scene, measure);
}

export async function exportCover(
  scene: DesignScene,
  opts: { format: CoverExportFormat; dpi: number },
  measure: DesignMeasure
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
    const dataUrl = await rasterizeDesignSvg(svg, size.widthPx, size.heightPx, options);
    return {
      bytes: dataUrlToBytes(dataUrl),
      mimeType: opts.format === "png" ? "image/png" : "image/jpeg",
      ext: opts.format === "png" ? "png" : "jpg",
    };
  }

  const { PDFDocument } = await import("pdf-lib");
  const pngDataUrl = await rasterizeDesignSvg(svg, size.widthPx, size.heightPx, {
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
