// Shared steps for the Cover Designer specs. The Cover's chrome is the Maps
// editor's (#1121): the Layers card stays shut until the belt's toggle asks
// for it, so every spec that reads Layer rows opens it first.

import { expect, type Page } from "@playwright/test";
import { tabToEither } from "./keyboard";

/** Presses the belt's Layers toggle and waits for the card. */
export async function openCoverLayers(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: "Layers", exact: true });
  await tabToEither(page, toggle, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Layers" })).toBeVisible();
}
