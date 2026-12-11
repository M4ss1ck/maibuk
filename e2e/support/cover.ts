import { expect, type Locator, type Page } from "@playwright/test";
import { tabToEither } from "./keyboard";

export async function openCoverLayers(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: "Layers", exact: true });
  await tabToEither(page, toggle, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Layers" })).toBeVisible();
}

export interface CoverTextBoxMetrics {
  scrollHeight: number;
  lineHeight: number;
  boxHeight: number;
}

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
