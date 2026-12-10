// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDragAutoScroll } from "@/hooks/useDragAutoScroll";
import { createDataTransfer, dispatchDragEvent, mockRect } from "@/test/support/drag-events";

function installQueuedAnimationFrame() {
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, cb);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    pending.delete(id);
  });
  return {
    flushFrame() {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const cb of callbacks) cb(0);
    },
  };
}

function makeContainer(rect: { top: number; bottom: number }) {
  const el = document.createElement("div");
  Object.defineProperty(el, "scrollTop", {
    value: 100,
    writable: true,
    configurable: true,
  });
  el.getBoundingClientRect = () =>
    ({
      top: rect.top,
      bottom: rect.bottom,
      left: 0,
      right: 0,
      width: 0,
      height: rect.bottom - rect.top,
      x: 0,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  return el;
}

describe("useDragAutoScroll", () => {
  let frames: ReturnType<typeof installQueuedAnimationFrame>;

  beforeEach(() => {
    frames = installQueuedAnimationFrame();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("scrolls up when the pointer is near the top edge", () => {
    const container = makeContainer({ top: 0, bottom: 500 });
    const ref = { current: container };
    const { result } = renderHook(() => useDragAutoScroll(ref));

    result.current.onDragOver(8); // within 48px of top
    expect(container.scrollTop).toBe(100);
    frames.flushFrame();
    expect(container.scrollTop).toBeLessThan(100);
    const afterFirstFrame = container.scrollTop;
    frames.flushFrame();
    expect(container.scrollTop).toBeLessThan(afterFirstFrame);
    const afterSecondFrame = container.scrollTop;
    result.current.stop();
    frames.flushFrame();
    expect(container.scrollTop).toBe(afterSecondFrame);
  });

  it("scrolls down when the pointer is near the bottom edge", () => {
    const container = makeContainer({ top: 0, bottom: 500 });
    const ref = { current: container };
    const { result } = renderHook(() => useDragAutoScroll(ref));

    result.current.onDragOver(495); // within 48px of bottom
    expect(container.scrollTop).toBe(100);
    frames.flushFrame();
    expect(container.scrollTop).toBeGreaterThan(100);
    result.current.stop();
  });

  it("does not scroll when the pointer is in the middle", () => {
    const container = makeContainer({ top: 0, bottom: 500 });
    const ref = { current: container };
    const { result } = renderHook(() => useDragAutoScroll(ref));

    result.current.onDragOver(250);
    frames.flushFrame();
    expect(container.scrollTop).toBe(100);
    result.current.stop();
  });
});

// NotesList wires the hook to its GridList scroll view: a dragover on that view
// near its bottom edge scrolls it. Here the view is a bare element, with the
// same listener shape the list uses.
describe("useDragAutoScroll on a scrolling list view (#550)", () => {
  let frames: ReturnType<typeof installQueuedAnimationFrame>;

  beforeEach(() => {
    frames = installQueuedAnimationFrame();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("scrolls the view when a dragover hovers near its bottom edge", () => {
    const view = document.createElement("div");
    document.body.appendChild(view);
    mockRect(view, 0, 500);
    Object.defineProperty(view, "scrollTop", { value: 100, writable: true, configurable: true });
    const ref = { current: view };
    const { result } = renderHook(() => useDragAutoScroll(ref));
    view.addEventListener("dragover", (event) => result.current.onDragOver(event.clientY));

    dispatchDragEvent(view, "dragover", createDataTransfer(), 495);
    frames.flushFrame();

    expect(view.scrollTop).toBeGreaterThan(100);
    result.current.stop();
    view.remove();
  });

  it("leaves the view alone when a dragover hovers in its middle", () => {
    const view = document.createElement("div");
    document.body.appendChild(view);
    mockRect(view, 0, 500);
    Object.defineProperty(view, "scrollTop", { value: 100, writable: true, configurable: true });
    const { result } = renderHook(() => useDragAutoScroll({ current: view }));
    view.addEventListener("dragover", (event) => result.current.onDragOver(event.clientY));

    dispatchDragEvent(view, "dragover", createDataTransfer(), 250);
    frames.flushFrame();

    expect(view.scrollTop).toBe(100);
    view.remove();
  });
});
