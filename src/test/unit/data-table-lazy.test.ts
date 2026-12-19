import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const UI_BARREL = join(process.cwd(), "src/components/ui/index.ts");
const DATA_TABLE = join(process.cwd(), "src/components/ui/data-table/DataTable.tsx");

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
});
