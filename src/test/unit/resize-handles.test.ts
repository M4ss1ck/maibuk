import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const ALLOWED = new Set([
  join(SRC, "components", "ui", "ResizeHandle.tsx"),
  join(SRC, "components", "ui", "data-table", "DataTableGrid.tsx"),
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : sourceFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

function hasHandWrittenHandle(source: string): boolean {
  return source.includes("cursor-col-resize");
}

describe("shared ResizeHandle", () => {
  it("never hand-writes a panel resize handle outside ResizeHandle", () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => !ALLOWED.has(path))
      .filter((path) => hasHandWrittenHandle(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path));

    expect(offenders).toEqual([]);
  });
});
