import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openChapterWithDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("click-book-settings") },
});

const clickStatus = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: text });

test.describe("@wf:voice-click-by-name @sc:dictation.toggle @chromium-only", () => {
  test("saying Click Book Settings presses that control", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);

    const dialog = page.getByRole("dialog", { name: "Book Settings" });
    await expect(dialog).toBeVisible({ timeout: 90_000 });
    await expect(dialog.getByRole("textbox", { name: "Book Title" })).toBeFocused();
    await expect(clickStatus(page, "Pressed Book Settings.")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await expect(editorText(page)).not.toContainText("Click Book Settings");

    await stopDictation(page);
  });
});
