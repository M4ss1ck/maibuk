import type {} from "@testing-library/jest-dom/vitest";
import { relative } from "node:path";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { mountedEditors, waitForMountedEditorsDestroyed } from "@/test/support/tiptap-destroy";
import { ASYNC_UTIL_TIMEOUT_MS, allowedTimeouts, TEST_TIMEOUT_MS } from "@/test/time-budget";

const viWaitFor = vi.waitFor;
const viWaitUntil = vi.waitUntil;
vi.waitFor = ((callback, options) =>
  viWaitFor(callback, options ?? { timeout: ASYNC_UTIL_TIMEOUT_MS })) as typeof vi.waitFor;
vi.waitUntil = ((callback, options) =>
  viWaitUntil(callback, options ?? { timeout: ASYNC_UTIL_TIMEOUT_MS })) as typeof vi.waitUntil;

beforeEach(({ task }) => {
  const file = relative(process.cwd(), task.file.filepath);
  const allowed = allowedTimeouts(file);
  if (!allowed.includes(task.timeout)) {
    throw new Error(
      `"${task.name}" runs with a ${task.timeout} ms timeout. Tests use the suite's ${TEST_TIMEOUT_MS} ms budget: remove the override, or make the test cheaper. A file that truly needs longer goes in TIMEOUT_EXCEPTIONS (src/test/time-budget.ts) with its reason.`
    );
  }
});

if (typeof window !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup, configure } = await import("@testing-library/react");
  const { toHaveNoViolations } = await import("vitest-axe/dist/matchers");
  expect.extend({ toHaveNoViolations });
  configure({ asyncUtilTimeout: ASYNC_UTIL_TIMEOUT_MS });

  if (typeof Element.prototype.getClientRects !== "function") {
    Element.prototype.getClientRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList;
  }

  if (typeof Element !== "undefined" && typeof Element.prototype.scrollIntoView !== "function") {
    Element.prototype.scrollIntoView = () => {};
  }

  if (typeof Range !== "undefined" && typeof Range.prototype.getClientRects !== "function") {
    Range.prototype.getClientRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        toJSON: () => ({}),
      }) as DOMRect;
  }

  if (typeof document.elementFromPoint !== "function") {
    document.elementFromPoint = () => null;
  }

  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof globalThis.ResizeObserver;
  }

  if (typeof window.matchMedia === "undefined") {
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
  }

  afterEach(async () => {
    const mounted = mountedEditors();
    cleanup();
    if (!vi.isFakeTimers()) {
      await waitForMountedEditorsDestroyed(mounted, ASYNC_UTIL_TIMEOUT_MS);
    }
  });

  const { endLeakedKeyboardDrag } = await import("@/test/support/drag-events");
  afterEach(async () => {
    const leaked = await endLeakedKeyboardDrag();
    if (!leaked) return;
    throw new Error(
      leaked === "ended"
        ? "A React Aria keyboard drag was still running when the test ended. Drop or cancel it, and wait for it to start (waitForKeyboardDrag) and end (endKeyboardDrag) in src/test/support/drag-events.ts."
        : "A React Aria keyboard drag was still running when the test ended, with animation frames faked, so it could not be cancelled and later tests in this file may fail. End the drag and call vi.useRealTimers() before the test ends."
    );
  });
}
