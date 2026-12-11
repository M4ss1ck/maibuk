import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openBookSettings,
  openChapterWithDictation,
  stopDictation,
  voiceAudioArgs,
  voiceStatus,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("focus-next") },
});

test.describe("@wf:voice-focus-keys @sc:focus.next @chromium-only", () => {
  test("saying Press Tab moves focus from Book Title to Subtitle", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);
    const { dialog } = await openBookSettings(page);

    await expect(dialog.getByRole("textbox", { name: "Subtitle" })).toBeFocused({
      timeout: 90_000,
    });

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await expect(voiceStatus(page)).toHaveText("Voice command: Press Tab");
    await expect(editorText(page)).not.toContainText("Press Tab");

    await stopDictation(page);
  });
});
