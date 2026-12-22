import { describe, expect, it } from "vitest";
import { formatBytes } from "@/lib/format-bytes";

describe("formatBytes", () => {
  it("formats plain bytes in English", () => {
    expect(formatBytes(850, "en")).toBe("850 byte");
  });

  it("formats kilobytes with one decimal in English", () => {
    expect(formatBytes(12595, "en")).toBe("12.3 kB");
  });

  it("formats megabytes with one decimal in English", () => {
    expect(formatBytes(1258291, "en")).toBe("1.2 MB");
  });

  it("uses a decimal comma in Spanish", () => {
    expect(formatBytes(12595, "es")).toBe("12,3 kB");
  });
});
