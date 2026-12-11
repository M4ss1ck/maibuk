import { it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { useToolbarOverflow } from "@/components/editor/toolbar/useToolbarOverflow";

let resizeCallbacks: ResizeObserverCallback[] = [];

beforeEach(() => {
  resizeCallbacks = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
  );
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

function withRect(element: HTMLElement, left: number, width: number): HTMLElement {
  element.getBoundingClientRect = () =>
    ({ left, right: left + width, width, top: 0, bottom: 0, height: 0 }) as DOMRect;
  return element;
}

interface Layout {
  rootWidth: number;
  rootPadding?: number;
  laneGap?: number;
  endWidth: number;
  entries: { width: number; margin?: number }[];
  entryGap?: number;
}

function buildLayout({
  rootWidth,
  rootPadding = 0,
  laneGap = 0,
  endWidth,
  entries,
  entryGap = 0,
}: Layout) {
  const root = withRect(document.createElement("div"), 0, rootWidth);
  root.style.paddingLeft = `${rootPadding}px`;
  root.style.paddingRight = `${rootPadding}px`;
  root.style.columnGap = `${laneGap}px`;

  const end = withRect(document.createElement("div"), rootWidth - rootPadding - endWidth, endWidth);

  const laneLeft = 500;
  const lane = withRect(document.createElement("div"), laneLeft, 0);
  let cursor = laneLeft;
  entries.forEach(({ width, margin = 0 }, i) => {
    if (i > 0) cursor += entryGap;
    const child = document.createElement("div");
    child.style.marginLeft = `${margin}px`;
    child.style.marginRight = `${margin}px`;
    lane.appendChild(withRect(child, cursor + margin, width));
    cursor += margin + width + margin;
  });

  document.body.append(root, end, lane);

  return { root, end, lane, entryCount: entries.length };
}

function renderOverflow(layout: Layout) {
  const elements = buildLayout(layout);
  const { root, end, lane, entryCount } = elements;
  const { result } = renderHook(() =>
    useToolbarOverflow({
      rootRef: useRef<HTMLElement>(root),
      endRef: useRef<HTMLElement>(end),
      measureRef: useRef<HTMLElement>(lane),
      entryCount,
      deps: [],
    })
  );
  return { ...elements, result };
}

function visibleCountFor(layout: Layout) {
  return renderOverflow(layout).result.current.visibleCount;
}

it("admits the longest prefix of whole entries that fit", () => {
  expect(
    visibleCountFor({
      rootWidth: 300,
      endWidth: 80,
      entries: [{ width: 100 }, { width: 100 }, { width: 100 }],
    })
  ).toBe(2);
});

it("returns 0 when root has not measured yet", () => {
  expect(visibleCountFor({ rootWidth: 0, endWidth: 0, entries: [{ width: 100 }] })).toBe(0);
});

it("subtracts the row's real horizontal padding", () => {
  expect(
    visibleCountFor({
      rootWidth: 300,
      rootPadding: 16,
      endWidth: 80,
      entries: [{ width: 100 }, { width: 88 }, { width: 100 }],
    })
  ).toBe(2);
  expect(
    visibleCountFor({
      rootWidth: 300,
      rootPadding: 16,
      endWidth: 80,
      entries: [{ width: 100 }, { width: 89 }],
    })
  ).toBe(1);
});

it("reserves the gap between the start and end lanes", () => {
  const entries = [{ width: 100 }, { width: 116 }];
  expect(visibleCountFor({ rootWidth: 300, laneGap: 4, endWidth: 80, entries })).toBe(2);
  expect(
    visibleCountFor({
      rootWidth: 300,
      laneGap: 4,
      endWidth: 80,
      entries: [{ width: 100 }, { width: 117 }],
    })
  ).toBe(1);
});

it("counts entry margins and the gaps between entries", () => {
  const entries = [{ width: 100 }, { width: 1, margin: 4 }, { width: 100 }];
  expect(visibleCountFor({ rootWidth: 300, endWidth: 80, entryGap: 4, entries })).toBe(3);
  expect(visibleCountFor({ rootWidth: 296, endWidth: 80, entryGap: 4, entries })).toBe(2);
});

it("does not admit an entry that overflows by a fraction of a pixel", () => {
  const entries = [{ width: 100 }, { width: 120.25 }];
  expect(visibleCountFor({ rootWidth: 300, endWidth: 80, entries })).toBe(1);
  expect(visibleCountFor({ rootWidth: 300.25, endWidth: 80, entries })).toBe(2);
});

it("keeps its count through a narrowing resize burst from a panel drag until it settles", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { root, result } = renderOverflow({
    rootWidth: 300,
    endWidth: 80,
    entries: [{ width: 100 }, { width: 100 }, { width: 100 }],
  });
  expect(result.current.visibleCount).toBe(2);

  withRect(root, 0, 100);
  act(() => {
    for (let step = 0; step < 5; step++) resizeCallbacks[0]([], {} as ResizeObserver);
  });
  expect(result.current.visibleCount).toBe(2);

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(result.current.visibleCount).toBe(0);
});

it("shows the entries that fit once a widening resize burst settles", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { root, result } = renderOverflow({
    rootWidth: 300,
    endWidth: 80,
    entries: [{ width: 100 }, { width: 100 }, { width: 100 }],
  });
  expect(result.current.visibleCount).toBe(2);

  withRect(root, 0, 400);
  act(() => {
    for (let step = 0; step < 5; step++) resizeCallbacks[0]([], {} as ResizeObserver);
  });
  expect(result.current.visibleCount).toBe(2);

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(result.current.visibleCount).toBe(3);
});

it("re-measures at once when deps change during a pending resize", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const elements = buildLayout({
    rootWidth: 300,
    endWidth: 80,
    entries: [{ width: 100 }, { width: 100 }, { width: 100 }],
  });
  const { result, rerender } = renderHook(
    ({ deps }: { deps: unknown[] }) =>
      useToolbarOverflow({
        rootRef: useRef<HTMLElement>(elements.root),
        endRef: useRef<HTMLElement>(elements.end),
        measureRef: useRef<HTMLElement>(elements.lane),
        entryCount: elements.entryCount,
        deps,
      }),
    { initialProps: { deps: [0] } }
  );
  expect(result.current.visibleCount).toBe(2);

  withRect(elements.root, 0, 400);
  act(() => {
    resizeCallbacks[0]([], {} as ResizeObserver);
  });
  expect(result.current.visibleCount).toBe(2);

  act(() => {
    rerender({ deps: [1] });
  });
  expect(result.current.visibleCount).toBe(3);
});
