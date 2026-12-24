import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import init, { type Area, BorderType, type CfRuleInput, Model } from "@ironcalc/wasm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SheetChart } from "../charts";
import { type Charts, createEngine } from "./engine";

beforeAll(async () => {
  const path = createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm");
  await init({ module_or_path: readFileSync(path) });
});

function area(row: number, column: number, height = 1, width = 1): Area {
  return { sheet: 0, row, column, width, height };
}

function chart(id: string, r1: number, r2: number, sheetId = 1): SheetChart {
  return { id, sheetId, range: { sheetId, r1, c1: 1, r2, c2: 1 }, title: `Chart ${id}` };
}

const RULE: CfRuleInput = {
  type: "CellIs",
  operator: "GreaterThan",
  formula: "1",
  formula2: null,
  format: {},
  stop_if_true: false,
};

function seeded() {
  const model = new Model("Test", "en", "UTC", "en");
  model.setUserInput(0, 1, 1, "10");
  model.setUserInput(0, 2, 1, "4");
  model.setUserInput(0, 3, 1, "Level 1");
  model.setUserInput(0, 1, 5, "=CON*2");
  model.setUserInput(0, 2, 5, "=SUM(SPAN)");
  model.newDefinedName("CON", null, "Sheet1!$A$2");
  model.newDefinedName("SPAN", null, "Sheet1!$A$1:$A$2");
  model.updateRangeStyle(area(1, 1), "font.b", "true");
  model.mergeCells(area(20, 6, 2, 3));
  model.addConditionalFormatting(0, "A1:A3", RULE);
  model.addConditionalFormatting(0, "A1:A5", RULE);
  model.setCellLink(0, 9, 1, { type: "External", target: "https://example.com" }, "site");
  model.setUserInput(0, 9, 5, "=A1+A2");
  model.setUserInput(0, 9, 6, "=SUM(A1:A3)");
  model.setUserArrayFormula(0, 14, 8, 1, 2, "=A1:A2");
  model.setCellLink(0, 2, 1, { type: "External", target: "https://a.example" });
  model.setRowsHeight(0, 1, 1, 70);
  model.setColumnsWidth(0, 1, 1, 170);
  model.setFrozenRowsCount(0, 1);
  model.updateRangeStyle(
    { sheet: 0, row: 1, column: 7, width: 1, height: 1_048_576 },
    "font.b",
    "true"
  );
  model.newSheet();
  model.newDefinedName("LOCAL", 0, "Sheet1!$A$1");
  model.setUserInput(1, 1, 1, "=CON");
  model.setUserInput(1, 2, 1, "=Sheet1!A1");
  model.setSelectedSheet(0);
  return createEngine(model, [chart("a", 1, 3)]);
}

function state({ model, getCharts }: ReturnType<typeof createEngine>) {
  const sheets = model.getWorksheetsProperties().map((properties, sheet) => ({
    properties,
    merged: model.getMergedCells(sheet),
    formats: model.getConditionalFormattingList(sheet),
    links: model.getLinks(sheet),
    grid: model.getShowGridLines(sheet),
    frozen: [model.getFrozenRowsCount(sheet), model.getFrozenColumnsCount(sheet)],
    widths: [1, 2, 3, 4, 5, 6].map((column) => model.getColumnWidth(sheet, column)),
    cells: Array.from({ length: 24 }, (_, r) => [
      model.getRowHeight(sheet, r + 1),
      ...Array.from({ length: 9 }, (__, c) => [
        model.getCellContent(sheet, r + 1, c + 1),
        model.getFormattedCellValue(sheet, r + 1, c + 1),
        model.getCellStyle(sheet, r + 1, c + 1),
        model.getCellArrayStructure(sheet, r + 1, c + 1),
      ]),
    ]),
  }));
  return structuredClone({
    sheets,
    names: model
      .getDefinedNameList()
      .map((name) => JSON.stringify(name))
      .sort(),
    styles: model.getNamedStyleList(),
    charts: getCharts(),
  });
}

function paste(model: Model, firstRow: number, isCut: boolean) {
  model.setSelectedCell(firstRow, 1);
  model.setSelectedRange(firstRow, 1, 3, 1);
  const { range, data } = model.copyToClipboard();
  model.setSelectedCell(6, 7);
  model.pasteFromClipboard(0, range, data, isCut);
}

const EDITS: Record<string, (model: Model) => void> = {
  setUserInput: (m) => m.setUserInput(0, 1, 1, "99"),
  setUserArrayFormula: (m) => m.setUserArrayFormula(0, 5, 7, 1, 2, "=A1:A2"),
  insertRows: (m) => m.insertRows(0, 1, 2),
  insertColumns: (m) => m.insertColumns(0, 1, 2),
  deleteRows: (m) => m.deleteRows(0, 1, 2),
  deleteColumns: (m) => m.deleteColumns(0, 1, 1),
  moveRows: (m) => m.moveRows(0, 1, 1, 3),
  moveColumns: (m) => m.moveColumns(0, 1, 1, 1),
  "autoFillRows down": (m) => m.autoFillRows(area(3, 1), 8),
  "autoFillRows up": (m) => m.autoFillRows(area(3, 1), 1),
  "autoFillColumns right": (m) => m.autoFillColumns(area(1, 1, 3), 4),
  updateRangeStyle: (m) => m.updateRangeStyle(area(1, 1, 2, 2), "font.i", "true"),
  onPasteStyles: (m) => m.onPasteStyles([[m.getCellStyle(0, 2, 1).style]]),
  setAreaWithBorder: (m) =>
    m.setAreaWithBorder(area(1, 1, 2, 2), {
      type: BorderType.All,
      item: { style: "thin", color: "#000000" },
    } as Parameters<Model["setAreaWithBorder"]>[1]),
  mergeCells: (m) => m.mergeCells(area(10, 1, 2, 2)),
  mergeCellsAcross: (m) => m.mergeCellsAcross(area(10, 1, 3, 2)),
  mergeCellsDown: (m) => m.mergeCellsDown(area(10, 1, 3, 2)),
  mergeCellsCenter: (m) => m.mergeCellsCenter(area(10, 1, 3, 2)),
  unmergeCells: (m) => m.unmergeCells(area(20, 6, 2, 3)),
  newDefinedName: (m) => m.newDefinedName("OTHER", null, "Sheet1!$A$1"),
  updateDefinedName: (m) => m.updateDefinedName("CON", null, "BONUS", null, "Sheet1!$A$1"),
  deleteDefinedName: (m) => m.deleteDefinedName("CON", null),
  newSheet: (m) => m.newSheet(),
  deleteSheet: (m) => m.deleteSheet(0),
  duplicateSheet: (m) => m.duplicateSheet(0),
  renameSheet: (m) => m.renameSheet(0, "My Sheet"),
  moveSheet: (m) => m.moveSheet(0, 1),
  hideSheet: (m) => m.hideSheet(1),
  setSheetColor: (m) => m.setSheetColor(0, "#ff0000"),
  "pasteFromClipboard copy": (m) => paste(m, 1, false),
  "pasteFromClipboard cut": (m) => paste(m, 3, true),
  pasteCsvText: (m) => {
    m.setSelectedCell(5, 7);
    m.pasteCsvText(area(5, 7), "1,2\n3,4");
  },
  rangeClearAll: (m) => m.rangeClearAll(0, 1, 1, 3, 3),
  rangeClearContents: (m) => m.rangeClearContents(0, 1, 1, 3, 3),
  rangeClearFormatting: (m) => m.rangeClearFormatting(0, 1, 1, 3, 3),
  setFrozenRowsCount: (m) => m.setFrozenRowsCount(0, 2),
  setFrozenColumnsCount: (m) => m.setFrozenColumnsCount(0, 2),
  setColumnsWidth: (m) => m.setColumnsWidth(0, 1, 3, 200),
  setRowsHeight: (m) => m.setRowsHeight(0, 1, 3, 60),
  setRowsHidden: (m) => m.setRowsHidden(0, 1, 2, true),
  setColumnsHidden: (m) => m.setColumnsHidden(0, 1, 2, true),
  setShowGridLines: (m) => m.setShowGridLines(0, false),
  addConditionalFormatting: (m) => m.addConditionalFormatting(0, "B1:B3", RULE),
  updateConditionalFormatting: (m) => m.updateConditionalFormatting(0, 0, "B1:B9", RULE),
  deleteConditionalFormatting: (m) => m.deleteConditionalFormatting(0, 0),
  raiseConditionalFormattingPriority: (m) => m.raiseConditionalFormattingPriority(0, 0),
  lowerConditionalFormattingPriority: (m) => m.lowerConditionalFormattingPriority(0, 1),
  setCellLink: (m) => m.setCellLink(0, 1, 1, { type: "External", target: "https://a.example" }),
  deleteCellLink: (m) => m.deleteCellLink(0, 9, 1),
  createNamedStyle: (m) =>
    m.createNamedStyle(
      "Loud",
      m.getCellStyle(0, 1, 1).style,
      m.getNamedStyleIncludes(m.getNamedStyleList()[0])
    ),
};

describe("undo and redo", () => {
  it.each(Object.keys(EDITS))("undoes and redoes one %s", (name) => {
    const engine = seeded();
    const { model } = engine;
    const changed = vi.fn();
    engine.onChange(changed);
    const before = state(engine);

    EDITS[name](model);
    const after = state(engine);
    expect(after).not.toEqual(before);
    expect(changed).toHaveBeenCalledTimes(1);

    model.undo();
    expect(state(engine)).toEqual(before);
    expect(model.canUndo()).toBe(false);

    model.redo();
    expect(state(engine)).toEqual(after);
    expect(model.canRedo()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it("undoes chart edits and cell edits in the order they were made", () => {
    const engine = seeded();
    const { model } = engine;
    const states = [state(engine)];
    const edits = [
      () => engine.setCharts([...engine.getCharts(), chart("b", 1, 2)]),
      () => model.setUserInput(0, 1, 1, "20"),
      () => model.insertRows(0, 1, 1),
      () => engine.setCharts([]),
      () => model.autoFillRows(area(4, 1), 7),
    ];
    for (const edit of edits) {
      edit();
      states.push(state(engine));
    }
    for (let i = edits.length - 1; i >= 0; i -= 1) {
      model.undo();
      expect(state(engine)).toEqual(states[i]);
    }
    for (let i = 1; i <= edits.length; i += 1) {
      model.redo();
      expect(state(engine)).toEqual(states[i]);
    }
  });

  it.each<[string, (engine: ReturnType<typeof seeded>) => void]>([
    ["cell", ({ model }) => model.setUserInput(0, 8, 8, "new")],
    ["chart", (engine) => engine.setCharts([])],
  ])("clears redo after a new %s edit", (_, edit) => {
    const engine = seeded();
    engine.model.setUserInput(0, 1, 1, "20");
    engine.model.undo();
    edit(engine);
    expect(engine.model.canRedo()).toBe(false);
    const after = state(engine);
    engine.model.redo();
    expect(state(engine)).toEqual(after);
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const engine = seeded();
    const before = state(engine);
    engine.model.undo();
    engine.model.redo();
    expect(state(engine)).toEqual(before);
  });

  it("keeps undo and redo intact when an edit is refused", () => {
    const engine = seeded();
    const { model } = engine;
    model.setUserInput(0, 1, 1, "20");
    model.setUserInput(0, 1, 1, "30");
    model.undo();
    const changed = vi.fn();
    engine.onChange(changed);
    expect(() => model.insertRows(9, 1, 1)).toThrow();
    expect(() => model.renameSheet(0, "")).toThrow();
    expect(() => model.moveRows(0, 1, 1, -1)).toThrow();
    expect(() => model.autoFillRows(area(3, 1), 3)).toThrow();
    expect(changed).not.toHaveBeenCalled();
    model.redo();
    expect(model.getCellContent(0, 1, 1)).toBe("30");
    model.undo();
    model.undo();
    expect(model.getCellContent(0, 1, 1)).toBe("10");
  });

  it("leaves nothing behind when a paste fails halfway", () => {
    const engine = seeded();
    const before = state(engine);
    expect(() => engine.model.pasteCsvText(area(5, 7), "1,2")).toThrow();
    expect(state(engine)).toEqual(before);
    expect(engine.model.canUndo()).toBe(false);
  });

  it("undoes the edits made before and after a whole-Sheet edit", () => {
    const engine = seeded();
    const { model } = engine;
    const states = [state(engine)];
    const edits = [
      () => model.setUserInput(0, 1, 1, "20"),
      () => model.deleteRows(0, 2, 1),
      () => model.setUserInput(0, 1, 1, "30"),
      () => model.deleteSheet(0),
      () => model.setUserInput(0, 3, 3, "40"),
    ];
    for (const edit of edits) {
      edit();
      states.push(state(engine));
    }
    for (let round = 0; round < 2; round += 1) {
      for (let i = edits.length - 1; i >= 0; i -= 1) {
        model.undo();
        expect(state(engine)).toEqual(states[i]);
      }
      for (let i = 1; i <= edits.length; i += 1) {
        model.redo();
        expect(state(engine)).toEqual(states[i]);
      }
    }
    for (let i = 0; i < 4; i += 1) model.undo();
    model.setUserInput(0, 4, 4, "50");
    expect(model.canRedo()).toBe(false);
    model.undo();
    expect(state(engine)).toEqual(states[1]);
  });

  it("forgets the oldest edits after fifty whole-Sheet edits", () => {
    const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
    model.setUserInput(0, 1, 1, "x");
    for (let i = 0; i < 52; i += 1) model.insertRows(0, 1, 1);
    let undone = 0;
    for (; model.canUndo(); undone += 1) model.undo();
    expect(undone).toBe(50);
    expect(model.getCellContent(0, 3, 1)).toBe("x");
    for (; model.canRedo(); ) model.redo();
    expect(model.getCellContent(0, 53, 1)).toBe("x");
  });

  it("starts with no history on a model that already has some", () => {
    expect(seeded().model.canUndo()).toBe(false);
  });
});

describe("jumping to the ends of a Sheet", () => {
  it("goes to the first cell and to the last used one without changing the document", () => {
    const model = new Model("Test", "en", "UTC", "en");
    model.setUserInput(0, 7, 2, "low");
    model.setUserInput(0, 3, 4, "right");
    const engine = createEngine(model);
    const changed = vi.fn();
    engine.onChange(changed);
    model.onNavigateToEdgeInDirection("End");
    expect([...model.getSelectedCell()]).toEqual([0, 7, 4]);
    model.onNavigateToEdgeInDirection("Home");
    expect([...model.getSelectedCell()]).toEqual([0, 1, 1]);
    expect(changed).not.toHaveBeenCalled();
  });

  it("stays put on an empty Sheet", () => {
    const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
    model.setSelectedCell(4, 3);
    model.onNavigateToEdgeInDirection("End");
    expect([...model.getSelectedCell()]).toEqual([0, 4, 3]);
  });
});

describe("events", () => {
  it("reports selection, Sheet and scroll as view changes only", () => {
    const engine = seeded();
    const { model } = engine;
    const changed = vi.fn();
    const viewed = vi.fn();
    engine.onChange(changed);
    engine.onView(viewed);
    const moves = [
      () => model.setSelectedCell(4, 4),
      () => model.onArrowDown(),
      () => model.setSelectedRange(5, 4, 7, 6),
      () => model.setTopLeftVisibleCell(5, 5),
      () => model.setSelectedSheet(1),
    ];
    moves.forEach((move, index) => {
      move();
      expect(viewed).toHaveBeenCalledTimes(index + 1);
    });
    model.setWindowHeight(500);
    model.evaluate();
    expect(viewed).toHaveBeenCalledTimes(moves.length);
    expect(changed).not.toHaveBeenCalled();
    expect(model.canUndo()).toBe(false);
  });

  it("keeps selection and scroll on every Sheet through a whole-Sheet edit", () => {
    const { model } = seeded();
    model.setSelectedSheet(1);
    model.setSelectedCell(3, 3);
    model.setSelectedSheet(0);
    model.setSelectedCell(8, 6);
    model.setSelectedRange(6, 5, 8, 6);
    model.setTopLeftVisibleCell(4, 2);
    const before = model.getSelectedView();
    model.insertRows(0, 30, 1);
    expect(model.getSelectedView()).toEqual(before);
    model.setSelectedSheet(1);
    expect(model.getSelectedView()).toMatchObject({ sheet: 1, row: 3, column: 3 });
  });

  it("stops calling a listener that unsubscribed", () => {
    const engine = seeded();
    const changed = vi.fn();
    engine.onChange(changed)();
    engine.model.setUserInput(0, 1, 1, "1");
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("named values", () => {
  it("keeps a formula right when rows are inserted above its value", () => {
    const { model } = seeded();
    expect(model.getFormattedCellValue(0, 1, 5)).toBe("8");
    model.insertRows(0, 1, 1);
    expect(model.getFormattedCellValue(0, 2, 5)).toBe("8");
    model.undo();
    expect(model.getFormattedCellValue(0, 1, 5)).toBe("8");
    model.redo();
    expect(model.getFormattedCellValue(0, 2, 5)).toBe("8");
    model.setUserInput(0, 3, 1, "5");
    expect(model.getFormattedCellValue(0, 2, 5)).toBe("10");
  });

  it("follows a value on a Sheet whose name needs quotes", () => {
    const { model } = seeded();
    model.renameSheet(0, "It's x");
    model.moveRows(0, 2, 1, 4);
    expect(model.getDefinedNameList()).toContainEqual({
      name: "CON",
      scope: undefined,
      formula: "'It''s x'!$A$6",
    });
    expect(model.getFormattedCellValue(1, 1, 1)).toBe("4");
  });

  it("shows an error, also after a reload, when the value is deleted", () => {
    const { model, snapshot } = seeded();
    model.deleteRows(0, 2, 1);
    expect(model.getFormattedCellValue(0, 1, 5)).toBe("#NAME?");
    const reloaded = Model.fromBytes(snapshot().bytes, "en");
    reloaded.evaluate();
    expect(reloaded.getFormattedCellValue(0, 1, 5)).toBe("#NAME?");
  });

  it.each(["insertRows", "insertColumns"] as const)(
    "takes %s after a Sheet other than the selected last one is deleted",
    (edit) => {
      const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
      model.newSheet();
      model.newSheet();
      model.setUserInput(2, 1, 1, "kept");
      model.setSelectedSheet(2);
      model.deleteSheet(0);
      expect(model.getSelectedSheet()).toBe(1);
      model[edit](1, 1, 1);
      const [row, column] = edit === "insertRows" ? [2, 1] : [1, 2];
      expect(model.getCellContent(1, row, column)).toBe("kept");
    }
  );

  it("takes a row after the selected new Sheet is undone", () => {
    const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
    model.newSheet();
    model.setSelectedSheet(1);
    model.undo();
    expect(model.getSelectedSheet()).toBe(0);
    expect(() => model.insertRows(0, 1, 1)).not.toThrow();
  });

  it("does not adopt a new Sheet that reuses the name of a deleted one", () => {
    const { model } = seeded();
    model.deleteSheet(0);
    model.newSheet();
    model.renameSheet(1, "Sheet1");
    model.setUserInput(1, 2, 1, "777");
    expect(model.getFormattedCellValue(0, 1, 1)).toBe("#NAME?");
  });

  it.each([
    [3, 2, 3],
    [5, 2, -3],
    [3, 1, 1],
    [1, 4, 5],
    [8, 1, -7],
  ])(
    "moves names as the engine moves formulas, but keeps a range the move stays inside: %i, %i by %i",
    (at, count, delta) => {
      for (const axis of ["row", "column"] as const) {
        const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
        const ref = (index: number) =>
          axis === "row" ? `$A$${index}` : `$${"ABCDEFGHIJ"[index - 1]}$1`;
        const spans: string[] = [];
        const bounds: [number, number][] = [];
        for (let start = 1; start <= 10; start += 1) {
          for (let end = start + 1; end <= 10; end += 1) {
            spans.push(`${ref(start)}:${ref(end)}`);
            bounds.push([start, end]);
          }
        }
        spans.forEach((span, index) => {
          model.newDefinedName(`SPAN_${index}`, null, `Sheet1!${span}`);
          model.setUserInput(0, 40 + index, 30, `=SUM(${span})`);
        });
        if (axis === "row") model.moveRows(0, at, count, delta);
        else model.moveColumns(0, at, count, delta);
        const names = new Map(model.getDefinedNameList().map((name) => [name.name, name.formula]));
        const followed = spans.map((_, index) => names.get(`SPAN_${index}`));
        const formulas = spans.map((_, index) =>
          model.getCellContent(0, 40 + index, 30).replace(/^=SUM\((.*)\)$/, "Sheet1!$1")
        );
        const low = Math.min(at, at + delta);
        const high = Math.max(at + count - 1, at + count - 1 + delta);
        const expected = spans.map((span, index) => {
          const [start, end] = bounds[index];
          return start <= low && end >= high ? `Sheet1!${span}` : formulas[index];
        });
        expect(followed).toEqual(expected);
      }
    }
  );
});

describe("charts", () => {
  function ranges(charts: Charts) {
    return charts.map(({ id, range }) => [id, range && [range.r1, range.r2]]);
  }

  it("follow their cells and keep their other fields", () => {
    const engine = seeded();
    engine.model.insertRows(0, 2, 2);
    expect(engine.getCharts()).toEqual([{ ...chart("a", 1, 5), title: "Chart a" }]);
    engine.model.insertRows(1, 1, 4);
    expect(ranges(engine.getCharts())).toEqual([["a", [1, 5]]]);
  });

  it("stay without a range when all their cells are deleted", () => {
    const engine = seeded();
    engine.model.deleteRows(0, 1, 3);
    expect(ranges(engine.getCharts())).toEqual([["a", null]]);
    engine.model.undo();
    expect(ranges(engine.getCharts())).toEqual([["a", [1, 3]]]);
  });

  it("go with their Sheet, and come back on undo", () => {
    const engine = seeded();
    const placedElsewhere = { ...chart("b", 1, 2), sheetId: 2 };
    engine.setCharts([...engine.getCharts(), placedElsewhere]);
    engine.model.deleteSheet(0);
    expect(engine.getCharts()).toEqual([{ ...placedElsewhere, range: null }]);
    engine.model.undo();
    expect(engine.getCharts()).toEqual([chart("a", 1, 3), placedElsewhere]);
  });

  it("keep a Threshold on the cell it reads, and undo restores it", () => {
    const at = (row: number) => ({
      thresholds: [
        { id: "t", label: "Cap", value: { sheetId: 1, row, column: 1 } },
        { id: "n", label: "Fixed", value: 7 },
      ],
    });
    const engine = seeded();
    engine.setCharts([{ ...chart("a", 1, 3), ...at(2) }]);
    engine.model.insertRows(0, 1, 2);
    expect(engine.getCharts()[0]).toMatchObject(at(4));
    engine.model.deleteRows(0, 4, 1);
    expect(engine.getCharts()[0].thresholds).toMatchObject([{ value: null }, { value: 7 }]);
    engine.model.undo();
    engine.model.undo();
    expect(engine.getCharts()[0]).toMatchObject(at(2));
  });

  it("are part of the snapshot", () => {
    const engine = seeded();
    const { bytes, charts } = engine.snapshot();
    expect(charts).toEqual([chart("a", 1, 3)]);
    expect(Model.fromBytes(bytes, "en").getCellContent(0, 1, 1)).toBe("10");
  });
});

describe("filling from one cell", () => {
  function fill(source: string, run: (model: Model) => void) {
    const { model } = createEngine(new Model("Test", "en", "UTC", "en"));
    model.setUserInput(0, 5, 5, source);
    model.updateRangeStyle(area(5, 5), "font.b", "true");
    run(model);
    return model;
  }
  function rowsOf(model: Model, from: number, to: number) {
    return Array.from({ length: to - from + 1 }, (_, i) => model.getCellContent(0, from + i, 5));
  }
  function columnsOf(model: Model, from: number, to: number) {
    return Array.from({ length: to - from + 1 }, (_, i) => model.getCellContent(0, 5, from + i));
  }

  it("counts up and down in rows and columns, with the source's style", () => {
    const down = fill("Level 3", (m) => m.autoFillRows(area(5, 5), 7));
    expect(rowsOf(down, 5, 8)).toEqual(["Level 3", "Level 4", "Level 5", ""]);
    expect(down.getCellStyle(0, 7, 5).style.font.b).toBe(true);
    const up = fill("Day 02", (m) => m.autoFillRows(area(5, 5), 1));
    expect(rowsOf(up, 1, 5)).toEqual(["Day 00", "Day 00", "Day 00", "Day 01", "Day 02"]);
    const right = fill("Q10", (m) => m.autoFillColumns(area(5, 5), 7));
    expect(columnsOf(right, 5, 7)).toEqual(["Q10", "Q11", "Q12"]);
    const left = fill("Q10", (m) => m.autoFillColumns(area(5, 5), 3));
    expect(columnsOf(left, 3, 5)).toEqual(["Q8", "Q9", "Q10"]);
  });

  it.each([
    ["5", ["5", "5"]],
    ["2026-01-01", ["2026-01-01", "2026-01-01"]],
    ["=A1", ["=A2", "=A3"]],
    ['="Level 1"', ['="Level 1"', '="Level 1"']],
  ])("leaves %s to the engine", (source, expected) => {
    expect(
      rowsOf(
        fill(source, (m) => m.autoFillRows(area(5, 5), 7)),
        6,
        7
      )
    ).toEqual(expected);
  });

  it("leaves a series of two cells to the engine", () => {
    const model = fill("Level 2", (m) => {
      m.setUserInput(0, 6, 5, "Level 4");
      m.autoFillRows(area(5, 5, 2), 8);
    });
    expect(rowsOf(model, 5, 8)).toEqual(["Level 2", "Level 4", "Level 6", "Level 8"]);
  });

  it("recalculates formulas that read the filled cells", () => {
    const model = fill("Level 1", (m) => {
      m.setUserInput(0, 1, 1, '=E7&"!"');
      m.autoFillRows(area(5, 5), 7);
    });
    expect(model.getFormattedCellValue(0, 1, 1)).toBe("Level 3!");
  });
});

describe("paused evaluation", () => {
  it("keeps history working and calculates on resume", () => {
    const engine = seeded();
    const { model } = engine;
    const before = state(engine);
    const changed = vi.fn();
    engine.onChange(changed);
    model.pauseEvaluation();
    expect(changed).not.toHaveBeenCalled();
    model.setUserInput(0, 2, 1, "7");
    model.insertRows(0, 1, 1);
    model.setUserInput(0, 9, 9, "=1+1");
    expect(model.getFormattedCellValue(0, 9, 9)).not.toBe("2");
    model.resumeEvaluation();
    expect(model.getFormattedCellValue(0, 9, 9)).toBe("2");
    expect(model.getFormattedCellValue(0, 2, 5)).toBe("14");
    expect(changed).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 3; i += 1) model.undo();
    expect(state(engine)).toEqual(before);
  });
});

describe("undo memory", () => {
  it("drops the oldest copies over the budget and still undoes the newest edits", () => {
    const model = new Model("Test", "en", "UTC", "en");
    model.setUserInput(0, 1, 1, "first");
    const copyBytes = model.toBytes().length;
    createEngine(model, [], { maxForkBytes: copyBytes * 3.5 });
    for (let i = 0; i < 10; i += 1) model.insertRows(0, 1, 1);
    let undone = 0;
    while (model.canUndo()) {
      model.undo();
      undone += 1;
    }
    expect(undone).toBeGreaterThanOrEqual(2);
    expect(undone).toBeLessThan(10);
    expect(model.getCellContent(0, 11 - undone, 1)).toBe("first");
  });

  it("keeps the newest copy even when it alone is over the budget", () => {
    const model = new Model("Test", "en", "UTC", "en");
    model.setUserInput(0, 1, 1, "first");
    createEngine(model, [], { maxForkBytes: 1 });
    model.insertRows(0, 1, 1);
    model.insertRows(0, 1, 1);
    model.undo();
    expect(model.getCellContent(0, 2, 1)).toBe("first");
    expect(model.canUndo()).toBe(false);
  });
});
