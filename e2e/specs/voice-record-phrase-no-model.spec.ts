import { expect, test } from "../support/test";
import { openVoiceCommands, recordButton, selectLanguage } from "../support/phrase-recording";
import { voiceAudioArgs } from "../support/voice-focus";
import { tabTo } from "../support/keyboard";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("record-letra-gruesa") },
});

test.describe("@wf:dictation-record-phrase @sc:dictation.recordPhrase @chromium-only", () => {
  test("with no model for the language the field shows the download alert", async ({ page }) => {
    const dialog = await openVoiceCommands(page);
    await selectLanguage(page, dialog, "Spanish");

    await tabTo(page, recordButton(dialog));
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("alert")).toHaveText(
      "No Spanish dictation model is downloaded. Download one in Settings → Dictation."
    );
    await expect(dialog).toBeVisible();
  });
});
