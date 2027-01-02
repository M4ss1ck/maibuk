// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { accentColorVars, applyAccentColor } from "@/features/settings/accent-color";
import { DEFAULT_PRIMARY_COLOR } from "@/features/settings/types";
import { BOOT_THEME_KEY } from "@/features/theme/boot-theme";
import { contrastRatio } from "@/lib/color";

describe("applyAccentColor", () => {
  afterEach(() => document.documentElement.removeAttribute("style"));

  it("puts white text on the default accent, at rest and on hover", () => {
    const vars = accentColorVars(DEFAULT_PRIMARY_COLOR);
    for (const state of ["--color-primary", "--color-primary-hover"]) {
      expect(vars[`${state}-foreground`]).toBe("#FFFFFF");
      expect(contrastRatio(vars[state], "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps text readable on an arbitrary light or dark accent", () => {
    applyAccentColor("#3B82F6");
    expect(document.documentElement.style.getPropertyValue("--color-primary-foreground")).toBe(
      "#000000"
    );
    expect(
      document.documentElement.style.getPropertyValue("--color-primary-hover-foreground")
    ).toBe("#FFFFFF");
    applyAccentColor("#FFFF55");
    expect(document.documentElement.style.getPropertyValue("--color-primary-foreground")).toBe(
      "#000000"
    );
    applyAccentColor("#1E3A8A");
    expect(document.documentElement.style.getPropertyValue("--color-primary-foreground")).toBe(
      "#FFFFFF"
    );
  });
});

describe("accentColorVars", () => {
  it("returns the four primary properties applyAccentColor sets", () => {
    const vars = accentColorVars("#1E3A8A");
    expect(vars).toEqual({
      "--color-primary": "#1E3A8A",
      "--color-primary-hover": expect.any(String),
      "--color-primary-foreground": "#FFFFFF",
      "--color-primary-hover-foreground": expect.any(String),
    });
  });
});

describe("applyAccentColor preview", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("style");
    localStorage.clear();
  });

  it("does not write the boot theme snapshot", () => {
    localStorage.clear();
    applyAccentColor("#3B82F6");
    expect(localStorage.getItem(BOOT_THEME_KEY)).toBeNull();
  });
});
