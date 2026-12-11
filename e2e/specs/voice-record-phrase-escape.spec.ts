import { expect, test } from "../support/test";
import {
  openVoiceCommands,
  phraseField,
  recordingStatus,
  startRecording,
} from "../support/phrase-recording";
import { downloadEnglishFast, voiceAudioArgs } from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("record-make-it-heavy") },
});

test.describe("@wf:dictation-record-phrase @sc:dictation.recordPhrase @chromium-only", () => {
  test("Escape cancels the recording and does not close the dialog", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    const dialog = await openVoiceCommands(page);
    const field = phraseField(dialog);

    await startRecording(page, dialog, "English");

    await page.keyboard.press("Escape");
    await expect(recordingStatus(dialog)).toHaveText("Recording cancelled.");
    await expect(dialog).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("");
  });
});
