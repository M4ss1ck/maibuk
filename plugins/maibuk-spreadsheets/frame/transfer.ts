import type { Model } from "@ironcalc/wasm";
import { numberFormat, toCsv } from "../csv";
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, type TableResult } from "../frame-protocol";
import { usedRange } from "./chart-data";
import { type CellRange, LAST_COLUMN, LAST_ROW } from "./refs";

const ALIGNMENTS = new Set(["left", "center", "right", "justify"]);

export function sheetCsv(model: Model): string {
  const sheet = model.getSelectedSheet();
  let lastRow = 0;
  let lastColumn = 0;
  for (let column = 1; column <= LAST_COLUMN; column += 1) {
    for (const row of model.getRowsWithData(sheet, column)) {
      if (model.getFormattedCellValue(sheet, row, column) === "") continue;
      lastRow = Math.max(lastRow, row);
      lastColumn = column;
    }
  }
  return toCsv(
    Array.from({ length: lastRow }, (_, row) =>
      Array.from({ length: lastColumn }, (_, column) =>
        model.getFormattedCellValue(sheet, row + 1, column + 1)
      )
    ),
    numberFormat(model.getLocale()).decimal === "," ? "," : "."
  );
}

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replace(/\r?\n/g, "<br>");

function selectedRange(model: Model): CellRange {
  const [r1, c1, r2, c2] = model.getSelectedView().range;
  return {
    r1: Math.min(r1, r2),
    c1: Math.min(c1, c2),
    r2: Math.max(r1, r2),
    c2: Math.max(c1, c2),
  };
}

function shownIndexes(
  first: number,
  last: number,
  limit: number,
  isShown: (index: number) => boolean
): number[] {
  const shown: number[] = [];
  for (let index = first; index <= last && shown.length <= limit; index += 1) {
    if (isShown(index)) shown.push(index);
  }
  return shown;
}

export function rangeTable(model: Model): TableResult {
  const sheet = model.getSelectedSheet();
  const selected = selectedRange(model);
  const isFull = selected.r2 === LAST_ROW || selected.c2 === LAST_COLUMN;
  const range = isFull ? usedRange(model, sheet, selected) : selected;
  if (range === null) return { status: "empty" };
  const { r1, c1, r2, c2 } = range;
  const isRowShown = (row: number) => model.getRowHeight(sheet, row) > 0;
  const isColumnShown = (column: number) => model.getColumnWidth(sheet, column) > 0;
  const shownRows = shownIndexes(r1, r2, MAX_TABLE_ROWS, isRowShown);
  const shownColumns = shownIndexes(c1, c2, MAX_TABLE_COLUMNS, isColumnShown);
  if (shownRows.length > MAX_TABLE_ROWS || shownColumns.length > MAX_TABLE_COLUMNS) {
    return { status: "too-large" };
  }
  if (shownRows.length === 0 || shownColumns.length === 0) return { status: "empty" };

  const spans = new Map<string, { anchor: [number, number]; columns: number; rows: number }>();
  const covered = new Set<string>();
  for (const merge of model.getMergedCells(sheet)) {
    const lastRow = merge.row + merge.height - 1;
    const lastColumn = merge.column + merge.width - 1;
    const rows = shownRows.filter((row) => row >= merge.row && row <= lastRow);
    const columns = shownColumns.filter((column) => column >= merge.column && column <= lastColumn);
    if (rows.length === 0 || columns.length === 0) continue;
    for (const row of rows) for (const column of columns) covered.add(`${row}:${column}`);
    const first = `${rows[0]}:${columns[0]}`;
    covered.delete(first);
    spans.set(first, {
      anchor: [merge.row, merge.column],
      rows: rows.length,
      columns: columns.length,
    });
  }

  let hasText = false;
  const rows: { text: string; isBold: boolean; span: string; align: string; italic: boolean }[][] =
    [];
  for (const row of shownRows) {
    const cells: (typeof rows)[number] = [];
    for (const column of shownColumns) {
      const key = `${row}:${column}`;
      if (covered.has(key)) continue;
      const merge = spans.get(key);
      const [atRow, atColumn] = merge?.anchor ?? [row, column];
      const isShown = isRowShown(atRow) && isColumnShown(atColumn);
      const text = isShown ? model.getFormattedCellValue(sheet, atRow, atColumn) : "";
      const style = model.getCellStyle(sheet, atRow, atColumn).style;
      const horizontal = style.alignment?.horizontal ?? "";
      hasText ||= text !== "";
      cells.push({
        text,
        isBold: style.font.b,
        italic: style.font.i,
        align: ALIGNMENTS.has(horizontal) ? ` style="text-align: ${horizontal}"` : "",
        span: `${merge && merge.columns > 1 ? ` colspan="${merge.columns}"` : ""}${
          merge && merge.rows > 1 ? ` rowspan="${merge.rows}"` : ""
        }`,
      });
    }
    rows.push(cells);
  }
  if (!hasText) return { status: "empty" };

  const headed = rows[0].filter((cell) => cell.text !== "");
  const hasHeader = headed.length > 0 && headed.every((cell) => cell.isBold);
  const body = rows.map((cells, index) => {
    const tag = index === 0 && hasHeader ? "th" : "td";
    const written = cells.map((cell) => {
      let text = escapeHtml(cell.text);
      if (text !== "" && cell.italic) text = `<em>${text}</em>`;
      if (text !== "" && cell.isBold) text = `<strong>${text}</strong>`;
      return `<${tag}${cell.span}><p${cell.align}>${text}</p></${tag}>`;
    });
    return `<tr>${written.join("")}</tr>`;
  });
  return { status: "ok", html: `<table><tbody>${body.join("")}</tbody></table>` };
}
