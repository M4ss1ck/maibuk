import type { SheetChart } from "./frame/engine";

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
  | { kind: "flush" };

export interface SpreadsheetView {
  sheet: string;
  selection: string;
  canUndo: boolean;
  canRedo: boolean;
}

export type FrameOutbound =
  | { kind: "ready" }
  | { kind: "changed"; id: string; bytes: Uint8Array; charts: SheetChart[] }
  | ({ kind: "view"; id: string } & SpreadsheetView)
  | { kind: "failed"; id: string; reason: FrameFailure }
  | { kind: "flushed" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBytes(value: unknown): value is Uint8Array {
  return Object.prototype.toString.call(value) === "[object Uint8Array]";
}

function isChart(value: unknown): value is SheetChart {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !Number.isSafeInteger(value.sheetId)) return false;
  const { range } = value;
  if (range === null) return true;
  return (
    isRecord(range) &&
    ["sheetId", "r1", "c1", "r2", "c2"].every((key) => Number.isSafeInteger(range[key]))
  );
}

function isChartList(value: unknown): value is SheetChart[] {
  return Array.isArray(value) && value.every(isChart);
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
        typeof value.selection === "string" &&
        typeof value.canUndo === "boolean" &&
        typeof value.canRedo === "boolean";
      break;
    case "failed":
      valid = typeof value.id === "string" && isOneOf(FRAME_FAILURES, value.reason);
  }
  return valid ? (value as unknown as FrameOutbound) : null;
}
