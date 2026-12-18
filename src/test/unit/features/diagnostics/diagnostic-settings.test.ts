// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n", () => ({
  default: {
    language: "en",
    changeLanguage: vi.fn(),
  },
  detectSystemLocale: vi.fn().mockResolvedValue("en"),
}));

vi.mock("@/lib/platform", () => ({
  setLaunchOnStartup: vi.fn().mockResolvedValue(undefined),
  isLaunchOnStartupEnabled: vi.fn().mockResolvedValue(false),
}));

const { SETTINGS_KEY_ROWS } = await import("@/features/settings/settings-rows-keys");
const { useSettingsStore } = await import("@/features/settings/store");

describe("diagnosticLogEnabled", () => {
  it("is on by default and device local", () => {
    expect(useSettingsStore.getState().diagnosticLogEnabled).toBe(true);
    expect(SETTINGS_KEY_ROWS.diagnosticLogEnabled).toBe("diagnosticLogEnabled");
  });
});
