import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import init, { Model } from "@ironcalc/wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { parseCsv } from "../csv";
import { createEngine } from "./engine";
import { rangeTable, sheetCsv } from "./transfer";

beforeAll(async () => {
  const path = createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm");
  await init({ module_or_path: readFileSync(path) });
});

const newModel = (locale = "en") => new Model("Book", locale, "UTC", "en");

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
    engine.importSheet("levels", rows, ".");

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
    engine.importSheet("levels", rows, ".");

    model.undo();
    expect(model.getWorksheetsProperties()).toHaveLength(1);
    expect(model.canUndo()).toBe(false);

    model.redo();
    expect(model.getFormattedCellValue(1, 2, 1)).toBe("007");
  });

  it("makes the file name a legal Sheet name that is not taken", () => {
    const engine = createEngine(newModel());
    const long = "a/b:c?[d]*".repeat(5);
    engine.importSheet("Sheet1", [["1"]], ".");
    engine.importSheet(long, [["1"]], ".");
    engine.importSheet("''", [["1"]], ".");
    const names = engine.model.getWorksheetsProperties().map((sheet) => sheet.name);
    expect(names[1]).toBe("Sheet1 (2)");
    expect(names[2]).toBe("a b c d a b c d a b c d a b c d");
    expect(names[3]).toBe("CSV");
  });
});

describe("CSV numbers", () => {
  function imported(text: string, locale: string) {
    const engine = createEngine(newModel(locale));
    const { rows, decimal } = parseCsv(text);
    engine.importSheet("csv", rows, decimal);
    return engine.model;
  }

  function numberAt(model: Model, row: number, column: number) {
    const content = model.getCellContent(model.getSelectedSheet(), row, column);
    if (model.getCellType(model.getSelectedSheet(), row, column) !== 1) return content;
    return Number(model.getLocale() === "en" ? content : content.replace(",", "."));
  }

  const column = (model: Model, length: number) =>
    Array.from({ length }, (_, index) => numberAt(model, index + 1, 1));

  const NUMBERS = [0.125, 1.25, 12, 1.5, 1234.56, -2.5, 1234567.5];
  const COMMA = ["0,125", "1,250", "12,000", "1,5", "1.234,56", "-2,5", "1.234.567,5"];
  const POINT = ["0.125", "1.250", "12.000", "1.5", "1,234.56", "-2.5", "1,234,567.5"];

  const LOCALES = ["en", "es", "de", "fr"];

  it.each(LOCALES)("are the file's own numbers in a Spreadsheet in %s", (locale) => {
    const semicolon = imported(COMMA.map((value) => `${value};x`).join("\n"), locale);
    expect(column(semicolon, 7)).toEqual(NUMBERS);
    const quotedComma = imported(COMMA.map((value) => `"${value}",x`).join("\n"), locale);
    expect(column(quotedComma, 7)).toEqual(NUMBERS);
    const quotedPoint = imported(POINT.map((value) => `"${value}",x`).join("\n"), locale);
    expect(column(quotedPoint, 7)).toEqual(NUMBERS);
    const tab = imported(POINT.map((value) => `${value}\tx`).join("\n"), locale);
    expect(column(tab, 7)).toEqual(NUMBERS);
  });

  it.each(LOCALES)("follow the delimiter when no value proves the format, in %s", (locale) => {
    expect(column(imported("1,250;x\n12,000;x", locale), 2)).toEqual([1.25, 12]);
    expect(column(imported('"1,250",x\n"12,000",x', locale), 2)).toEqual([1250, 12000]);
  });

  it.each(LOCALES)("keep currency, percent and exponent in %s", (locale) => {
    const model = imported("$1,25;x\n12,5%;x\n1,5E+3;x\n1,5 €;x", locale);
    expect(column(model, 4)).toEqual([1.25, 0.125, 1500, 1.5]);
  });

  it.each(LOCALES)("leave text, dates and ids as they are in %s", (locale) => {
    const texts = ["007,5", "1.5", "1,2,3", "192.168.1.1", "'Twas the night", "a,b"];
    const model = imported([...texts, "2024-01-02"].map((one) => `${one};0,5`).join("\n"), locale);
    const shown = texts.map((_, row) => model.getFormattedCellValue(1, row + 1, 1));
    expect(shown).toEqual(texts);
    expect(texts.map((_, row) => model.getCellType(1, row + 1, 1))).toEqual(texts.map(() => 2));
    expect(model.getFormattedCellValue(1, 7, 1)).toBe("2024-01-02");
    expect(model.getCellType(1, 7, 1)).toBe(1);
  });

  it.each([
    ["en", "en"],
    ["en", "es"],
    ["es", "en"],
    ["es", "es"],
  ])("are the same after an export from %s and an import into %s", (from, to) => {
    for (const width of [1, 2]) {
      const source = newModel(from);
      const written = from === "en" ? POINT : COMMA;
      written.forEach((value, row) => {
        source.setUserInput(0, row + 1, 1, value);
        if (width === 2) source.setUserInput(0, row + 1, 2, written[0]);
      });
      source.setUserInput(0, 8, 1, from === "en" ? "1,250" : "1.250");
      source.evaluate();
      const model = imported(sheetCsv(source), to);
      expect(column(model, 8)).toEqual([...NUMBERS, 1250]);
      if (width === 2) expect(numberAt(model, 1, 2)).toBe(0.125);
    }
  });

  it("survive an export of one column with nothing but a decimal comma of three places", () => {
    const source = newModel("es");
    source.setUserInput(0, 1, 1, "1,25");
    source.updateRangeStyle(
      { sheet: 0, row: 1, column: 1, width: 1, height: 1 },
      "num_fmt",
      "0.000"
    );
    source.evaluate();
    expect(sheetCsv(source)).toBe("1,250;\r\n");
    expect(numberAt(imported(sheetCsv(source), "en"), 1, 1)).toBe(1.25);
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

  it("leaves out hidden rows and columns, also inside a merge", () => {
    const model = filled([
      [1, 1, "a"],
      [1, 2, "secret"],
      [1, 3, "c"],
      [2, 1, "hidden"],
      [3, 1, "merged"],
      [4, 1, "e"],
      [4, 3, "f"],
    ]);
    model.mergeCells({ sheet: 0, row: 3, column: 1, width: 3, height: 1 });
    model.setColumnsHidden(0, 2, 2, true);
    model.setRowsHidden(0, 2, 2, true);
    select(model, 1, 1, 4, 3);
    expect(rangeTable(model)).toEqual({
      status: "ok",
      html:
        "<table><tbody>" +
        "<tr><td><p>a</p></td><td><p>c</p></td></tr>" +
        '<tr><td colspan="2"><p>merged</p></td></tr>' +
        "<tr><td><p>e</p></td><td><p>f</p></td></tr>" +
        "</tbody></table>",
    });
    expect(sheetCsv(model)).toContain("secret");

    select(model, 2, 1, 2, 3);
    expect(rangeTable(model)).toEqual({ status: "empty" });
  });

  it("does not publish the text of a merge that starts in a hidden row", () => {
    const model = filled([
      [2, 1, "secret"],
      [3, 2, "b"],
    ]);
    model.setRowsHidden(0, 2, 2, true);
    model.mergeCells({ sheet: 0, row: 2, column: 1, width: 1, height: 2 });
    select(model, 2, 1, 3, 2);
    expect(rangeTable(model)).toEqual({
      status: "ok",
      html: "<table><tbody><tr><td><p></p></td><td><p>b</p></td></tr></tbody></table>",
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
