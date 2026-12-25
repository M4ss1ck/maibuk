import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignMeasure } from "@/features/design/scene/svg";
import { exportPresentation } from "@/features/presentations/export";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { slideNames } from "@/test/unit/features/presentations/support";

const mockRasterize = vi.hoisted(() => vi.fn());

vi.mock("@/features/design/scene/svg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/design/scene/svg")>()),
  rasterizeDesignSvg: mockRasterize,
}));

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const measure: DesignMeasure = () => (line) => line.length * 10;

const slide = (body: string) =>
  createSlide("titleBody", "paper", "16:9", slideNames, { title: "T", body });

describe("Presentation export", () => {
  beforeEach(() => {
    mockRasterize.mockReset();
    mockRasterize.mockResolvedValue(PIXEL);
  });

  it("writes a PDF with one page per Slide", async () => {
    const doc = createPresentationDoc("paper", "16:9", [slide("a"), slide("b"), slide("c")]);

    const result = await exportPresentation(doc, "pdf", measure);

    expect(result.ext).toBe("pdf");
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(3);
    const { width, height } = pdf.getPage(0).getSize();
    expect(width / height).toBeCloseTo(16 / 9);
  });

  it("zips one numbered PNG per Slide", async () => {
    const doc = createPresentationDoc("paper", "16:9", [slide("a"), slide("b")]);

    const result = await exportPresentation(doc, "png", measure);

    expect(result.ext).toBe("zip");
    expect(Object.keys(unzipSync(result.bytes))).toEqual(["slide-01.png", "slide-02.png"]);
  });

  it("writes a single Slide as a plain PNG", async () => {
    const doc = createPresentationDoc("paper", "16:9", [slide("a")]);

    const result = await exportPresentation(doc, "png", measure);

    expect(result).toMatchObject({ ext: "png", mimeType: "image/png" });
  });

  it("shows every Build in the exported picture", async () => {
    const built = slide("first\nsecond");
    built.builds = [
      { layerId: built.scene.layers[built.scene.layers.length - 1].id, effect: "appear" },
    ] as typeof built.builds;
    const doc = createPresentationDoc("paper", "16:9", [built]);

    await exportPresentation(doc, "png", measure);

    expect(mockRasterize.mock.calls[0][0]).toContain("second");
  });
});
