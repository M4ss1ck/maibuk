import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  focusChapter,
  openChapterWithDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("focus-activate") },
});

test.describe("@wf:voice-focus-keys @sc:focus.activate @chromium-only", () => {
  test("saying Press Enter opens the focused Chapter", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);
    await focusChapter(page, "The Lamp");

    const text = page.getByRole("textbox", { name: "Text of The Lamp" });
    await expect(text).toBeVisible({ timeout: 90_000 });
    await expect(text).not.toContainText("Press enter key");

    await stopDictation(page);
  });
});
