import { describe, expect, it } from "vitest";
import { shortDate } from "@/components/gallery/short-date";

const NOW = new Date(2026, 11, 31);

describe("shortDate", () => {
  it("shows month and day for a date in the current year", () => {
    expect(shortDate(new Date(2026, 11, 29), "en", NOW)).toBe("Dec 29");
  });

  it("shows month and year for a date in an earlier year", () => {
    expect(shortDate(new Date(2024, 11, 29), "en", NOW)).toBe("Dec 2024");
  });

  it("follows the locale for the current year", () => {
    expect(shortDate(new Date(2026, 11, 29), "es", NOW)).toBe("29 dic");
  });

  it("follows the locale for an earlier year", () => {
    expect(shortDate(new Date(2024, 11, 29), "es", NOW)).toBe("dic 2024");
  });
});
