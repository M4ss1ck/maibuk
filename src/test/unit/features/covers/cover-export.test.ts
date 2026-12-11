import { describe, expect, it } from "vitest";
import { dataUrlToBytes, pxToPoints } from "@/features/covers/export";

describe("dataUrlToBytes", () => {
  it("decodes a base64 data url to bytes", () => {
    const bytes = dataUrlToBytes("data:text/plain;base64,SGk=");
    expect(Array.from(bytes)).toEqual([72, 105]);
  });
});

describe("pxToPoints", () => {
  it("converts pixels to PDF points at the given dpi", () => {
    expect(pxToPoints(300, 300)).toBe(72);
    expect(pxToPoints(1800, 300)).toBe(432);
  });
});
