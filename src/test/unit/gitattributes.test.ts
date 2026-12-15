import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const attributes = readFileSync(resolve(__dirname, "../../../.gitattributes"), "utf8");

describe(".gitattributes", () => {
  it("checks text files out with LF on every platform", () => {
    expect(attributes).toMatch(/^\*\s+text=auto\s+eol=lf\s*$/m);
  });

  it("marks binary assets so Git does not convert their line endings", () => {
    const lines = attributes.split("\n").map((line) => line.trim());
    for (const extension of ["png", "ico", "icns", "woff2", "ttf", "pdf", "jar"]) {
      expect(lines, extension).toContain(`*.${extension} binary`);
    }
  });
});
