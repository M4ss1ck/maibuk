import { describe, expect, it } from "vitest";
import { formatRange, formatValue, parseRange, parseValue } from "./a1";

const sheets = [
  { id: 1, name: "Sheet1" },
  { id: 7, name: "Ana's levels!" },
];

describe("A1 ranges", () => {
  it("reads a range on the Chart's own Sheet", () => {
    expect(parseRange(" a1:c10 ", sheets, 1)).toEqual({
      ok: true,
      range: { sheetId: 1, r1: 1, c1: 1, r2: 10, c2: 3 },
    });
  });

  it("reads a quoted Sheet name, whatever its case", () => {
    expect(parseRange("'ana''s LEVELS!'!B2", sheets, 1)).toEqual({
      ok: true,
      range: { sheetId: 7, r1: 2, c1: 2, r2: 2, c2: 2 },
    });
  });

  it.each([
    ["", "empty"],
    ["hello", "invalid"],
    ["A0", "invalid"],
    ["Nope!A1:B2", "no-sheet"],
  ])("refuses %j as %s", (text, reason) => {
    expect(parseRange(text, sheets, 1)).toEqual({ ok: false, reason });
  });

  it("writes a range without dollar signs, naming only another Sheet", () => {
    const range = { sheetId: 1, r1: 1, c1: 1, r2: 3, c2: 2 };
    expect(formatRange(range, sheets, 1)).toBe("A1:B3");
    expect(formatRange(range, sheets, 7)).toBe("Sheet1!A1:B3");
    expect(formatRange({ ...range, sheetId: 7 }, sheets, 1)).toBe("'Ana''s levels!'!A1:B3");
    expect(formatRange({ ...range, sheetId: 99 }, sheets, 1)).toBe("");
  });
});

describe("Threshold values", () => {
  it("reads the decimal separator of the author's language", () => {
    expect(parseValue("2.5", "en", sheets, 1)).toBe(2.5);
    expect(parseValue("-2,5", "es-ES", sheets, 1)).toBe(-2.5);
    expect(parseValue("2,5", "en", sheets, 1)).toBeNull();
    expect(parseValue("1.000", "es", sheets, 1)).toBeNull();
    expect(formatValue(2.5, "es", sheets, 1)).toBe("2,5");
  });

  it("reads one cell and refuses a wider range", () => {
    expect(parseValue("B3", "en", sheets, 1)).toEqual({ sheetId: 1, row: 3, column: 2 });
    expect(parseValue("B3:B4", "en", sheets, 1)).toBeNull();
    expect(formatValue({ sheetId: 1, row: 3, column: 2 }, "en", sheets, 1)).toBe("B3");
  });
});
