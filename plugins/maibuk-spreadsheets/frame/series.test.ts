import { describe, expect, it } from "vitest";
import { labelAt } from "./series";

describe("labelAt", () => {
  it.each([
    ["Level 1", 1, "Level 2"],
    ["Level 1", 9, "Level 10"],
    ["Q10", 1, "Q11"],
    ["Q10", -1, "Q9"],
    ["Day 01", 1, "Day 02"],
    ["Day 09", 1, "Day 10"],
    ["Day 99", 1, "Day 100"],
    ["Day 10", -1, "Day 9"],
    ["Day 02", -1, "Day 01"],
    ["v1.9", 1, "v1.10"],
    ["#1", 1, "#2"],
    ["'Level 1", 1, "'Level 2"],
    ["Año 1", 1, "Año 2"],
    ["x 99999999999999999999", 1, "x 100000000000000000000"],
  ])("continues %s by %i as %s", (source, offset, expected) => {
    expect(labelAt(source, offset)).toBe(expected);
  });

  it("stops at zero, keeping the padding", () => {
    expect(labelAt("Level 1", -1)).toBe("Level 0");
    expect(labelAt("Level 1", -5)).toBe("Level 0");
    expect(labelAt("Day 01", -5)).toBe("Day 00");
  });

  it.each([
    "",
    "5",
    "'5",
    "-5",
    "1.5",
    "1e5",
    "$5",
    "2026-01-01",
    "1/2/2026",
    "12:30",
    "=A1",
    '="Level "&1',
    "Level",
    "Level 1b",
  ])("does not continue %j", (source) => {
    expect(labelAt(source, 1)).toBeNull();
  });
});
