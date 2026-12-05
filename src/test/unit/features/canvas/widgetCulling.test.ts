// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  WIDGET_UNMOUNT_DELAY_MS,
  useDelayedFalse,
  widgetRectInView,
  widgetWantsFrame,
  type WidgetRect,
} from "@/features/canvas/widgetCulling";

const PANE = { width: 1000, height: 800 };

const rect = (x: number, y: number, width: number, height: number): WidgetRect => ({
  x,
  y,
  width,
  height,
});

describe("widgetRectInView()", () => {
  it("returns true for a rect inside the visible area", () => {
    expect(widgetRectInView(rect(100, 120, 200, 80), [0, 0, 1], PANE)).toBe(true);
  });

  it("returns true outside the visible area but inside the 25% margin", () => {
    // zoom 1: view x ends at 1000, the margin reaches 1250; rect spans 1100..1150.
    expect(widgetRectInView(rect(1100, 100, 50, 50), [0, 0, 1], PANE)).toBe(true);
  });

  it("returns false beyond the margin", () => {
    // Same view, margin right edge is 1250; rect starts at 1260.
    expect(widgetRectInView(rect(1260, 100, 50, 50), [0, 0, 1], PANE)).toBe(false);
  });

  it("counts touching edges as overlap", () => {
    // Rect's left edge sits exactly on the expanded right edge (1250).
    expect(widgetRectInView(rect(1250, 100, 50, 50), [0, 0, 1], PANE)).toBe(true);
    // Rect's right edge sits exactly on the expanded left edge (-250).
    expect(widgetRectInView(rect(-300, 100, 50, 50), [0, 0, 1], PANE)).toBe(true);
  });

  it("accounts for pan offset: [-200, -100, 1] gives x0=200, y0=100", () => {
    // Expanded area is left=-50, right=1450, top=-100, bottom=1100.
    expect(widgetRectInView(rect(1400, 1000, 30, 30), [-200, -100, 1], PANE)).toBe(true);
    expect(widgetRectInView(rect(1460, 1000, 30, 30), [-200, -100, 1], PANE)).toBe(false);
  });

  it("accounts for zoom 2: view 1000x400, expanded right=625, bottom=500", () => {
    expect(widgetRectInView(rect(600, 450, 20, 20), [0, 0, 2], PANE)).toBe(true);
    expect(widgetRectInView(rect(630, 450, 20, 20), [0, 0, 2], PANE)).toBe(false);
  });

  it("accounts for zoom 0.5: view 2000x1600, expanded right=2500, bottom=2000", () => {
    expect(widgetRectInView(rect(2400, 1900, 50, 50), [0, 0, 0.5], PANE)).toBe(true);
    expect(widgetRectInView(rect(2600, 1900, 50, 50), [0, 0, 0.5], PANE)).toBe(false);
  });

  it("returns false when the pane has not been measured yet", () => {
    expect(widgetRectInView(rect(0, 0, 100, 100), [0, 0, 1], { width: 0, height: 800 })).toBe(
      false
    );
    expect(widgetRectInView(rect(0, 0, 100, 100), [0, 0, 1], { width: 1000, height: 0 })).toBe(
      false
    );
  });
});

describe("widgetWantsFrame()", () => {
  const inside = rect(0, 0, 100, 100);

  it("returns true at zoom 0.35 when the rect is in view", () => {
    expect(widgetWantsFrame(inside, [0, 0, 0.35], PANE)).toBe(true);
  });

  it("returns false at zoom 0.34 even when the rect is in view", () => {
    expect(widgetWantsFrame(inside, [0, 0, 0.34], PANE)).toBe(false);
  });
});

describe("useDelayedFalse()", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderDelay = (initialValue: boolean) =>
    renderHook(({ value }) => useDelayedFalse(value, WIDGET_UNMOUNT_DELAY_MS), {
      initialProps: { value: initialValue },
    });

  it("returns false immediately when initialized false", () => {
    expect(renderDelay(false).result.current).toBe(false);
  });

  it("stays true until the value has been false for the full delay", () => {
    const { result, rerender } = renderDelay(true);
    expect(result.current).toBe(true);

    rerender({ value: false });
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(result.current).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(false);
  });

  it("cancels the pending timer when the value turns true again", () => {
    const { result, rerender } = renderDelay(true);

    rerender({ value: false });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    rerender({ value: true });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current).toBe(true);
  });

  it("clears the pending timer on unmount without throwing or warning", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warns = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { result, rerender, unmount } = renderDelay(true);
    rerender({ value: false });
    expect(result.current).toBe(true);
    expect(() => unmount()).not.toThrow();
    expect(() =>
      act(() => {
        vi.advanceTimersByTime(1000);
      })
    ).not.toThrow();

    expect(errors).not.toHaveBeenCalled();
    expect(warns).not.toHaveBeenCalled();
    errors.mockRestore();
    warns.mockRestore();
  });
});
