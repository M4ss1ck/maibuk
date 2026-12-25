// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSetAlwaysOnTop = vi.fn().mockResolvedValue(undefined);
let captured: ((e: { payload: boolean }) => void) | null = null;

const { platformState } = vi.hoisted(() => ({ platformState: { isDesktop: true } }));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onFocusChanged: vi.fn(async (cb: (e: { payload: boolean }) => void) => {
      captured = cb;
      return () => {};
    }),
  }),
}));

vi.mock("../../../../lib/platform", () => ({
  get IS_DESKTOP() {
    return platformState.isDesktop;
  },
  setWindowAlwaysOnTop: mockSetAlwaysOnTop,
}));

const alwaysOnTopRef = { value: true };
vi.mock("../../../../features/settings/store", () => ({
  useSettingsStore: { getState: () => ({ alwaysOnTop: alwaysOnTopRef.value }) },
}));

describe("installAlwaysOnTopReapply", () => {
  beforeEach(() => {
    mockSetAlwaysOnTop.mockClear();
    captured = null;
    platformState.isDesktop = true;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    vi.resetModules();
  });

  async function installFresh(): Promise<void> {
    const { installAlwaysOnTopReapply } = await import("@/lib/window/alwaysOnTop");
    await installAlwaysOnTopReapply();
  }

  it("re-applies always-on-top when the window regains focus", async () => {
    alwaysOnTopRef.value = true;
    await installFresh();

    expect(captured).not.toBeNull();
    captured!({ payload: true });

    expect(mockSetAlwaysOnTop).toHaveBeenCalledWith(true);
  });

  it("does nothing when always-on-top is disabled, then re-applies on the same listener once enabled", async () => {
    alwaysOnTopRef.value = false;
    await installFresh();

    captured!({ payload: true });
    expect(mockSetAlwaysOnTop).not.toHaveBeenCalled();

    alwaysOnTopRef.value = true;
    captured!({ payload: true });
    expect(mockSetAlwaysOnTop).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the window loses focus, then re-applies on a later focus event on the same listener", async () => {
    alwaysOnTopRef.value = true;
    await installFresh();

    captured!({ payload: false });
    expect(mockSetAlwaysOnTop).not.toHaveBeenCalled();

    captured!({ payload: true });
    expect(mockSetAlwaysOnTop).toHaveBeenCalledTimes(1);
  });

  it("stays off while suspended, whatever regains focus or changes, and comes back after", async () => {
    alwaysOnTopRef.value = true;
    await installFresh();
    const { applyAlwaysOnTop, resumeAlwaysOnTop, suspendAlwaysOnTop } = await import(
      "@/lib/window/alwaysOnTop"
    );

    await suspendAlwaysOnTop();
    captured!({ payload: true });
    await applyAlwaysOnTop(true);
    expect(mockSetAlwaysOnTop.mock.calls).toEqual([[false], [false]]);

    await resumeAlwaysOnTop();
    expect(mockSetAlwaysOnTop).toHaveBeenLastCalledWith(true);
    captured!({ payload: true });
    expect(mockSetAlwaysOnTop).toHaveBeenCalledTimes(4);
  });

  it("does not touch the window when the setting is off", async () => {
    alwaysOnTopRef.value = false;
    await installFresh();
    const { resumeAlwaysOnTop, suspendAlwaysOnTop } = await import("@/lib/window/alwaysOnTop");
    await suspendAlwaysOnTop();
    await resumeAlwaysOnTop();
    expect(mockSetAlwaysOnTop).not.toHaveBeenCalled();
  });

  it("does not install on Android", async () => {
    platformState.isDesktop = false;
    await installFresh();
    expect(captured).toBeNull();
  });
});
