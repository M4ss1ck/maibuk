// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isWebViewDebuggingAvailable,
  isWebViewDebuggingEnabled,
  setWebViewDebugging,
} from "@/lib/platform/webview-debugging";

afterEach(() => {
  delete (window as { MaibukWebViewDebugging?: unknown }).MaibukWebViewDebugging;
});

describe("WebView debugging bridge", () => {
  it("reads availability and state, and writes through Android's bridge", () => {
    const isEnabled = vi.fn(() => false);
    const setEnabled = vi.fn();
    const bridge = () => ({ isEnabled, setEnabled });

    expect(isWebViewDebuggingAvailable(bridge)).toBe(true);
    expect(isWebViewDebuggingEnabled(bridge)).toBe(false);
    isEnabled.mockReturnValue(true);
    expect(isWebViewDebuggingEnabled(bridge)).toBe(true);
    expect(setWebViewDebugging(true, bridge)).toBe(true);
    expect(setWebViewDebugging(false, bridge)).toBe(true);
    expect(setEnabled.mock.calls).toEqual([[true], [false]]);
  });

  it("is a no-op where the bridge is absent (desktop and web)", () => {
    expect(isWebViewDebuggingAvailable(() => undefined)).toBe(false);
    expect(isWebViewDebuggingEnabled(() => undefined)).toBe(false);
    expect(setWebViewDebugging(true, () => undefined)).toBe(false);
  });

  it("uses window.MaibukWebViewDebugging when no bridge is injected", () => {
    const setEnabled = vi.fn();
    (window as { MaibukWebViewDebugging?: unknown }).MaibukWebViewDebugging = {
      isEnabled: () => true,
      setEnabled,
    };

    expect(isWebViewDebuggingAvailable()).toBe(true);
    expect(isWebViewDebuggingEnabled()).toBe(true);
    expect(setWebViewDebugging(false)).toBe(true);
    expect(setEnabled).toHaveBeenCalledWith(false);
  });
});
