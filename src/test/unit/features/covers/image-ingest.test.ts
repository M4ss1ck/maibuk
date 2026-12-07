import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CANVAS_IMAGE_JPEG_QUALITY } from "@/features/canvas/imageEncoding";
import { addToImagePool, coverImageCap, ingestCoverImage } from "@/features/covers/image-ingest";
import type { CoverDoc } from "@/features/covers/scene/schema";

const DOC: CoverDoc = { width: 1800, height: 2700, dpi: 300, bleed: 0, safeMargin: 24 };
const PASSTHROUGH_SRC = "data:image/jpeg;base64,SGk=";

type CanvasStub = {
  width: number;
  height: number;
  getContext: () => {
    drawImage: () => void;
    getImageData: (x: number, y: number, width: number, height: number) => { data: Uint8Array };
  };
  toDataURL: (mimeType: string, quality?: number) => string;
};

let natural: { width: number; height: number };
let canvas: CanvasStub | undefined;
let rasterArgs: { mimeType: string; quality?: number } | undefined;

class FakeImage {
  naturalWidth = 0;
  naturalHeight = 0;
  async decode() {
    this.naturalWidth = natural.width;
    this.naturalHeight = natural.height;
  }
}

class FakeFileReader {
  result: string | null = null;
  onload: (() => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  readAsDataURL(blob: Blob) {
    this.result = `data:${blob.type};base64,SGk=`;
    this.onload?.();
  }
}

const createObjectURL = URL.createObjectURL;
const revokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  natural = { width: 1800, height: 2700 };
  canvas = undefined;
  rasterArgs = undefined;
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("FileReader", FakeFileReader);
  vi.stubGlobal("document", {
    createElement: (tag: string) => {
      if (tag !== "canvas") throw new Error(`unexpected element: ${tag}`);
      const created: CanvasStub = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: () => {},
          getImageData: (_x: number, _y: number, width: number, height: number) => ({
            data: new Uint8Array(width * height * 4).fill(255),
          }),
        }),
        toDataURL: (mimeType: string, quality?: number) => {
          rasterArgs = { mimeType, quality };
          return `data:${mimeType};base64,RASTER`;
        },
      };
      canvas = created;
      return created;
    },
  });
  URL.createObjectURL = () => "blob:cover-image";
  URL.revokeObjectURL = () => {};
});

afterEach(() => {
  vi.unstubAllGlobals();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
});

describe("coverImageCap", () => {
  it("uses the Cover's long edge in px", () => {
    expect(coverImageCap(DOC)).toBe(2700);
    expect(coverImageCap({ ...DOC, width: 2700, height: 1800 })).toBe(2700);
  });
});

describe("ingestCoverImage", () => {
  it("passes a Cover Picture at the cap through untouched", async () => {
    const source = new Blob(["jpeg"], { type: "image/jpeg" });

    const result = await ingestCoverImage(source, DOC);

    expect(result).toEqual({ src: PASSTHROUGH_SRC, width: 1800, height: 2700 });
    expect(canvas).toBeUndefined();
  });

  it("rasterizes a Cover Picture above the cap to the Cover's long edge", async () => {
    natural = { width: 4000, height: 6000 };
    const source = new Blob(["jpeg"], { type: "image/jpeg" });

    const result = await ingestCoverImage(source, DOC);

    expect(canvas).toMatchObject({ width: 1800, height: 2700 });
    expect(rasterArgs).toEqual({ mimeType: "image/jpeg", quality: CANVAS_IMAGE_JPEG_QUALITY });
    expect(result.src).toBe("data:image/jpeg;base64,RASTER");
    expect(result.width).toBe(4000);
    expect(result.height).toBe(6000);
  });
});

describe("addToImagePool", () => {
  it("reuses the id of an identical data URL already in the picture pool", () => {
    const images = {
      first: "data:image/jpeg;base64,SGk=",
      second: "data:image/png;base64,AA==",
    };
    const makeId = vi.fn(() => "third");

    const result = addToImagePool(images, "data:image/jpeg;base64,SGk=", makeId);

    expect(result).toEqual({ images, id: "first" });
    expect(result.images).toBe(images);
    expect(makeId).not.toHaveBeenCalled();
  });

  it("adds a new data URL to the picture pool with a fresh id", () => {
    const images = { first: "data:image/jpeg;base64,SGk=" };
    const makeId = vi.fn(() => "second");

    const result = addToImagePool(images, "data:image/png;base64,AA==", makeId);

    expect(result.id).toBe("second");
    expect(result.images).toEqual({
      first: "data:image/jpeg;base64,SGk=",
      second: "data:image/png;base64,AA==",
    });
    expect(result.images).not.toBe(images);
    expect(makeId).toHaveBeenCalledOnce();
  });
});
