import { describe, expect, it } from "vitest";
import "@/test/support/canvas-jsdom-polyfills";

describe("canvas jsdom polyfills", () => {
  it("provides DOMMatrixReadOnly with an m22 of 1", () => {
    expect(typeof DOMMatrixReadOnly).toBe("function");
    expect(new DOMMatrixReadOnly("matrix(1, 0, 0, 1, 0, 0)").m22).toBe(1);
  });

  it("sizes every element at 800x600", () => {
    const rect = document.createElement("div").getBoundingClientRect();

    expect(rect).toMatchObject({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
    });
  });
});
