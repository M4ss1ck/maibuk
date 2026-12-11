import { expect, test } from "../support/test";
import {
  openVoiceCommands,
  phraseField,
  phraseList,
  recordingStatus,
  startRecording,
} from "../support/phrase-recording";
import { downloadEnglishFast, voiceAudioArgs } from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("record-make-it-heavy") },
});

test.describe("@wf:dictation-record-phrase @sc:dictation.recordPhrase @chromium-only", () => {
  test("a recorded phrase no Command owns is added with Enter", async ({ page }) => {
    test.setTimeout(300_000);
    await downloadEnglishFast(page);
    const dialog = await openVoiceCommands(page);
    const field = phraseField(dialog);

    await startRecording(page, dialog, "English");
    await expect(field).toHaveValue("make it heavy", { timeout: 120_000 });
    await expect(field).toBeFocused();
    await expect(recordingStatus(dialog)).toHaveText("Heard: make it heavy");

    await page.keyboard.press("Enter");
    await expect(phraseList(dialog)).toContainText("make it heavy");
    await expect(field).toHaveValue("");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
  });
});
