import type { Page } from "@playwright/test";

export async function forceDownloadSaves(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", {
      configurable: true,
      writable: true,
      value: undefined,
    });
  });
}
