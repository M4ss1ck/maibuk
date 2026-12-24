import type { CellRange } from "./frame/refs";

export const CHART_TYPES = ["line", "bar", "radar"] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export const MIN_CHART_WIDTH = 160;
export const MIN_CHART_HEIGHT = 120;

export interface SheetRange extends CellRange {
  sheetId: number;
}

export interface SheetCell {
  sheetId: number;
  row: number;
  column: number;
}

export interface SheetChart {
  id: string;
  sheetId: number;
  range: SheetRange | null;
  [field: string]: unknown;
}

export interface Threshold {
  id: string;
  label: string;
  value: number | SheetCell | null;
  [field: string]: unknown;
}

export interface Chart extends SheetChart {
  type: ChartType;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  headerRow: boolean;
  headerColumn: boolean;
  orientation: "columns" | "rows";
  horizontal: boolean;
  stacked: boolean;
  thresholds: Threshold[];
}

/** `crypto.randomUUID` is missing in the Plugin Worker and Frame, which are not secure contexts. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasPositions(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => Number.isSafeInteger(value[key]) && Number(value[key]) >= 1);
}

export function isSheetChart(value: unknown): value is SheetChart {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !Number.isSafeInteger(value.sheetId)) return false;
  const { range } = value;
  if (range === null) return true;
  return (
    isRecord(range) &&
    Number.isSafeInteger(range.sheetId) &&
    hasPositions(range, ["r1", "c1", "r2", "c2"])
  );
}

function isSheetCell(value: unknown): value is SheetCell {
  return (
    isRecord(value) && Number.isSafeInteger(value.sheetId) && hasPositions(value, ["row", "column"])
  );
}

function isThreshold(value: unknown): value is Threshold {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.label === "string" &&
    (value.value === null || Number.isFinite(value.value) || isSheetCell(value.value))
  );
}

export function isChart(value: unknown): value is Chart {
  return (
    isSheetChart(value) &&
    (CHART_TYPES as readonly unknown[]).includes(value.type) &&
    typeof value.title === "string" &&
    [value.x, value.y].every((at) => Number.isFinite(at) && Number(at) >= 0) &&
    [value.w, value.h].every((size) => Number.isFinite(size) && Number(size) > 0) &&
    [value.headerRow, value.headerColumn, value.horizontal, value.stacked].every(
      (flag) => typeof flag === "boolean"
    ) &&
    (value.orientation === "columns" || value.orientation === "rows") &&
    Array.isArray(value.thresholds) &&
    value.thresholds.every(isThreshold)
  );
}

export function remapChart(
  chart: SheetChart,
  sheetId: number,
  remap: (range: CellRange) => CellRange | null
): SheetChart {
  const next = { ...chart };
  if (chart.range?.sheetId === sheetId) {
    const range = remap(chart.range);
    next.range = range && { ...range, sheetId };
  }
  if (Array.isArray(chart.thresholds)) {
    next.thresholds = chart.thresholds.map((threshold: unknown) => {
      if (!isThreshold(threshold) || !isSheetCell(threshold.value)) return threshold;
      const { row, column } = threshold.value;
      if (threshold.value.sheetId !== sheetId) return threshold;
      const range = remap({ r1: row, c1: column, r2: row, c2: column });
      return { ...threshold, value: range && { sheetId, row: range.r1, column: range.c1 } };
    });
  }
  return next;
}
