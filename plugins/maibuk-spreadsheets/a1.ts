import type { SheetCell, SheetRange } from "./charts";
import { formatTarget, parseTarget } from "./frame/refs";
import { baseLanguage } from "./i18n";

export interface SheetName {
  id: number;
  name: string;
}

export type RangeResult =
  { ok: true; range: SheetRange } | { ok: false; reason: "empty" | "invalid" | "no-sheet" };

/** Reads `A1:C10` or `Sheet!A1:C10`; a range without a Sheet belongs to `homeSheetId`. */
export function parseRange(
  text: string,
  sheets: readonly SheetName[],
  homeSheetId: number
): RangeResult {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, reason: "empty" };
  const isQualified = trimmed.includes("!");
  const target = parseTarget(isQualified ? trimmed : `Home!${trimmed}`);
  if (target === null) return { ok: false, reason: "invalid" };
  const wanted = target.sheet.toLocaleLowerCase();
  const sheetId = isQualified
    ? sheets.find(({ name }) => name.toLocaleLowerCase() === wanted)?.id
    : homeSheetId;
  if (sheetId === undefined) return { ok: false, reason: "no-sheet" };
  return { ok: true, range: { sheetId, ...target.range } };
}

export function formatRange(
  range: SheetRange,
  sheets: readonly SheetName[],
  homeSheetId: number
): string {
  const name = sheets.find(({ id }) => id === range.sheetId)?.name;
  if (name === undefined) return "";
  const full = formatTarget(name, range);
  const at = full.lastIndexOf("!");
  const cells = full.slice(at + 1).replaceAll("$", "");
  return range.sheetId === homeSheetId ? cells : `${full.slice(0, at + 1)}${cells}`;
}

function decimalSeparator(language: string): "," | "." {
  return baseLanguage(language) === "es" ? "," : ".";
}

export function formatValue(
  value: number | SheetCell | null,
  language: string,
  sheets: readonly SheetName[],
  homeSheetId: number
): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value).replace(".", decimalSeparator(language));
  const { sheetId, row, column } = value;
  const cell = { sheetId, r1: row, c1: column, r2: row, c2: column };
  return formatRange(cell, sheets, homeSheetId);
}

/** A number in the author's language, or a single cell; null when it is neither. */
export function parseValue(
  text: string,
  language: string,
  sheets: readonly SheetName[],
  homeSheetId: number
): number | SheetCell | null {
  const trimmed = text.trim();
  const number = decimalSeparator(language) === "," ? /^-?\d+(,\d+)?$/ : /^-?\d+(\.\d+)?$/;
  if (number.test(trimmed)) return Number(trimmed.replace(",", "."));
  const parsed = parseRange(trimmed, sheets, homeSheetId);
  if (!parsed.ok) return null;
  const { sheetId, r1, c1, r2, c2 } = parsed.range;
  return r1 === r2 && c1 === c2 ? { sheetId, row: r1, column: c1 } : null;
}
