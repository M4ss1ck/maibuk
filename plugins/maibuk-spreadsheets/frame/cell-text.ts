import type { Model } from "@ironcalc/wasm";
import { columnNameFromNumber } from "@ironcalc/wasm";

export function selectionText(model: Model): string {
  const [r1, c1, r2, c2] = model.getSelectedView().range;
  const cell = (row: number, column: number) => `${columnNameFromNumber(column)}${row}`;
  const first = cell(Math.min(r1, r2), Math.min(c1, c2));
  const last = cell(Math.max(r1, r2), Math.max(c1, c2));
  return first === last ? first : `${first}:${last}`;
}

export function announcement(model: Model, emptyLabel: string): string {
  const { sheet, row, column } = model.getSelectedView();
  const value = model.getFormattedCellValue(sheet, row, column);
  const content = model.getCellContent(sheet, row, column);
  const parts = [selectionText(model), value === "" ? emptyLabel : value];
  if (content.startsWith("=")) parts.push(content);
  return parts.join(", ");
}
