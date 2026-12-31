import type { Locator, Page } from "@playwright/test";

export const galleryCollection = (page: Page): Locator => page.locator("[data-gallery-layout]");

export async function watchZoomKeys(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.addEventListener("keydown", (event) => {
      document.documentElement.dataset.zoomKeyPrevented = String(event.defaultPrevented);
    });
  });
}

export async function lastZoomKeyPrevented(page: Page): Promise<string | undefined> {
  return await page.evaluate(() => document.documentElement.dataset.zoomKeyPrevented);
}

export async function pageZoomState(page: Page): Promise<{ ratio: number; scale: number }> {
  return await page.evaluate(() => ({
    ratio: window.devicePixelRatio,
    scale: window.visualViewport?.scale ?? 1,
  }));
}
