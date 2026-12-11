import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openBookSettings,
  openChapterWithDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("click-cancel") },
});

test.describe("@wf:voice-click-by-name @sc:dictation.toggle @chromium-only", () => {
  test("saying Click Cancel presses the dialog control, not one behind it", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);
    const { dialog, trigger } = await openBookSettings(page);

    await expect(dialog).toBeHidden({ timeout: 90_000 });
    await expect(trigger).toBeFocused();

    await expect(editorText(page)).not.toContainText("Click Cancel");

    await stopDictation(page);
  });
});
