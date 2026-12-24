import type { Model } from "@ironcalc/wasm";
import { toCsv } from "../csv";
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, type TableResult } from "../frame-protocol";
import { usedRange } from "./chart-data";
import type { CellRange } from "./refs";

const LAST_ROW = 1_048_576;
const LAST_COLUMN = 16_384;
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
    )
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

export function rangeTable(model: Model): TableResult {
  const sheet = model.getSelectedSheet();
  const selected = selectedRange(model);
  const isFull = selected.r2 === LAST_ROW || selected.c2 === LAST_COLUMN;
  const range = isFull ? usedRange(model, sheet, selected) : selected;
  if (range === null) return { status: "empty" };
  const { r1, c1, r2, c2 } = range;
  if (r2 - r1 >= MAX_TABLE_ROWS || c2 - c1 >= MAX_TABLE_COLUMNS) return { status: "too-large" };

  const spans = new Map<string, { anchor: [number, number]; columns: number; rows: number }>();
  const covered = new Set<string>();
  for (const merge of model.getMergedCells(sheet)) {
    const top = Math.max(merge.row, r1);
    const left = Math.max(merge.column, c1);
    const bottom = Math.min(merge.row + merge.height - 1, r2);
    const right = Math.min(merge.column + merge.width - 1, c2);
    if (top > bottom || left > right) continue;
    for (let row = top; row <= bottom; row += 1) {
      for (let column = left; column <= right; column += 1) covered.add(`${row}:${column}`);
    }
    covered.delete(`${top}:${left}`);
    spans.set(`${top}:${left}`, {
      anchor: [merge.row, merge.column],
      rows: bottom - top + 1,
      columns: right - left + 1,
    });
  }

  let hasText = false;
  const rows: { text: string; isBold: boolean; span: string; align: string; italic: boolean }[][] =
    [];
  for (let row = r1; row <= r2; row += 1) {
    const cells: (typeof rows)[number] = [];
    for (let column = c1; column <= c2; column += 1) {
      const key = `${row}:${column}`;
      if (covered.has(key)) continue;
      const merge = spans.get(key);
      const [atRow, atColumn] = merge?.anchor ?? [row, column];
      const text = model.getFormattedCellValue(sheet, atRow, atColumn);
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
