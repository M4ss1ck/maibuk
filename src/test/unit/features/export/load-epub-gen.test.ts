import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEpubGen } from "@/features/export/load-epub-gen";

describe("loadEpubGen()", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the epub-gen-memory function without redefining SharedArrayBuffer", async () => {
    const real = globalThis.SharedArrayBuffer;
    const before = Object.getOwnPropertyDescriptor(globalThis, "SharedArrayBuffer");
    const defineProperty = vi.spyOn(Object, "defineProperty");

    const epub = await loadEpubGen();

    expect(typeof epub).toBe("function");
    expect(globalThis.SharedArrayBuffer).toBe(real);
    expect(Object.getOwnPropertyDescriptor(globalThis, "SharedArrayBuffer")).toEqual(before);
    expect(defineProperty).not.toHaveBeenCalledWith(
      globalThis,
      "SharedArrayBuffer",
      expect.anything()
    );
  });
});
