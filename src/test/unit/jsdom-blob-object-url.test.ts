// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("URL.createObjectURL with a jsdom Blob", () => {
  it("returns a blob URL for the stock call", () => {
    const url = URL.createObjectURL(new Blob(["hello"], { type: "text/plain" }));
    expect(typeof url).toBe("string");
    expect(url.startsWith("blob:")).toBe(true);
  });

  it("is not overridden in the shared setup", () => {
    const setup = readFileSync(resolve(__dirname, "../setup.ts"), "utf8");
    expect(setup).not.toContain("createObjectURL");
    expect(setup).not.toContain("implForWrapper");
  });
});
