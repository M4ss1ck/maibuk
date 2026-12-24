import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import init, { Model } from "@ironcalc/wasm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Chart, SheetRange } from "../charts";
import { dataRegion, detectHeaders, readChartData } from "./chart-data";

beforeAll(async () => {
  const path = createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm");
  await init({ module_or_path: readFileSync(path) });
});

function sheetOf(rows: string[][]): Model {
  const model = new Model("Test", "en", "UTC", "en");
  rows.forEach((row, r) => {
    row.forEach((input, c) => {
      model.setUserInput(0, r + 1, c + 1, input);
    });
  });
  return model;
}

function range(r2: number, c2: number, r1 = 1, c1 = 1): SheetRange {
  return { sheetId: 1, r1, c1, r2, c2 };
}

function chart(over: Partial<Chart> = {}): Chart {
  return {
    id: "c",
    sheetId: 1,
    range: range(3, 3),
    type: "line",
    title: "",
    x: 0,
    y: 0,
    w: 480,
    h: 300,
    headerRow: true,
    headerColumn: true,
    orientation: "columns",
    horizontal: false,
    stacked: false,
    thresholds: [],
    ...over,
  };
}

const STATS = [
  ["Level", "HP", "Attack"],
  ["Level 1", "10", "3"],
  ["Level 2", "18", "5"],
];

const valuesOf = (model: Model, over: Partial<Chart>) =>
  readChartData(model, chart({ headerRow: false, headerColumn: false, ...over }))?.series.map(
    ({ values }) => values
  );

describe("reading a Chart's cells", () => {
  it("makes one series for each column", () => {
    expect(readChartData(sheetOf(STATS), chart())).toEqual({
      labels: ["Level 1", "Level 2"],
      series: [
        { name: "HP", values: [10, 18] },
        { name: "Attack", values: [3, 5] },
      ],
      thresholds: [],
    });
  });

  it("makes one series for each row", () => {
    expect(readChartData(sheetOf(STATS), chart({ orientation: "rows" }))).toMatchObject({
      labels: ["HP", "Attack"],
      series: [
        { name: "Level 1", values: [10, 3] },
        { name: "Level 2", values: [18, 5] },
      ],
    });
  });

  it("numbers the points and names the series by column when there are no headers", () => {
    const over = { headerRow: false, headerColumn: false, range: range(3, 3, 2, 2) };
    expect(readChartData(sheetOf(STATS), chart(over))).toMatchObject({
      labels: ["1", "2"],
      series: [{ name: "B" }, { name: "C" }],
    });
  });

  it("leaves a gap for blank, text, error and true or false cells, never 0", () => {
    const model = sheetOf([["1"], [""], ["n/a"], ["=1/0"], ["TRUE"], ['=""'], ["0"]]);
    expect(valuesOf(model, { range: range(7, 1) })).toEqual([[1, null, null, null, null, null, 0]]);
  });

  it.each(["en", "de"])("reads raw values whatever the format, in locale %s", (locale) => {
    const model = sheetOf([["=1/3"], ["50%"], ["$1,234.567"], ["=A1*1000000"], ["=-0.000001/7"]]);
    model.setLocale(locale);
    const [values] = valuesOf(model, { range: range(5, 1) }) ?? [];
    [1 / 3, 0.5, 1234.567, 1e6 / 3, -1e-6 / 7].forEach((expected, i) => {
      expect(Number(values[i]) / expected).toBeCloseTo(1, 12);
    });
  });

  it("does not change the Spreadsheet it reads", () => {
    const model = sheetOf([["=1/3"]]);
    model.flushSendQueue();
    const before = model.toBytes();
    valuesOf(model, { range: range(1, 1) });
    expect(model.toBytes()).toEqual(before);
    expect(model.flushSendQueue()).toHaveLength(1);
  });

  it("stops a whole-column range at the last cell with data", () => {
    expect(valuesOf(sheetOf(STATS), { range: range(1_048_576, 2, 1, 2) })).toEqual([
      [null, 10, 18],
    ]);
    expect(valuesOf(sheetOf(STATS), { range: range(2, 16_384, 2) })).toHaveLength(3);
    expect(valuesOf(sheetOf([]), { range: range(1_048_576, 16_384) })).toEqual([]);
  });

  it("has no data once its cells are deleted", () => {
    expect(readChartData(sheetOf(STATS), chart({ range: null }))).toBeNull();
    expect(
      readChartData(sheetOf(STATS), chart({ range: { ...range(1, 1), sheetId: 9 } }))
    ).toBeNull();
  });

  it("takes a Threshold from a number or a cell, and skips one without a number", () => {
    const thresholds = [
      { id: "1", label: "Cap", value: 20 },
      { id: "2", label: "Boss", value: { sheetId: 1, row: 2, column: 2 } },
      { id: "3", label: "Text", value: { sheetId: 1, row: 1, column: 1 } },
      { id: "4", label: "Deleted", value: null },
    ];
    expect(readChartData(sheetOf(STATS), chart({ thresholds }))?.thresholds).toEqual([
      { label: "Cap", value: 20 },
      { label: "Boss", value: 10 },
    ]);
  });
});

describe("finding headers", () => {
  const cases: [string, string[][], boolean, boolean][] = [
    ["text above and beside numbers", STATS, true, true],
    [
      "numbers only",
      [
        ["1", "2"],
        ["3", "4"],
      ],
      false,
      false,
    ],
    [
      "text above numbers",
      [
        ["HP", "MP"],
        ["1", "7"],
        ["9", "4"],
      ],
      true,
      false,
    ],
    [
      "text beside numbers",
      [
        ["Ana", "2"],
        ["Leo", "4"],
      ],
      false,
      true,
    ],
    ["one titled column", [["HP"], ["1"], ["2"]], true, false],
    ["one row with a name", [["HP", "1", "2"]], false, true],
    [
      "dates beside numbers",
      [
        ["2024-01-02", "2"],
        ["2024-01-09", "4"],
      ],
      false,
      true,
    ],
    [
      "a counted Level column",
      [
        ["Level", "HP"],
        ["1", "5"],
        ["2", "9"],
        ["3", "20"],
      ],
      true,
      true,
    ],
    [
      "text only",
      [
        ["a", "b"],
        ["c", "d"],
      ],
      false,
      false,
    ],
  ];
  it.each(cases)("%s", (_name, rows, headerRow, headerColumn) => {
    const found = detectHeaders(sheetOf(rows), range(rows.length, rows[0].length));
    expect(found).toEqual({ headerRow, headerColumn });
  });
});

it("grows from one cell to the block of data around it", () => {
  const model = sheetOf([[], ["", "a", "b"], ["", "1", ""], ["", "", "2"], [], ["", "far"]]);
  expect(dataRegion(model, 0, 3, 2)).toEqual({ r1: 2, c1: 2, r2: 4, c2: 3 });
  expect(dataRegion(model, 0, 9, 9)).toEqual({ r1: 9, c1: 9, r2: 9, c2: 9 });
});

describe("a chart suggested from the blank cell under the data", () => {
  it("leaves the blank row out and takes a counting first column as labels", () => {
    const model = new Model("Test", "en", "UTC", "en");
    const rows = [
      ["Level", "HP"],
      ["1", "20"],
      ["2", "35"],
      ["3", "55"],
    ];
    rows.forEach((cells, r) => {
      cells.forEach((text, c) => {
        model.setUserInput(0, r + 1, c + 1, text);
      });
    });
    const region = dataRegion(model, 0, 5, 1);
    expect(region).toEqual({ r1: 1, c1: 1, r2: 4, c2: 2 });
    const [{ sheet_id: sheetId }] = model.getWorksheetsProperties();
    expect(detectHeaders(model, { ...region, sheetId })).toEqual({
      headerRow: true,
      headerColumn: true,
    });
  });

  it("stays on the cell when nothing touches it", () => {
    const model = new Model("Test", "en", "UTC", "en");
    expect(dataRegion(model, 0, 5, 3)).toEqual({ r1: 5, c1: 3, r2: 5, c2: 3 });
  });
});
