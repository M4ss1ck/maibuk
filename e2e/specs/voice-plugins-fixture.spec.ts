import { existsSync } from "node:fs";
import type { PluginPermissionId } from "@/features/plugins/types";
import { resolve } from "node:path";
import { expect, test } from "../support/test";
import {
  downloadEnglishFast,
  editorText,
  openChapterWithDictation,
  voiceAudioArgs,
} from "../support/voice-focus";

const AUDIO = resolve(
  import.meta.dirname,
  "../../vendor/moonshine/e2e-voice/fixture-open-page.wav"
);

if (!existsSync(AUDIO)) {
  throw new Error(
    `Missing ${AUDIO}: run \`pnpm e2e:voice-audio\` to synthesize the E2E Voice Command audio.`
  );
}

const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];

test.use({
  library: "oneBookTwoChapters",
  plugins: ["fixture-everything"],
  pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  launchOptions: { args: voiceAudioArgs("fixture-open-page") },
});

test.describe("@wf:plugins-contributions @chromium-only", () => {
  test("saying a Plugin Command's label runs it, not text", async ({ page }) => {
    test.setTimeout(300_000);
    await downloadEnglishFast(page);
    await openChapterWithDictation(page);

    await expect(page).toHaveURL(/\/plugin\/fixture-everything\/panel$/, { timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "Everything fixture", level: 1 })).toBeVisible();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    await expect(editorText(page)).toHaveCount(0);
  });
});
