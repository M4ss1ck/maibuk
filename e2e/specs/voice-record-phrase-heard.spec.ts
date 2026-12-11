import { capture } from "../support/capture";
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
  launchOptions: { args: voiceAudioArgs("record-make-italic") },
});

test.describe("@wf:dictation-record-phrase @sc:dictation.recordPhrase @chromium-only", () => {
  test("a recorded phrase is taken as heard, and the conflict check still decides", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await downloadEnglishFast(page);
    const dialog = await openVoiceCommands(page);
    await capture(page, "record-phrase-dialog", { around: [dialog] });
    const field = phraseField(dialog);

    await startRecording(page, dialog, "English");
    await capture(page, "record-phrase-listening", { around: [dialog] });

    await expect(field).toHaveValue("make italic", { timeout: 120_000 });
    await expect(field).toBeFocused();
    await expect(recordingStatus(dialog)).toHaveText("Heard: make italic");
    await capture(page, "record-phrase-heard", { around: [dialog] });

    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("alert")).toHaveText("make italic already runs Italic.");
    await expect(field).toHaveValue("make italic");
    await expect(phraseList(dialog)).not.toContainText("make italic");
  });
});
