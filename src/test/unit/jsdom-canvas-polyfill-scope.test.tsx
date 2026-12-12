import { describe, expect, it } from "vitest";

describe("canvas jsdom polyfills outside the canvas scope", () => {
  it("leaves DOMMatrixReadOnly as jsdom ships it", () => {
    if (typeof DOMMatrixReadOnly !== "undefined") {
      expect(new DOMMatrixReadOnly("matrix(1, 0, 0, 2, 0, 0)").m22).toBe(2);
    }
  });

  it("leaves element rects at jsdom's zero size", () => {
    const rect = document.createElement("div").getBoundingClientRect();

    expect(rect.width).toBe(0);
    expect(rect.height).toBe(0);
  });
});
