// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { useThemeStore, applyTheme, getCycledTheme } from "@/features/theme/store";

describe("useThemeStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ theme: "system", eink: false });
    document.documentElement.classList.remove("dark");
  });

  describe("initial state", () => {
    it("defaults to system theme", () => {
      expect(useThemeStore.getState().theme).toBe("system");
    });

    it("defaults E-ink Mode off", () => {
      expect(useThemeStore.getState().eink).toBe(false);
    });
  });

  describe("setTheme()", () => {
    it("sets theme to dark", () => {
      useThemeStore.getState().setTheme("dark");
      expect(useThemeStore.getState().theme).toBe("dark");
    });

    it("sets theme to light", () => {
      useThemeStore.getState().setTheme("light");
      expect(useThemeStore.getState().theme).toBe("light");
    });

    it("sets theme back to system", () => {
      useThemeStore.getState().setTheme("dark");
      useThemeStore.getState().setTheme("system");
      expect(useThemeStore.getState().theme).toBe("system");
    });
  });

  describe("setEink()", () => {
    it("turns E-ink Mode on", () => {
      useThemeStore.getState().setEink(true);
      expect(useThemeStore.getState().eink).toBe(true);
    });

    it("persists E-ink Mode in the maibuk-theme record", () => {
      useThemeStore.getState().setEink(true);
      const stored = JSON.parse(localStorage.getItem("maibuk-theme") ?? "null");
      expect(stored?.state?.eink).toBe(true);
    });
  });
});

describe("applyTheme()", () => {
  beforeEach(() => {
    document.documentElement.classList.remove("dark");
  });

  it("adds dark class for dark theme", () => {
    applyTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("removes dark class for light theme", () => {
    document.documentElement.classList.add("dark");
    applyTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("respects prefers-color-scheme for system theme (dark)", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) =>
      ({
        matches: query === "(prefers-color-scheme: dark)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        onchange: null,
        // deprecated-api: MediaQueryList still declares it, so the mock must carry it.
        addListener: () => {},
        // deprecated-api: MediaQueryList still declares it, so the mock must carry it.
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;

    applyTheme("system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    window.matchMedia = originalMatchMedia;
  });

  it("removes dark class for system theme when user prefers light", () => {
    document.documentElement.classList.add("dark");

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        onchange: null,
        // deprecated-api: MediaQueryList still declares it, so the mock must carry it.
        addListener: () => {},
        // deprecated-api: MediaQueryList still declares it, so the mock must carry it.
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;

    applyTheme("system");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    window.matchMedia = originalMatchMedia;
  });
});

describe("getCycledTheme()", () => {
  it("cycles light to dark", () => {
    expect(getCycledTheme("light", false)).toBe("dark");
  });

  it("cycles dark to light", () => {
    expect(getCycledTheme("dark", false)).toBe("light");
  });

  it("cycles system to light when the effective theme is dark", () => {
    expect(getCycledTheme("system", true)).toBe("light");
  });

  it("cycles system to dark when the effective theme is light", () => {
    expect(getCycledTheme("system", false)).toBe("dark");
  });
});
