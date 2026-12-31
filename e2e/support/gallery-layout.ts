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

export async function columnNames(grid: Locator): Promise<string[]> {
  return grid
    .getByRole("columnheader")
    .evaluateAll((cells) => cells.map((cell) => cell.querySelector("span")?.textContent ?? ""));
}

export async function columnWidths(grid: Locator): Promise<number[]> {
  return grid
    .getByRole("columnheader")
    .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().width)));
}
