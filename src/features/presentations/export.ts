import { zipSync } from "fflate";
import {
  type DesignMeasure,
  designSceneSvg,
  rasterizeDesignSvg,
} from "@/features/design/scene/svg";
import { dataUrlToBytes, pxToPoints } from "@/features/design/units";
import type { PresentationDoc, Slide } from "@/features/presentations/types";

export type PresentationExportFormat = "pdf" | "png";

export interface PresentationExport {
  bytes: Uint8Array;
  mimeType: string;
  ext: "pdf" | "png" | "zip";
}

async function slidePng(slide: Slide, measure: DesignMeasure): Promise<Uint8Array> {
  const { width, height } = slide.scene.doc;
  return dataUrlToBytes(
    await rasterizeDesignSvg(designSceneSvg(slide.scene, measure), width, height)
  );
}

export async function exportPresentation(
  doc: PresentationDoc,
  format: PresentationExportFormat,
  measure: DesignMeasure
): Promise<PresentationExport> {
  const pictures: Uint8Array[] = [];
  for (const slide of doc.slides) pictures.push(await slidePng(slide, measure));

  if (format === "png") {
    if (pictures.length === 1) return { bytes: pictures[0], mimeType: "image/png", ext: "png" };
    const digits = Math.max(2, String(pictures.length).length);
    const entries = Object.fromEntries(
      pictures.map((bytes, index) => [
        `slide-${String(index + 1).padStart(digits, "0")}.png`,
        bytes,
      ])
    );
    return { bytes: zipSync(entries, { level: 0 }), mimeType: "application/zip", ext: "zip" };
  }

  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const [index, bytes] of pictures.entries()) {
    const { width, height, dpi } = doc.slides[index].scene.doc;
    const size: [number, number] = [pxToPoints(width, dpi), pxToPoints(height, dpi)];
    const page = pdf.addPage(size);
    page.drawImage(await pdf.embedPng(bytes), { x: 0, y: 0, width: size[0], height: size[1] });
  }
  return { bytes: await pdf.save(), mimeType: "application/pdf", ext: "pdf" };
}
