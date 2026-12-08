// Shared steps for the Cover Designer specs. The Cover's chrome is the Maps
// editor's (#1121): the Layers card stays shut until the belt's toggle asks
// for it, so every spec that reads Layer rows opens it first.

import { expect, type Locator, type Page } from "@playwright/test";
import { tabToEither } from "./keyboard";

/** Presses the belt's Layers toggle and waits for the card. */
export async function openCoverLayers(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: "Layers", exact: true });
  await tabToEither(page, toggle, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Layers" })).toBeVisible();
}

/** What an open Cover text box lays out: its content, line box, and drawn height. */
export interface CoverTextBoxMetrics {
  /** The height of every line the box lays out, in screen pixels. */
  scrollHeight: number;
  /** One line's height, in screen pixels. */
  lineHeight: number;
  /** The box's own height on screen, which the surface fits to its lines. */
  boxHeight: number;
}

/** Reads an open Cover text box's own layout, to count the rows it draws (#800). */
export async function coverTextBoxMetrics(field: Locator): Promise<CoverTextBoxMetrics> {
  return field.evaluate((element) => {
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("the text box is no textarea");
    const style = getComputedStyle(element);
    return {
      scrollHeight: element.scrollHeight,
      lineHeight: Number.parseFloat(style.lineHeight),
      boxHeight: element.getBoundingClientRect().height,
    };
  });
}
