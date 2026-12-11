import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  openChapter,
  startDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("go-to-settings") },
});

test.describe("@wf:voice-commands-app @chromium-only", () => {
  test("a navigating Voice Command to a screen with no editor stops Dictation", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapter(page);
    await startDictation(page);

    await expect(page).toHaveURL(/\/settings/, { timeout: 90_000 });
    const handoffNotice = page.getByRole("status").filter({ hasText: "No editor here" });
    await expect(handoffNotice).toHaveText("No editor here, so Dictation stopped.", {
      timeout: 30_000,
    });

    await page.keyboard.press("g");
    await page.keyboard.press("b");
    await page.getByRole("grid", { name: "Books" }).getByRole("row").first().waitFor();
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
    await expect(page.getByRole("button", { name: /Start dictation/ })).toBeVisible();
  });
});
