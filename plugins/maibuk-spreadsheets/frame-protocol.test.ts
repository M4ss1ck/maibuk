import { describe, expect, it } from "vitest";
import { readFrameInbound, readFrameOutbound } from "./frame-protocol";

const bytes = new Uint8Array([1]);
const chart = { id: "c", sheetId: 1, range: { sheetId: 1, r1: 1, c1: 1, r2: 2, c2: 2 }, kind: "x" };
const load = { kind: "load", id: "a", bytes, charts: [chart], language: "en", readOnly: false };
const changed = { kind: "changed", id: "a", bytes, charts: [{ ...chart, range: null }] };
const drawable = {
  ...chart,
  type: "line",
  title: "",
  x: 0,
  y: 0,
  w: 480,
  h: 300,
  headerRow: true,
  headerColumn: false,
  orientation: "columns",
  horizontal: false,
  stacked: false,
  thresholds: [
    { id: "1", label: "Cap", value: 5 },
    { id: "2", label: "", value: { sheetId: 1, row: 1, column: 2 } },
    { id: "3", label: "", value: null },
  ],
};
const put = { kind: "chart-put", chart: drawable };
const suggested = { kind: "suggest-chart", id: "a", requestId: "r", chart: drawable };
const view = {
  kind: "view",
  id: "a",
  sheet: "Sheet1",
  selection: "A1",
  canUndo: true,
  canRedo: false,
  sheets: [{ id: 1, name: "Sheet1" }],
};

describe("Frame protocol", () => {
  it.each([
    load,
    { ...load, bytes: null },
    { kind: "language", language: "es" },
    { kind: "command", command: "undo" },
    { kind: "flush" },
    put,
    { kind: "chart-remove", chartId: "c" },
    { kind: "chart-png", chartId: "c", requestId: "r" },
    { kind: "suggest-chart", requestId: "r" },
  ])("accepts what the Worker sends: %o", (message) => {
    expect(readFrameInbound(message)).toEqual(message);
  });

  it.each([
    null,
    "load",
    { kind: "constructor" },
    { ...load, bytes: [1] },
    { ...load, charts: [{ id: "c" }] },
    { ...load, readOnly: undefined },
    { kind: "command", command: "delete" },
    changed,
    { ...put, chart },
    { ...put, chart: { ...drawable, type: "scatter" } },
    { ...put, chart: { ...drawable, x: -1 } },
    { ...put, chart: { ...drawable, w: Number.NaN } },
    { ...put, chart: { ...drawable, range: { ...chart.range, r1: 0 } } },
    { ...put, chart: { ...drawable, thresholds: [{ id: "1", label: "", value: "5" }] } },
    { kind: "chart-remove" },
    { kind: "chart-png", chartId: "c" },
    { kind: "import-csv", requestId: "r", name: "n", rows: [["1"]], decimal: ";" },
  ])("refuses anything else from the Worker: %o", (message) => {
    expect(readFrameInbound(message)).toBeNull();
  });

  it.each([
    { kind: "ready" },
    { kind: "flushed" },
    changed,
    view,
    { kind: "failed", id: "a", reason: "unreadable" },
    suggested,
    { kind: "chart-edit", id: "a", chartId: "c" },
    { kind: "chart-png", id: "a", requestId: "r", bytes },
    { kind: "chart-png", id: "a", requestId: "r", bytes: null },
  ])("accepts what the Frame sends: %o", (message) => {
    expect(readFrameOutbound(message)).toEqual(message);
  });

  it.each([
    undefined,
    { ...changed, bytes: new Uint8Array() },
    { ...changed, bytes: null },
    { ...changed, id: undefined },
    { ...changed, charts: [{ ...chart, range: { r1: 1 } }] },
    { ...view, canUndo: 1 },
    { kind: "failed", id: "a", reason: "other" },
    load,
    { ...suggested, chart },
    { kind: "chart-edit", id: "a" },
    { kind: "chart-png", id: "a", requestId: "r", bytes: "png" },
  ])("refuses anything else from the Frame: %o", (message) => {
    expect(readFrameOutbound(message)).toBeNull();
  });
});
