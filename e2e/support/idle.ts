import type { Page } from "@playwright/test";

export async function delayIdleWork(page: Page, ms: number): Promise<void> {
  await page.addInitScript((ms) => {
    const original = window.requestIdleCallback?.bind(window);
    window.requestIdleCallback = (callback: IdleRequestCallback, options?: IdleRequestOptions) =>
      window.setTimeout(() => {
        if (original) original(callback, options);
        else callback({ didTimeout: false, timeRemaining: () => 0 });
      }, ms);
  }, ms);
}

export async function waitForIdleWork(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const settle = () => setTimeout(resolve, 50);
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(settle);
        } else {
          setTimeout(settle, 0);
        }
      })
  );
}
