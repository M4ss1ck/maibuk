import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import init, { Model } from "@ironcalc/wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { createEngine } from "./engine";
import { rangeTable, sheetCsv } from "./transfer";

beforeAll(async () => {
  const path = createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm");
  await init({ module_or_path: readFileSync(path) });
});

const newModel = () => new Model("Book", "en", "UTC", "en");

function filled(cells: [number, number, string][]) {
  const model = newModel();
  for (const [row, column, value] of cells) model.setUserInput(0, row, column, value);
  model.evaluate();
  return model;
}

function select(model: Model, r1: number, c1: number, r2: number, c2: number) {
  model.setSelectedCell(r1, c1);
  model.setSelectedRange(r1, c1, r2, c2);
}

describe("importSheet", () => {
  const rows = [
    ["Id", "Total", "Note"],
    ["007", "=1+1", "+1+2"],
    ["12", "0.5", ""],
    ["1234567890123456789", "@x", "-5"],
  ];

  it("adds a selected Sheet with typed values and never runs a formula", () => {
    const engine = createEngine(newModel());
    const { model } = engine;
    engine.importSheet("levels", rows);

    expect(model.getSelectedSheet()).toBe(1);
    expect(model.getWorksheetsProperties()[1].name).toBe("levels");
    const content = (row: number, column: number) => model.getCellContent(1, row, column);
    const shown = (row: number, column: number) => model.getFormattedCellValue(1, row, column);
    expect([shown(2, 1), shown(2, 2), shown(2, 3)]).toEqual(["007", "=1+1", "+1+2"]);
    expect([shown(4, 1), shown(4, 2), shown(4, 3)]).toEqual(["1234567890123456789", "@x", "-5"]);
    expect(model.getCellType(1, 3, 1)).toBe(1);
    expect(model.getCellType(1, 4, 3)).toBe(1);
    expect(content(3, 3)).toBe("");
  });

  it("is one undo item, and redo brings the Sheet back", () => {
    const engine = createEngine(newModel());
    const { model } = engine;
    engine.importSheet("levels", rows);

    model.undo();
    expect(model.getWorksheetsProperties()).toHaveLength(1);
    expect(model.canUndo()).toBe(false);

    model.redo();
    expect(model.getFormattedCellValue(1, 2, 1)).toBe("007");
  });

  it("makes the file name a legal Sheet name that is not taken", () => {
    const engine = createEngine(newModel());
    const long = "a/b:c?[d]*".repeat(5);
    engine.importSheet("Sheet1", [["1"]]);
    engine.importSheet(long, [["1"]]);
    engine.importSheet("''", [["1"]]);
    const names = engine.model.getWorksheetsProperties().map((sheet) => sheet.name);
    expect(names[1]).toBe("Sheet1 (2)");
    expect(names[2]).toBe("a b c d a b c d a b c d a b c d");
    expect(names[3]).toBe("CSV");
  });
});

describe("sheetCsv", () => {
  it("writes the used area from A1 with shown values", () => {
    const model = filled([
      [2, 2, "=2*3"],
      [3, 1, "a,b"],
    ]);
    expect(sheetCsv(model)).toBe(',\r\n,6\r\n"a,b",\r\n');
  });

  it("is empty for an empty Sheet", () => {
    expect(sheetCsv(newModel())).toBe("");
  });
});

describe("rangeTable", () => {
  it("writes a bold first row as headers, styles, merges, and escaped shown values", () => {
    const model = filled([
      [1, 1, "Name"],
      [1, 2, "HP"],
      [2, 1, "<Ana & Bo>"],
      [2, 2, "=10*2"],
      [3, 1, "wide"],
    ]);
    const cell = (row: number, column: number, width = 1) => ({
      sheet: 0,
      row,
      column,
      width,
      height: 1,
    });
    model.updateRangeStyle(cell(1, 1, 2), "font.b", "true");
    model.updateRangeStyle(cell(2, 1), "font.i", "true");
    model.updateRangeStyle(cell(2, 2), "alignment.horizontal", "right");
    model.mergeCells(cell(3, 1, 2));
    select(model, 1, 1, 3, 2);

    expect(rangeTable(model)).toEqual({
      status: "ok",
      html:
        "<table><tbody>" +
        "<tr><th><p><strong>Name</strong></p></th><th><p><strong>HP</strong></p></th></tr>" +
        '<tr><td><p><em>&lt;Ana &amp; Bo&gt;</em></p></td><td><p style="text-align: right">20</p></td></tr>' +
        '<tr><td colspan="2"><p>wide</p></td></tr>' +
        "</tbody></table>",
    });
  });

  it("clamps a full column to the used rows", () => {
    const model = filled([
      [1, 1, "a"],
      [2, 1, "b"],
    ]);
    select(model, 1, 1, 1_048_576, 1);
    expect(rangeTable(model)).toEqual({
      status: "ok",
      html: "<table><tbody><tr><td><p>a</p></td></tr><tr><td><p>b</p></td></tr></tbody></table>",
    });
  });

  it("refuses an empty selection and one over 200 rows or 20 columns", () => {
    const model = filled([[1, 1, "a"]]);
    select(model, 5, 5, 6, 6);
    expect(rangeTable(model)).toEqual({ status: "empty" });
    select(model, 1, 1, 201, 1);
    expect(rangeTable(model)).toEqual({ status: "too-large" });
    select(model, 1, 1, 1, 21);
    expect(rangeTable(model)).toEqual({ status: "too-large" });
  });
});
