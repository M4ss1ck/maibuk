import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_CANVAS_AREA_PX,
  MAX_CANVAS_SIDE_PX,
  MAX_EXPORT_DPI,
  MIN_EXPORT_DPI,
  clampCoverDpi,
  coverExportSize,
  coverExportSvg,
  exportCover,
  maxCoverDpi,
} from "@/features/covers/export-v2";
import { dataUrlToBytes } from "@/features/covers/export";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { CoverMeasure } from "@/features/covers/scene/svg";
import type { CoverLabel, CoverPicture, CoverSceneV2 } from "@/features/covers/scene/v2";

const { mockRasterizeCoverSvg } = vi.hoisted(() => ({ mockRasterizeCoverSvg: vi.fn() }));
vi.mock("@/features/covers/scene/svg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/covers/scene/svg")>();
  return { ...actual, rasterizeCoverSvg: mockRasterizeCoverSvg };
});

const doc: CoverDoc = {
  width: 1800,
  height: 2700,
  dpi: 300,
  bleed: 0,
  safeMargin: 0,
  presetId: "6x9",
};

const pictureDataUrl = "data:image/png;base64,AAAA";
// A valid 1x1 PNG, so pdf-lib can embed the rasterizer's stand-in output.
const pngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+Rkh1AAAAAElFTkSuQmCC";
const pngBytes = dataUrlToBytes(pngDataUrl);

const title: CoverLabel = {
  id: "title",
  name: "Title",
  opacity: 1,
  locked: false,
  hidden: false,
  kind: "label",
  x: 10,
  y: 20,
  width: 400,
  height: 60,
  rotation: 0,
  text: "Hello",
  font: "Georgia",
  size: 40,
  weight: "normal",
  italic: false,
  align: "left",
  letterSpacing: 0,
  lineHeight: 1.2,
  sizing: "fixed",
  bend: 0,
  fill: { type: "solid", color: "#ffffff" },
};

const visiblePicture: CoverPicture = {
  id: "picture",
  name: "Picture",
  opacity: 1,
  locked: false,
  hidden: false,
  kind: "picture",
  x: 0,
  y: 0,
  width: 900,
  height: 900,
  rotation: 0,
  image: "pic",
};

function scene(overrides: Partial<CoverSceneV2> = {}): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: { ...doc },
    background: { type: "solid", color: "#111111" },
    images: { pic: pictureDataUrl },
    layers: [title, visiblePicture, { ...visiblePicture, id: "hidden", hidden: true }],
    ...overrides,
  };
}

const measure: CoverMeasure = (label) => (line) => line.length * label.size * 0.5;

describe("DPI limits", () => {
  it("clamps a request into the export range and rounds it", () => {
    expect(MIN_EXPORT_DPI).toBe(72);
    expect(MAX_EXPORT_DPI).toBe(1200);
    expect(clampCoverDpi(doc, 10)).toBe(MIN_EXPORT_DPI);
    expect(clampCoverDpi(doc, 5000)).toBe(MAX_EXPORT_DPI);
    expect(clampCoverDpi(doc, 300.6)).toBe(301);
    expect(clampCoverDpi(doc, 299.4)).toBe(299);
  });

  it("reads an empty DPI field (NaN) as the lowest DPI", () => {
    expect(clampCoverDpi(doc, Number.NaN)).toBe(MIN_EXPORT_DPI);
  });

  it("caps a huge document so the next DPI breaks a canvas limit", () => {
    const huge: CoverDoc = { ...doc, width: 100_000, height: 100_000, dpi: 72 };
    const max = maxCoverDpi(huge);
    const atMax = coverExportSize(huge, max);
    expect(atMax.widthPx).toBeLessThanOrEqual(MAX_CANVAS_SIDE_PX);
    expect(atMax.heightPx).toBeLessThanOrEqual(MAX_CANVAS_SIDE_PX);
    expect(atMax.widthPx * atMax.heightPx).toBeLessThanOrEqual(MAX_CANVAS_AREA_PX);
    expect(max).toBeLessThanOrEqual(MAX_EXPORT_DPI);

    const over = coverExportSize(huge, max + 1);
    expect(
      over.widthPx > MAX_CANVAS_SIDE_PX ||
        over.heightPx > MAX_CANVAS_SIDE_PX ||
        over.widthPx * over.heightPx > MAX_CANVAS_AREA_PX
    ).toBe(true);
  });
});

describe("coverExportSize()", () => {
  it("scales the document pixels with the target DPI", () => {
    expect(coverExportSize(doc, 300)).toEqual({ widthPx: 1800, heightPx: 2700 });
    expect(coverExportSize(doc, 600)).toEqual({ widthPx: 3600, heightPx: 5400 });
    expect(coverExportSize(doc, 150)).toEqual({ widthPx: 900, heightPx: 1350 });
  });
});

describe("coverExportSvg()", () => {
  it("embeds the scene pictures and font fallbacks but not hidden layers", () => {
    const svg = coverExportSvg(scene(), measure);
    expect(svg).toContain(pictureDataUrl);
    expect(svg).toContain("'Georgia', serif");
    expect(svg).not.toContain('data-layer-id="hidden"');
  });
});

describe("exportCover()", () => {
  beforeEach(() => {
    mockRasterizeCoverSvg.mockReset().mockResolvedValue(pngDataUrl);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns UTF-8 SVG bytes without rasterizing", async () => {
    const result = await exportCover(scene(), { format: "svg", dpi: 600 }, measure);
    expect(new TextDecoder().decode(result.bytes)).toContain("'Georgia', serif");
    expect(result.mimeType).toBe("image/svg+xml");
    expect(result.ext).toBe("svg");
    expect(mockRasterizeCoverSvg).not.toHaveBeenCalled();
  });

  it("rasterizes a PNG at the DPI-derived size", async () => {
    const result = await exportCover(scene(), { format: "png", dpi: 600 }, measure);
    expect(mockRasterizeCoverSvg).toHaveBeenCalledWith(
      expect.stringContaining("'Georgia', serif"),
      3600,
      5400,
      { type: "image/png" }
    );
    expect(result.mimeType).toBe("image/png");
    expect(result.ext).toBe("png");
    expect(Array.from(result.bytes)).toEqual(Array.from(pngBytes));
  });

  it("rasterizes a JPEG at 0.92 quality", async () => {
    const result = await exportCover(scene(), { format: "jpeg", dpi: 300 }, measure);
    expect(mockRasterizeCoverSvg).toHaveBeenCalledWith(expect.any(String), 1800, 2700, {
      type: "image/jpeg",
      quality: 0.92,
    });
    expect(result.mimeType).toBe("image/jpeg");
    expect(result.ext).toBe("jpg");
  });

  it("clamps the requested DPI before sizing the raster", async () => {
    await exportCover(scene(), { format: "png", dpi: 5000 }, measure);
    expect(mockRasterizeCoverSvg).toHaveBeenCalledWith(expect.any(String), 7200, 10800, {
      type: "image/png",
    });
  });

  it("embeds the full-bleed PNG in a one-page PDF sized in points", async () => {
    const embedPng = vi.spyOn(PDFDocument.prototype, "embedPng");
    const result = await exportCover(scene(), { format: "pdf", dpi: 600 }, measure);

    expect(mockRasterizeCoverSvg).toHaveBeenCalledWith(expect.any(String), 3600, 5400, {
      type: "image/png",
    });
    expect(embedPng).toHaveBeenCalledWith(pngBytes);
    expect(result.mimeType).toBe("application/pdf");
    expect(result.ext).toBe("pdf");

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPages()[0].getSize()).toEqual({ width: 432, height: 648 });
  });
});
