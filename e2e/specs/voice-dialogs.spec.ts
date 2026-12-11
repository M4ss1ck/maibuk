import { holdBlobReads, releaseBlobReads } from "../support/fault";
import { tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openBookSettings,
  openChapter,
  openChapterWithDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("go-to-notes") },
});

test.describe("@wf:voice-commands-app @sc:dictation.toggle @chromium-only", () => {
  test("saying Go to Notes over a dialog closes it and shows the Notes gallery", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);
    const { dialog } = await openBookSettings(page);

    await expect(page).toHaveURL(/\/notes$/, { timeout: 90_000 });
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await openChapter(page);
    await expect(editorText(page)).not.toContainText("Go to Notes");
  });

  test("a busy Export dialog refuses Go to Notes and keeps the route", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);
    const bookUrl = page.url();

    const trigger = page.getByRole("button", { name: "Export Book" });
    await tabTo(page, trigger, { max: 40, backwards: true });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Export Book" });
    await expect(dialog.getByRole("button", { name: "EPUB", exact: true })).toBeFocused();

    await holdBlobReads(page);
    await tabTo(page, dialog.getByRole("button", { name: "Export EPUB", exact: true }), {
      max: 10,
    });
    await page.keyboard.press("Enter");
    const busy = dialog.getByRole("button", { name: "Exporting...", exact: true });
    await expect(busy).toBeDisabled();

    const refusal = "The dialog can't close now, so Go to Notes did not run.";
    await expect(page.getByRole("status").filter({ hasText: refusal })).toHaveCount(1, {
      timeout: 90_000,
    });
    expect(page.url()).toBe(bookUrl);
    await expect(dialog).toBeVisible();
    await expect(busy).toBeDisabled();

    const [download] = await Promise.all([page.waitForEvent("download"), releaseBlobReads(page)]);
    expect(download.suggestedFilename()).toMatch(/\.epub$/);
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(page.url()).toBe(bookUrl);
    await expect(page.getByRole("status").filter({ hasText: refusal })).toBeVisible();

    await expect(editorText(page)).not.toContainText("Go to Notes");
    await stopDictation(page);
  });
});
