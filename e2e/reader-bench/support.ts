// Shared helpers for the Reader performance lane (`pnpm bench:reader`, issue
// #653). The specs are measurements, not behaviour tests: they drive Reader the
// way the reader spec does (keyboard only, the same helpers, the same picker
// double) and write what they measured as JSON into READER_BENCH_OUT. The
// runner (e2e/run-reader-bench.ts) judges the numbers.
import type { FrameLocator, Page } from "@playwright/test";
import { leaveFrame, pressUntilFocused, tabTo } from "../support/keyboard";
import { openPalette, runPaletteCommand, selectPaletteCommand } from "../support/palette";
import { expect } from "../support/test";

/** Where the specs write their JSON; the runner sets it and refuses a direct run. */
export function benchOut(): string {
  const out = process.env.READER_BENCH_OUT;
  if (!out) {
    throw new Error(
      "Run the Reader bench with `pnpm bench:reader`, never `playwright test` directly"
    );
  }
  return out;
}

export const navOption = (page: Page, name: string) =>
  page
    .getByRole("listbox", { name: "Primary navigation" })
    .getByRole("option", { name: new RegExp(`^${name}`) });

export const frameElement = (page: Page) => page.locator('[data-plugin-frame="page"] iframe');
export const documentFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="page"] iframe');
export const pageIndicator = (page: Page) => documentFrame(page).locator("#page-indicator");

/**
 * The Reader Frame's own document: the child frame that holds the page
 * indicator. The Shelf's Plugin frame is a child frame too, so "the first
 * child" would pick the wrong document and wait forever.
 */
async function readerFrame(page: Page) {
  for (const frame of page.frames()) {
    if (frame.parentFrame() === null) continue;
    if ((await frame.locator("#page-indicator").count()) > 0) return frame;
  }
  throw new Error("the Reader Frame is not in the page");
}

/** Opens Reader from the sidebar, waiting for the Plugin's launch scan (as the reader spec does). */
export async function openReader(page: Page): Promise<void> {
  await expect(navOption(page, "Reader")).toBeVisible({ timeout: 15_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Reader"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  // The Shelf draws inside the reader page's Frame (#944), headed "All
  // Documents" on the Wide toolbar (#945).
  await expect(
    documentFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 })
  ).toBeVisible();
}

/** Leaves Reader for the Library with the sidebar, as the reader spec does. */
export async function goHome(page: Page): Promise<void> {
  await tabTo(page, navOption(page, "Reader"), { max: 60 });
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
}

/** Tabs from the host page into the Frame, so the reading keys reach it. */
export async function focusDocument(page: Page): Promise<void> {
  await expect(pageIndicator(page)).toBeVisible({ timeout: 15_000 });
  await tabTo(page, frameElement(page), { max: 60 });
}

/** Runs a palette Command from the host, leaving the Frame first (as the reader spec does). */
export async function runHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await runPaletteCommand(page, label);
}

/**
 * Leaves the Frame, opens the palette, and makes `label` its active result,
 * so the caller's own Enter runs it. A timed window can then start at that
 * key press, without the palette's typing inside the measurement.
 */
export async function armHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await selectPaletteCommand(page, await openPalette(page), label);
}

/** The Frame's page indicator text, read without waiting. */
export async function indicatorText(page: Page): Promise<string> {
  const frame = await readerFrame(page);
  return (await frame.locator("#page-indicator").textContent({ timeout: 5_000 })) ?? "";
}

/** The page's `performance.now()`, the clock the long-task entries use. */
export async function nowIn(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

/** Collects the bench's action windows: each runs `work` and records its start and end. */
export async function timedWindow<T>(
  page: Page,
  windows: { name: string; startMs: number; endMs: number }[],
  name: string,
  work: () => Promise<T>
): Promise<{ result: T; durationMs: number }> {
  const startMs = await nowIn(page);
  const result = await work();
  const endMs = await nowIn(page);
  windows.push({ name, startMs, endMs });
  return { result, durationMs: endMs - startMs };
}

/** A JS heap reading after a forced GC, through the page's own CDP session. */
export async function heapAfterGc(page: Page): Promise<number> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("HeapProfiler.collectGarbage");
    await session.send("HeapProfiler.collectGarbage");
    const usage = (await session.send("Runtime.getHeapUsage")) as { usedSize: number };
    return usage.usedSize;
  } finally {
    await session.detach();
  }
}

/** One page turn's timings, both from the Frame's own clock. */
export interface TurnTiming {
  /** From the key to the first animation frame after the Frame changed. */
  firstMs: number;
  /** From the key to the animation frame after the last change, once the Frame went quiet. */
  settledMs: number;
}

/**
 * Defines esbuild's `__name` helper where a function is about to be evaluated.
 * Under `tsx` (the Android lane), esbuild keeps function names by wrapping each
 * named function in `__name(...)`, and the copy Playwright sends into the page
 * keeps the call but not the helper. The Playwright runner never wraps, so the
 * desktop bench needs none; defining it there is harmless.
 */
export async function defineNameHelper(target: Pick<Page, "evaluate">): Promise<void> {
  await target.evaluate("globalThis.__name = globalThis.__name || ((fn) => fn)");
}

/**
 * Turns one page and times it inside the Reader Frame, with no driver round
 * trip in the number: the key is dispatched in the Frame, and every change it
 * causes (a DOM mutation, such as a PDF page's canvas going in, or a scroll)
 * schedules an animation frame whose time is recorded. `settledMs` stops at
 * the last change before 150 ms of quiet, so a page drawn in steps counts in
 * full; the quiet wait itself is not in the number. The Frame's key handler
 * reads `event.key` only, so a dispatched key turns the page as a real one does.
 */
export async function timeTurnInFrame(page: Page): Promise<TurnTiming> {
  const frame = await readerFrame(page);
  await defineNameHelper(frame);
  return frame.evaluate(
    () =>
      new Promise<TurnTiming>((resolve, reject) => {
        const QUIET_MS = 150;
        const LIMIT_MS = 10_000;
        let first: number | null = null;
        let last = 0;
        let quiet: ReturnType<typeof setTimeout> | undefined;
        const stop = () => {
          observer.disconnect();
          document.removeEventListener("scroll", onChange, true);
          clearTimeout(quiet);
          clearTimeout(limit);
        };
        const onChange = () => {
          requestAnimationFrame(() => {
            const now = performance.now();
            if (first === null) first = now;
            last = now;
            clearTimeout(quiet);
            quiet = setTimeout(() => {
              stop();
              resolve({ firstMs: (first ?? now) - started, settledMs: last - started });
            }, QUIET_MS);
          });
        };
        const observer = new MutationObserver(onChange);
        const limit = setTimeout(() => {
          stop();
          if (first === null) reject(new Error(`the page did not turn in ${LIMIT_MS} ms`));
          else resolve({ firstMs: first - started, settledMs: last - started });
        }, LIMIT_MS);
        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        document.addEventListener("scroll", onChange, { capture: true, passive: true });
        const started = performance.now();
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
        );
      })
  );
}
