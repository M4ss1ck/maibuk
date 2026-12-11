import { expect, test } from "../support/test";
import {
  openVoiceCommands,
  phraseField,
  phraseList,
  recordingStatus,
  selectLanguage,
  startRecording,
} from "../support/phrase-recording";
import { downloadSpanishFast, voiceAudioArgs } from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("record-letra-gruesa") },
});

test.describe("@wf:dictation-record-phrase @sc:dictation.recordPhrase @chromium-only", () => {
  test("on the Spanish tab the recording listens in Spanish and its phrase is added", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await downloadSpanishFast(page);
    const dialog = await openVoiceCommands(page);
    await selectLanguage(page, dialog, "Spanish");
    const field = phraseField(dialog);

    await startRecording(page, dialog, "Spanish");
    await expect(field).toHaveValue("letra gruesa", { timeout: 120_000 });
    await expect(field).toBeFocused();
    await expect(recordingStatus(dialog)).toHaveText("Heard: letra gruesa");

    await page.keyboard.press("Enter");
    await expect(phraseList(dialog)).toContainText("letra gruesa");
    await expect(field).toHaveValue("");
  });
});
