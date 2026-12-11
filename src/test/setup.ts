import type {} from "@testing-library/jest-dom/vitest";
import { Blob as NodeBlob } from "node:buffer";
import { createRequire } from "node:module";
import { relative } from "node:path";
import { afterEach, beforeEach, expect, vi } from "vitest";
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

  const { implForWrapper } = createRequire(import.meta.url)("jsdom/lib/generated/idl/utils.js");
  const nodeCreateObjectURL: (blob: NodeBlob) => string =
    Object.getPrototypeOf(URL).createObjectURL;
  const createObjectURL = URL.createObjectURL;
  URL.createObjectURL = (object) =>
    object instanceof Blob
      ? nodeCreateObjectURL(new NodeBlob([implForWrapper(object)._bytes], { type: object.type }))
      : createObjectURL(object);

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
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  afterEach(async () => {
    const hadEditor = document.querySelector(".ProseMirror") !== null;
    cleanup();
    if (hadEditor && !vi.isFakeTimers()) {
      await new Promise((resolve) => setTimeout(resolve, 1));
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
