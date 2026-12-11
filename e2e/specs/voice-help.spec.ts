import { capture } from "../support/capture";
import { expectFocusWithin } from "../support/keyboard";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openChapterWithDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("show-voice-commands") },
});

test.describe("@wf:voice-commands-app @chromium-only", () => {
  test("saying Show voice commands opens the help with its Voice Commands", async ({ page }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);

    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible({ timeout: 90_000 });
    await expectFocusWithin(dialog);
    const notes = dialog.getByRole("listitem").filter({ hasText: "Go to Notes" }).first();
    await expect(notes.getByText(/Voice \(English\)/)).toBeVisible();
    await expect(notes.getByText("Go to Notes")).toHaveCount(2);
    await capture(page, "shortcut-help-voice", { around: [dialog] });

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await expect(editorText(page)).not.toContainText("Show voice commands");
  });
});
