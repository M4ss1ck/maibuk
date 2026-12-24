import { describe, expect, it } from "vitest";
import { format, mediumDate, translate } from "./i18n";

describe("Spreadsheets strings", () => {
  it.each([
    ["en", "Mar 5, 2026"],
    ["es", "5 mar 2026"],
  ])("writes the medium date in %s", (language, expected) => {
    expect(mediumDate(language, new Date(2026, 2, 5, 12).getTime())).toBe(expected);
  });

  it.each([
    ["es-CU", "Nueva hoja de cálculo"],
    ["fr", "New Spreadsheet"],
  ])("picks the catalog for %s", (language, expected) => {
    expect(translate(language, "list.new")).toBe(expected);
  });

  it("fills placeholders", () => {
    expect(format(translate("en", "delete.title"), { title: "Stats" })).toBe("Delete Stats?");
  });
});
