import type { FrameLocator, Page } from "@playwright/test";
import { leaveFrame, pressUntilFocused, tabTo } from "../support/keyboard";
import { openPalette, runPaletteCommand, selectPaletteCommand } from "../support/palette";
import { expect } from "../support/test";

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

async function readerFrame(page: Page) {
  for (const frame of page.frames()) {
    if (frame.parentFrame() === null) continue;
    if ((await frame.locator("#page-indicator").count()) > 0) return frame;
  }
  throw new Error("the Reader Frame is not in the page");
}

export async function openReader(page: Page): Promise<void> {
  await expect(navOption(page, "Reader")).toBeVisible({ timeout: 15_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Reader"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(
    documentFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 })
  ).toBeVisible();
}

export async function goHome(page: Page): Promise<void> {
  await tabTo(page, navOption(page, "Reader"), { max: 60 });
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
}

export async function focusDocument(page: Page): Promise<void> {
  await expect(pageIndicator(page)).toBeVisible({ timeout: 15_000 });
  await tabTo(page, frameElement(page), { max: 60 });
}

export async function runHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await runPaletteCommand(page, label);
}

export async function armHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await selectPaletteCommand(page, await openPalette(page), label);
}

export async function indicatorText(page: Page): Promise<string> {
  const frame = await readerFrame(page);
  return (await frame.locator("#page-indicator").textContent({ timeout: 5_000 })) ?? "";
}

export async function nowIn(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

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

export interface TurnTiming {
  firstMs: number;
  settledMs: number;
}

export async function defineNameHelper(target: Pick<Page, "evaluate">): Promise<void> {
  await target.evaluate("globalThis.__name = globalThis.__name || ((fn) => fn)");
}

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
