import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const UI_BARREL = join(process.cwd(), "src/components/ui/index.ts");
const DATA_TABLE = join(process.cwd(), "src/components/ui/data-table/DataTable.tsx");
const SOURCE_ROOT = join(process.cwd(), "src");
const DATA_TABLE_DIR = "src/components/ui/data-table/";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("Data Table lazy loading (ADR 0048)", () => {
  it("keeps the Data Table out of the shared UI barrel", () => {
    const source = readFileSync(UI_BARREL, "utf8");
    expect(source).not.toMatch(/data-table/);
  });

  it("loads the grid through React.lazy and has no static import of it", () => {
    const source = readFileSync(DATA_TABLE, "utf8");
    expect(source).toMatch(/\blazy\s*\(/);
    expect(source).toMatch(/import\(\s*["']\.\/DataTableGrid["']\s*\)/);
    expect(source).not.toMatch(/import\s+[^;]*from\s+["']\.\/DataTableGrid["']/);
    expect(source).not.toMatch(/import\s+["']\.\/DataTableGrid["']/);
  });

  it("keeps TanStack imports inside the Data Table folder (ADR 0092)", () => {
    const offenders = sourceFiles(SOURCE_ROOT)
      .filter((file) => !relative(process.cwd(), file).startsWith(DATA_TABLE_DIR))
      .filter((file) => /@tanstack\/react-(?:table|virtual)\b/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
