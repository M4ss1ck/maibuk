import { type Chart, isChart, isRecord, isSheetChart, type SheetChart } from "./charts";

export const FRAME_COMMANDS = ["undo", "redo"] as const;
export type FrameCommand = (typeof FRAME_COMMANDS)[number];

export const FRAME_FAILURES = ["unreadable", "engine"] as const;
export type FrameFailure = (typeof FRAME_FAILURES)[number];

export interface LoadMessage {
  kind: "load";
  id: string;
  bytes: Uint8Array | null;
  charts: SheetChart[];
  language: string;
  readOnly: boolean;
}

export type FrameInbound =
  | LoadMessage
  | { kind: "language"; language: string }
  | { kind: "command"; command: FrameCommand }
  | { kind: "flush" }
  | { kind: "chart-put"; chart: Chart }
  | { kind: "chart-remove"; chartId: string }
  | { kind: "chart-png"; chartId: string; requestId: string }
  | { kind: "suggest-chart"; requestId: string };

export interface SpreadsheetView {
  sheet: string;
  sheets: { id: number; name: string }[];
  selection: string;
  canUndo: boolean;
  canRedo: boolean;
}

export type FrameOutbound =
  | { kind: "ready" }
  | { kind: "changed"; id: string; bytes: Uint8Array; charts: SheetChart[] }
  | ({ kind: "view"; id: string } & SpreadsheetView)
  | { kind: "failed"; id: string; reason: FrameFailure }
  | { kind: "flushed" }
  | { kind: "chart-edit"; id: string; chartId: string }
  | { kind: "chart-png"; id: string; requestId: string; bytes: Uint8Array | null }
  | { kind: "suggest-chart"; id: string; requestId: string; chart: Chart };

function isBytes(value: unknown): value is Uint8Array {
  return Object.prototype.toString.call(value) === "[object Uint8Array]";
}

function isChartList(value: unknown): value is SheetChart[] {
  return Array.isArray(value) && value.every(isSheetChart);
}

function isSheetList(value: unknown): value is SpreadsheetView["sheets"] {
  return (
    Array.isArray(value) &&
    value.every(
      (sheet) => isRecord(sheet) && Number.isSafeInteger(sheet.id) && typeof sheet.name === "string"
    )
  );
}

function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return (options as readonly unknown[]).includes(value);
}

export function readFrameInbound(value: unknown): FrameInbound | null {
  if (!isRecord(value)) return null;
  let valid = false;
  switch (value.kind) {
    case "load":
      valid =
        typeof value.id === "string" &&
        (value.bytes === null || isBytes(value.bytes)) &&
        isChartList(value.charts) &&
        typeof value.language === "string" &&
        typeof value.readOnly === "boolean";
      break;
    case "language":
      valid = typeof value.language === "string";
      break;
    case "command":
      valid = isOneOf(FRAME_COMMANDS, value.command);
      break;
    case "flush":
      valid = true;
      break;
    case "chart-put":
      valid = isChart(value.chart);
      break;
    case "chart-remove":
      valid = typeof value.chartId === "string";
      break;
    case "chart-png":
      valid = typeof value.chartId === "string" && typeof value.requestId === "string";
      break;
    case "suggest-chart":
      valid = typeof value.requestId === "string";
  }
  return valid ? (value as unknown as FrameInbound) : null;
}

export function readFrameOutbound(value: unknown): FrameOutbound | null {
  if (!isRecord(value)) return null;
  let valid = false;
  switch (value.kind) {
    case "ready":
    case "flushed":
      valid = true;
      break;
    case "changed":
      valid =
        typeof value.id === "string" &&
        isBytes(value.bytes) &&
        value.bytes.length > 0 &&
        isChartList(value.charts);
      break;
    case "view":
      valid =
        typeof value.id === "string" &&
        typeof value.sheet === "string" &&
        isSheetList(value.sheets) &&
        typeof value.selection === "string" &&
        typeof value.canUndo === "boolean" &&
        typeof value.canRedo === "boolean";
      break;
    case "failed":
      valid = typeof value.id === "string" && isOneOf(FRAME_FAILURES, value.reason);
      break;
    case "chart-edit":
      valid = typeof value.id === "string" && typeof value.chartId === "string";
      break;
    case "chart-png":
      valid =
        typeof value.id === "string" &&
        typeof value.requestId === "string" &&
        (value.bytes === null || isBytes(value.bytes));
      break;
    case "suggest-chart":
      valid =
        typeof value.id === "string" && typeof value.requestId === "string" && isChart(value.chart);
  }
  return valid ? (value as unknown as FrameOutbound) : null;
}
