import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignMeasure } from "@/features/design/scene/svg";
import { exportPresentation } from "@/features/presentations/export";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { build, mediaLayer, slideNames } from "@/test/unit/features/presentations/support";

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

  const talk = () => {
    const built = slide("alpha\nbeta");
    const [title, body] = built.scene.layers;
    built.builds = [
      build(body.id, "fade", { byItem: true }),
      build(title.id, "fade", { phase: "exit" }),
    ];
    return createPresentationDoc("paper", "16:9", [built, slide("plain")]);
  };

  const visible = () =>
    mockRasterize.mock.calls.map(([svg]) => {
      const shown = String(svg).replace(
        /<(g|text|tspan)[^>]*visibility="hidden"[^>]*>.*?<\/\1>/gs,
        ""
      );
      return [">T", "alpha", "beta", "plain"].filter((text) => shown.includes(text));
    });

  it("shows each Slide after its last click", async () => {
    await exportPresentation(talk(), "png", measure);

    expect(visible()).toEqual([
      ["alpha", "beta"],
      [">T", "plain"],
    ]);
  });

  it("writes one page per click only when asked", async () => {
    const result = await exportPresentation(talk(), "png", measure, { perClick: true });

    expect(visible()).toEqual([
      [">T"],
      [">T", "alpha"],
      [">T", "alpha", "beta"],
      ["alpha", "beta"],
      [">T", "plain"],
    ]);
    expect(Object.keys(unzipSync(result.bytes))).toEqual([
      "slide-01-01.png",
      "slide-01-02.png",
      "slide-01-03.png",
      "slide-01-04.png",
      "slide-02-01.png",
    ]);
  });

  it("does not add a page for a click that only plays media", async () => {
    const built = slide("alpha");
    built.scene.layers.push(mediaLayer("clip"));
    built.builds = [build("clip", "appear", { phase: "play" })];
    const doc = createPresentationDoc("paper", "16:9", [built]);

    await exportPresentation(doc, "png", measure, { perClick: true });

    expect(mockRasterize).toHaveBeenCalledTimes(1);
  });
});
