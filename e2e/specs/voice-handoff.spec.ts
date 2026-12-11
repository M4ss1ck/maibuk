import type { Page } from "@playwright/test";
import { tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  openChapter,
  startDictation,
  stopDictation,
  voiceAudioArgs,
  voiceStatus,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("go-to-ephemeral-handoff") },
});

const ephemeralEditor = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });

test.describe("@wf:voice-commands-app @chromium-only", () => {
  test("a navigating Voice Command hands Dictation to the editor that takes the caret", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await downloadEnglishFast(page);
    await openChapter(page);
    await startDictation(page);

    await expect(page).toHaveURL(/\/ephemeral$/, { timeout: 90_000 });

    await tabTo(page, ephemeralEditor(page), { max: 60 });
    await expect(ephemeralEditor(page)).toBeFocused();
    await expect(ephemeralEditor(page)).toContainText(/sea was calm/i, { timeout: 30_000 });
    await expect(ephemeralEditor(page)).not.toContainText(/femoral|ephemeral/i);

    await expect(page.getByRole("button", { name: /Stop dictation/ })).toBeVisible();
    await expect(voiceStatus(page)).toHaveText("Voice command: Go to Ephemeral");

    await stopDictation(page);
  });
});
