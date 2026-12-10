import { describe, expect, it } from "vitest";
import "@/i18n";
import i18n from "@/i18n";
import { asKeyTranslate, asStringTranslate } from "@/lib/locale-keys";

describe("asStringTranslate()", () => {
  it("reads a string key through the caller's t", () => {
    const translate = asStringTranslate(i18n.t);
    expect(translate("settings.theme")).toBe("Theme");
  });

  it("forwards interpolation options", () => {
    const translate = asStringTranslate(i18n.t);
    expect(translate("plugins.management.units.mb", { value: "4" })).toBe("4 MB");
  });
});

describe("asKeyTranslate()", () => {
  it("reads an array key with returnObjects", () => {
    const translate = asKeyTranslate(i18n.t);
    expect(translate("settings.keywords.theme", { returnObjects: true })).toContain("dark");
  });
});
