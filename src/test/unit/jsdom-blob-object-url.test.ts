// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

describe("URL.createObjectURL with a jsdom Blob", () => {
  it("returns a blob URL for the stock call", () => {
    const url = URL.createObjectURL(new Blob(["hello"], { type: "text/plain" }));
    expect(typeof url).toBe("string");
    expect(url.startsWith("blob:")).toBe(true);
  });
});
