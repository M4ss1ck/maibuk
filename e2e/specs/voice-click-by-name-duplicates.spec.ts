import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";
import { capture } from "../support/capture";
import { seedSettings } from "../support/storage";
import {
  downloadEnglishFast,
  editorText,
  openChapter,
  startDictation,
  stopDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

test.use({
  library: "oneBookThreeChapters",
  launchOptions: { args: voiceAudioArgs("click-bold-then-one") },
});

async function selectFirstWords(page: Page, count: number) {
  await page.keyboard.press("Home");
  await page.keyboard.down("Shift");
  for (let i = 0; i < count; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
}

test.describe("@wf:voice-click-by-name @sc:dictation.toggle @chromium-only", () => {
  test("duplicate names show badges and a number presses exactly one", async ({ page }) => {
    test.setTimeout(240_000);
    await seedSettings(page, { toolbarExpanded: true });
    await downloadEnglishFast(page);
    await openChapter(page);
    await startDictation(page);

    await selectFirstWords(page, 5);
    await expect(page.getByRole("toolbar", { name: "Selection formatting" })).toBeVisible({
      timeout: 10_000,
    });

    const clickStatus = page.getByRole("status").filter({ hasText: /matches/ });
    await expect(clickStatus).toHaveText("2 matches. Say click and a number.", {
      timeout: 90_000,
    });

    await capture(page, "click-by-name-badges");

    await expect(editorText(page).locator("strong")).toBeVisible({ timeout: 90_000 });
    await expect(editorText(page)).not.toContainText("Click Bold");
    await expect(editorText(page)).not.toContainText("Click one");

    await stopDictation(page);
  });
});
