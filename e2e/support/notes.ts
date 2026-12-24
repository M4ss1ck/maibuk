import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { tabTo } from "./keyboard";

export async function leaveNoteText(page: Page): Promise<void> {
  const text = page.getByRole("textbox", { name: "Text", exact: true });
  await tabTo(page, text, { max: 80 });
  await page.keyboard.press("Escape");
  await expect(text).not.toBeFocused();
}
