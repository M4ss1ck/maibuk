// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setWindowFullscreen } from "@/lib/platform";
import { setSystemBarsHidden } from "@/lib/platform/system-bars";

afterEach(() => {
  delete (window as { MaibukSystemBars?: unknown }).MaibukSystemBars;
});

describe("setSystemBarsHidden", () => {
  it("hands the request to Android's bridge", () => {
    const setHidden = vi.fn();
    expect(setSystemBarsHidden(true, () => ({ setHidden }))).toBe(true);
    expect(setSystemBarsHidden(false, () => ({ setHidden }))).toBe(true);
    expect(setHidden.mock.calls).toEqual([[true], [false]]);
  });

  it("is a no-op where the bridge is absent (desktop and web)", () => {
    expect(setSystemBarsHidden(true, () => undefined)).toBe(false);
    expect(setSystemBarsHidden(true)).toBe(false);
  });
});

describe("setWindowFullscreen", () => {
  it("hides the Android system bars on entering and shows them on leaving full screen", async () => {
    const setHidden = vi.fn();
    (window as { MaibukSystemBars?: unknown }).MaibukSystemBars = { setHidden };
    await setWindowFullscreen(true);
    await setWindowFullscreen(false);
    expect(setHidden.mock.calls).toEqual([[true], [false]]);
  });

  it("resolves without a bridge, as on the web", async () => {
    await expect(setWindowFullscreen(true)).resolves.toBeUndefined();
  });
});
