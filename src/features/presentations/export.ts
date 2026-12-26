import { zipSync } from "fflate";
import {
  type DesignMeasure,
  designSceneSvg,
  rasterizeDesignSvg,
} from "@/features/design/scene/svg";
import { buildSteps, revealAt } from "@/features/presentations/builds";
import { dataUrlToBytes, pxToPoints } from "@/features/design/units";
import type { PresentationDoc, Slide } from "@/features/presentations/types";

export type PresentationExportFormat = "pdf" | "png";

export interface PresentationExport {
  bytes: Uint8Array;
  mimeType: string;
  ext: "pdf" | "png" | "zip";
}

async function slidePng(slide: Slide, step: number, measure: DesignMeasure): Promise<Uint8Array> {
  const { width, height } = slide.scene.doc;
  return dataUrlToBytes(
    await rasterizeDesignSvg(
      designSceneSvg(slide.scene, measure, { reveal: revealAt(slide, step) }),
      width,
      height
    )
  );
}

interface Page {
  slide: Slide;
  step: number;
  name: string;
}

function pagesOf(doc: PresentationDoc, perClick: boolean): Page[] {
  const padded = (value: number, count: number) =>
    String(value).padStart(Math.max(2, String(count).length), "0");
  return doc.slides.flatMap((slide, index) => {
    const name = `slide-${padded(index + 1, doc.slides.length)}`;
    const steps = buildSteps(slide);
    if (!perClick) return [{ slide, step: steps.length, name }];
    const changes = steps.flatMap((step, at) =>
      step.some(({ build }) => build.phase !== "play") ? [at + 1] : []
    );
    return [0, ...changes].map((step, click) => ({
      slide,
      step,
      name: `${name}-${padded(click + 1, changes.length + 1)}`,
    }));
  });
}

export async function exportPresentation(
  doc: PresentationDoc,
  format: PresentationExportFormat,
  measure: DesignMeasure,
  { perClick = false } = {}
): Promise<PresentationExport> {
  const pictures: Uint8Array[] = [];
  const pages = pagesOf(doc, perClick);
  for (const { slide, step } of pages) pictures.push(await slidePng(slide, step, measure));

  if (format === "png") {
    if (pictures.length === 1) return { bytes: pictures[0], mimeType: "image/png", ext: "png" };
    const entries = Object.fromEntries(
      pictures.map((bytes, index) => [`${pages[index].name}.png`, bytes])
    );
    return { bytes: zipSync(entries, { level: 0 }), mimeType: "application/zip", ext: "zip" };
  }

  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const [index, bytes] of pictures.entries()) {
    const { width, height, dpi } = pages[index].slide.scene.doc;
    const size: [number, number] = [pxToPoints(width, dpi), pxToPoints(height, dpi)];
    const page = pdf.addPage(size);
    page.drawImage(await pdf.embedPng(bytes), { x: 0, y: 0, width: size[0], height: size[1] });
  }
  return { bytes: await pdf.save(), mimeType: "application/pdf", ext: "pdf" };
}
