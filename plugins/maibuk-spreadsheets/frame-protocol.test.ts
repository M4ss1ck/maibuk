import { describe, expect, it } from "vitest";
import { readFrameInbound, readFrameOutbound } from "./frame-protocol";

const bytes = new Uint8Array([1]);
const chart = { id: "c", sheetId: 1, range: { sheetId: 1, r1: 1, c1: 1, r2: 2, c2: 2 }, kind: "x" };
const load = { kind: "load", id: "a", bytes, charts: [chart], language: "en", readOnly: false };
const changed = { kind: "changed", id: "a", bytes, charts: [{ ...chart, range: null }] };
const view = {
  kind: "view",
  id: "a",
  sheet: "Sheet1",
  selection: "A1",
  canUndo: true,
  canRedo: false,
};

describe("Frame protocol", () => {
  it.each([
    load,
    { ...load, bytes: null },
    { kind: "language", language: "es" },
    { kind: "command", command: "undo" },
    { kind: "flush" },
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
  ])("refuses anything else from the Worker: %o", (message) => {
    expect(readFrameInbound(message)).toBeNull();
  });

  it.each([
    { kind: "ready" },
    { kind: "flushed" },
    changed,
    view,
    { kind: "failed", id: "a", reason: "unreadable" },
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
  ])("refuses anything else from the Frame: %o", (message) => {
    expect(readFrameOutbound(message)).toBeNull();
  });
});
