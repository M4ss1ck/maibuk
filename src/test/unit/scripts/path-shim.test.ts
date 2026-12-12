import { describe, expect, it } from "vitest";
import { basename, dirname, extname, resolve } from "../../../../scripts/shims/path";

describe("path shim", () => {
  it("returns the last segment for basename, dropping a suffix", () => {
    expect(basename("/a/b/chapter-1.xhtml")).toBe("chapter-1.xhtml");
    expect(basename("/a/b/chapter-1.xhtml", ".xhtml")).toBe("chapter-1");
    expect(basename("/a/b/")).toBe("b");
  });

  it("returns the extension after the last dot for extname", () => {
    expect(extname("/a/b/chapter-1.xhtml")).toBe(".xhtml");
    expect(extname("/a/b/no-extension")).toBe("");
    expect(extname("/a/b/.hidden")).toBe("");
  });

  it("returns the parent for dirname, keeping the root", () => {
    expect(dirname("/a/b/chapter-1.xhtml")).toBe("/a/b");
    expect(dirname("/chapter-1.xhtml")).toBe("/");
    expect(dirname("chapter-1.xhtml")).toBe(".");
  });

  it("normalizes segments to an absolute path for resolve", () => {
    expect(resolve("/a", "b", "c")).toBe("/a/b/c");
    expect(resolve("/a/b", "../c")).toBe("/a/c");
    expect(resolve("a", "./b")).toBe("/a/b");
    expect(resolve("/a", "/b")).toBe("/b");
  });
});
