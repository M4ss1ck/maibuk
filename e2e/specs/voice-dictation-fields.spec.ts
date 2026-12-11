import { capture } from "../support/capture";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  openChapter,
  startDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("go-to-books-new-book") },
});

test.describe("@wf:dictation-fields @sc:dictation.toggle @chromium-only", () => {
  test("a dictated line queued during navigation lands in the New Book fields, and Press Enter creates the Book", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapter(page);
    await startDictation(page);

    await expect(page).toHaveURL(/\/$/, { timeout: 90_000 });

    await page.keyboard.press("Alt+n");
    const dialog = page.getByRole("dialog", { name: "New Book" });
    await expect(dialog).toBeVisible();
    const titleField = dialog.getByRole("textbox", { name: "Book Title" });
    await expect(titleField).toBeFocused();

    await expect(titleField).toHaveValue(/silent harbor/i, { timeout: 30_000 });
    await expect(titleField).not.toHaveValue(/go to books/i);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(titleField).toHaveValue("");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(titleField).toHaveValue(/silent harbor/i);

    await capture(page, "dictation-field-new-book", { around: [dialog] });

    const authorField = dialog.getByRole("textbox", { name: "Author Name" });
    await expect(authorField).toBeFocused({ timeout: 30_000 });
    await expect(authorField).toHaveValue(/harbor author/i, { timeout: 30_000 });

    await expect(dialog).toBeHidden({ timeout: 60_000 });
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await expect(page.getByRole("heading", { name: /silent harbor/i, level: 1 })).toBeVisible();

    await stopDictation(page);
  });
});
