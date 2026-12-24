import { describe, expect, it } from "vitest";
import { type AxisEdit, type CellRange, formatTarget, parseTarget, remapRange } from "./refs";

const LAST_ROW = 1_048_576;

function rows(r1: number, r2: number): CellRange {
  return { r1, c1: 2, r2, c2: 3 };
}

type RowEdit = { at: number; count: number } & (
  | { kind: "insert" | "delete" }
  | { kind: "move"; delta: number }
);

function remapRows(range: [number, number], edit: RowEdit) {
  const next = remapRange(rows(...range), { axis: "row", ...edit });
  return next && [next.r1, next.r2];
}

describe("remapRange", () => {
  it.each([
    ["above", 1, [5, 8]],
    ["at the first row", 3, [5, 8]],
    ["inside", 4, [3, 8]],
    ["at the last row", 6, [3, 8]],
    ["below", 7, [3, 6]],
  ])("inserts two rows %s", (_, at, expected) => {
    expect(remapRows([3, 6], { kind: "insert", at, count: 2 })).toEqual(expected);
  });

  it.each([
    ["above", 1, 2, [1, 4]],
    ["over the first rows", 2, 3, [2, 3]],
    ["inside", 4, 2, [3, 4]],
    ["over the last rows", 5, 4, [3, 4]],
    ["below", 7, 2, [3, 6]],
    ["exactly", 3, 4, null],
    ["entirely", 1, 9, null],
  ])("deletes rows %s", (_, at, count, expected) => {
    expect(remapRows([3, 6], { kind: "delete", at, count })).toEqual(expected);
  });

  it.each([
    ["down inside", 4, 1, 1, [3, 6]],
    ["from the first row to the last", 3, 1, 3, [3, 6]],
    ["from the last row to the first", 6, 1, -3, [3, 6]],
    ["out of the range", 6, 1, 1, [3, 7]],
    ["into the range", 2, 1, 2, [2, 6]],
    ["all of them", 3, 4, 2, [5, 8]],
  ])("moves rows %s", (_, at, count, delta, expected) => {
    expect(remapRows([3, 6], { kind: "move", at, count, delta })).toEqual(expected);
  });

  it("changes only columns for a column edit", () => {
    const edit: AxisEdit = { axis: "column", kind: "insert", at: 3, count: 1 };
    expect(remapRange(rows(3, 6), edit)).toEqual({ r1: 3, c1: 2, r2: 6, c2: 4 });
  });

  it("keeps a whole column whole", () => {
    expect(remapRows([1, LAST_ROW], { kind: "insert", at: 1, count: 1 })).toEqual([1, LAST_ROW]);
    expect(remapRows([1, LAST_ROW], { kind: "delete", at: 1, count: 1 })).toEqual([1, LAST_ROW]);
  });

  it("drops what is pushed off the Sheet", () => {
    expect(remapRows([LAST_ROW, LAST_ROW], { kind: "insert", at: 1, count: 1 })).toBeNull();
    expect(remapRows([5, LAST_ROW], { kind: "insert", at: 1, count: 1 })).toEqual([6, LAST_ROW]);
  });
});

describe("name targets", () => {
  it.each([
    ["Sheet1!$A$1", "Sheet1", { r1: 1, c1: 1, r2: 1, c2: 1 }],
    ["'My Sheet'!$A$1:$B$9", "My Sheet", { r1: 1, c1: 1, r2: 9, c2: 2 }],
    ["'It''s x'!$AA$10", "It's x", { r1: 10, c1: 27, r2: 10, c2: 27 }],
    ["'A1'!$XFD$1048576", "A1", { r1: LAST_ROW, c1: 16_384, r2: LAST_ROW, c2: 16_384 }],
    ["Sheet1!$A:$C", "Sheet1", { r1: 1, c1: 1, r2: LAST_ROW, c2: 3 }],
    ["Sheet1!$2:$3", "Sheet1", { r1: 2, c1: 1, r2: 3, c2: 16_384 }],
  ])("round-trips %s", (text, sheet, range) => {
    expect(parseTarget(text)).toEqual({ sheet, range });
    expect(formatTarget(sheet, range)).toBe(text);
  });

  it("reads relative and reversed references", () => {
    expect(parseTarget("Sheet1!b9:A1")?.range).toEqual({ r1: 1, c1: 1, r2: 9, c2: 2 });
  });

  it.each([
    "#REF!",
    "",
    "5",
    "$A$1",
    "Sheet1!$A",
    "Sheet1!$A$0",
    "Sheet1!$XFE$1",
    "Sheet1!$A$1:$B",
  ])("rejects %j", (text) => {
    expect(parseTarget(text)).toBeNull();
  });
});
