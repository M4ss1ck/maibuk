import { columnNameFromNumber, Model } from "@ironcalc/wasm";
import type { Chart, SheetCell, SheetRange } from "../charts";
import { type CellRange, LAST_COLUMN, LAST_ROW } from "./refs";

const NUMBER_CELL = 1;
const RAW_FORMAT = `0.${"0".repeat(16)}E+00`;
const DATE_FORMAT = /[dmyhs]/i;
const FORMAT_LITERALS = /"[^"]*"|\[[^\]]*\]|\\./g;

export interface ChartSeries {
  name: string;
  values: (number | null)[];
}

export interface ChartThreshold {
  label: string;
  value: number;
}

export interface ChartData {
  labels: string[];
  series: ChartSeries[];
  thresholds: ChartThreshold[];
}

export type HeaderFlags = Pick<Chart, "headerRow" | "headerColumn">;

interface Cell {
  text: string;
  value: number | null;
}

type Reader = (sheet: number, row: number, column: number) => number | null;

export function sheetIndex(model: Model, sheetId: number): number {
  return model.getWorksheetsProperties().findIndex((sheet) => sheet.sheet_id === sheetId);
}

function withReader<T>(model: Model, use: (read: Reader) => T): T {
  let scratch: Model | null = null;

  function rawValue(sheet: number, row: number, column: number): number {
    if (scratch === null) {
      scratch = Model.fromBytes(model.toBytes(), "en");
      scratch.setLocale("en");
    }
    const cell = { sheet, row, column, width: 1, height: 1 };
    scratch.updateRangeStyle(cell, "num_fmt", RAW_FORMAT);
    return Number(scratch.getFormattedCellValue(sheet, row, column));
  }

  try {
    return use((sheet, row, column) => {
      if (model.getCellType(sheet, row, column) !== NUMBER_CELL) return null;
      const content = model.getCellContent(sheet, row, column);
      if (content === "") return null;
      const typed = Number(content);
      const value = Number.isNaN(typed) ? rawValue(sheet, row, column) : typed;
      return Number.isFinite(value) ? value : null;
    });
  } finally {
    (scratch as Model | null)?.free();
  }
}

export function usedRange(model: Model, sheet: number, range: CellRange): CellRange | null {
  if (range.r2 < LAST_ROW && range.c2 < LAST_COLUMN) return range;
  let lastRow = 0;
  let lastColumn = 0;
  for (let column = range.c1; column <= range.c2; column += 1) {
    for (const row of model.getRowsWithData(sheet, column)) {
      if (row < range.r1 || row > range.r2) continue;
      lastRow = Math.max(lastRow, row);
      lastColumn = column;
    }
  }
  if (lastRow === 0) return null;
  return {
    ...range,
    r2: range.r2 === LAST_ROW ? lastRow : range.r2,
    c2: range.c2 === LAST_COLUMN ? lastColumn : range.c2,
  };
}

function readCells(model: Model, sheet: number, range: CellRange, read: Reader): Cell[][] {
  const rows: Cell[][] = [];
  for (let row = range.r1; row <= range.r2; row += 1) {
    const cells: Cell[] = [];
    for (let column = range.c1; column <= range.c2; column += 1) {
      cells.push({
        text: model.getFormattedCellValue(sheet, row, column),
        value: read(sheet, row, column),
      });
    }
    rows.push(cells);
  }
  return rows;
}

function readThresholds(model: Model, chart: Chart, read: Reader): ChartThreshold[] {
  if (chart.type === "radar") return [];
  const valueAt = ({ sheetId, row, column }: SheetCell) => {
    const sheet = sheetIndex(model, sheetId);
    return sheet < 0 ? null : read(sheet, row, column);
  };
  return chart.thresholds.flatMap(({ label, value }) => {
    const resolved = typeof value === "object" && value !== null ? valueAt(value) : value;
    return resolved === null ? [] : [{ label, value: resolved }];
  });
}

export function readChartData(model: Model, chart: Chart): ChartData | null {
  const { range } = chart;
  const sheet = range === null ? -1 : sheetIndex(model, range.sheetId);
  if (range === null || sheet < 0) return null;
  return withReader(model, (read) => {
    const thresholds = readThresholds(model, chart, read);
    const used = usedRange(model, sheet, range);
    if (used === null) return { labels: [], series: [], thresholds };

    const cells = readCells(model, sheet, used, read);
    const isByColumn = chart.orientation === "columns";
    const lanes = isByColumn ? cells[0].map((_, column) => cells.map((row) => row[column])) : cells;
    const hasLabels = isByColumn ? chart.headerColumn : chart.headerRow;
    const hasNames = isByColumn ? chart.headerRow : chart.headerColumn;
    const start = hasNames ? 1 : 0;
    const laneName = (lane: number) =>
      isByColumn ? columnNameFromNumber(used.c1 + lane) : String(used.r1 + lane);

    const labels = lanes[0].slice(start).map((cell, i) => (hasLabels ? cell.text : String(i + 1)));
    const series = lanes.flatMap((lane, i) => {
      if (hasLabels && i === 0) return [];
      const name = (hasNames && lane[0].text) || laneName(i);
      return [{ name, values: lane.slice(start).map((cell) => cell.value) }];
    });
    return { labels, series, thresholds };
  });
}

function isDate(model: Model, sheet: number, row: number, column: number): boolean {
  const format = model.getCellStyle(sheet, row, column).style.num_fmt;
  return DATE_FORMAT.test(format.replace(FORMAT_LITERALS, "").replace(/general/i, ""));
}

function countsUp(cells: readonly Cell[]): boolean {
  return (
    cells.length > 2 &&
    cells.every(
      ({ value }, i) => value !== null && (i === 0 || value === Number(cells[i - 1].value) + 1)
    )
  );
}

export function detectHeaders(model: Model, range: SheetRange): HeaderFlags {
  const none = { headerRow: false, headerColumn: false };
  const sheet = sheetIndex(model, range.sheetId);
  const used = sheet < 0 ? null : usedRange(model, sheet, range);
  if (used === null) return none;
  const cells = withReader(model, (read) => readCells(model, sheet, used, read));

  const isText = ({ text, value }: Cell) => text !== "" && value === null;
  const isHeading = (lane: Cell[], isLabel: (cell: Cell, at: number) => boolean) =>
    lane.some(isLabel) && lane.every((cell, at) => cell.text === "" || isLabel(cell, at));
  const hasNumbers = (rows: Cell[][]) =>
    rows.some((row) => row.some(({ value }) => value !== null));

  const top = cells[0].length > 1 ? cells[0].slice(1) : cells[0];
  const headerRow = isHeading(top, isText) && hasNumbers(cells.slice(1));
  const body = headerRow ? cells.slice(1) : cells;
  const firstRow = used.r1 + (headerRow ? 1 : 0);
  const side = body.map((row) => row[0]);
  const isLabel = (cell: Cell, i: number) =>
    isText(cell) || (cell.value !== null && isDate(model, sheet, firstRow + i, used.c1));
  const headerColumn =
    hasNumbers(body.map((row) => row.slice(1))) &&
    (isHeading(side, isLabel) || (headerRow && countsUp(side)));
  return { headerRow, headerColumn };
}

export function dataRegion(model: Model, sheet: number, row: number, column: number): CellRange {
  const range = { r1: row, c1: column, r2: row, c2: column };
  const hasData = (r1: number, c1: number, r2: number, c2: number) => {
    for (let r = Math.max(1, r1); r <= Math.min(LAST_ROW, r2); r += 1) {
      for (let c = Math.max(1, c1); c <= Math.min(LAST_COLUMN, c2); c += 1) {
        if (model.getFormattedCellValue(sheet, r, c) !== "") return true;
      }
    }
    return false;
  };
  for (let grew = true; grew; ) {
    const { r1, c1, r2, c2 } = range;
    if (hasData(r1 - 1, c1 - 1, r1 - 1, c2 + 1)) range.r1 -= 1;
    if (hasData(r2 + 1, c1 - 1, r2 + 1, c2 + 1)) range.r2 += 1;
    if (hasData(r1 - 1, c1 - 1, r2 + 1, c1 - 1)) range.c1 -= 1;
    if (hasData(r1 - 1, c2 + 1, r2 + 1, c2 + 1)) range.c2 += 1;
    grew = r1 !== range.r1 || c1 !== range.c1 || r2 !== range.r2 || c2 !== range.c2;
  }
  while (range.r1 < range.r2 && !hasData(range.r1, range.c1, range.r1, range.c2)) range.r1 += 1;
  while (range.r1 < range.r2 && !hasData(range.r2, range.c1, range.r2, range.c2)) range.r2 -= 1;
  while (range.c1 < range.c2 && !hasData(range.r1, range.c1, range.r2, range.c1)) range.c1 += 1;
  while (range.c1 < range.c2 && !hasData(range.r1, range.c2, range.r2, range.c2)) range.c2 -= 1;
  return range;
}
