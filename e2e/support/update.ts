import type { Page } from "@playwright/test";
import type { UpdateSeamScript } from "../../src/features/update/e2e-seam";

export type { UpdateSeamScript };

export async function armUpdate(page: Page, script: UpdateSeamScript): Promise<void> {
  await page.waitForFunction(() => "__maibukUpdateSeam" in window);
  await page.evaluate((armed) => window.__maibukUpdateSeam?.arm(armed), script);
}
