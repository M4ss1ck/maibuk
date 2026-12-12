import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { runPaletteCommand } from "../support/palette";
import { seedSettings } from "../support/storage";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const EDITOR_WRITE = "editor:write";

const CHAPTER = SEED_CHAPTERS[0].title;

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const chapterText = (page: Page) => page.getByRole("textbox", { name: `Text of ${CHAPTER}` });

async function waitForPluginReady(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function openChapterEditor(page: Page): Promise<void> {
  await waitForPluginReady(page);
  await tabTo(page, navOption(page, "Books"));
  await page.keyboard.press("Enter");

  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();

  await page.keyboard.press("Escape");
  const grid = page.getByRole("grid", { name: "Chapters" });
  const row = grid.getByRole("row", { name: CHAPTER });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row", { selected: true }));
  await pressUntilFocused(page, "ArrowUp", row, { max: 20 });
  await page.keyboard.press("Enter");

  const text = chapterText(page);
  await expect(text).toBeVisible();
  await tabTo(page, text, { max: 20 });
  await expect(text).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
}

test.describe("Plugin writes @wf:plugins-writes @sandbox", () => {
  test.describe("a Chapter write while the author types", () => {
    test.use({
      library: "oneBookThreeChapters",
      plugins: ["fixture-everything"],
      pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
    });

    test("reaches the open editor and keeps every line", async ({ page }) => {
      await openChapterEditor(page);
      const text = chapterText(page);

      await page.keyboard.type("The author wrote this first.");
      await page.keyboard.press("Enter");
      await page.keyboard.type("The author kept writing.");

      await runPaletteCommand(page, "Write chapter");
      await expect(text).toBeFocused();
      await page.keyboard.type(" The author typed on.");

      await runPaletteCommand(page, "Release write chapter");

      await expect(text).toContainText("Plugin wrote this.", { timeout: 10_000 });
      await expect(text).toContainText("The author wrote this first.");
      await expect(text).toContainText("The author kept writing.");
      await expect(text).toContainText("The author typed on.");

      await page.reload();
      const reopened = chapterText(page);
      await expect(reopened).toContainText("Plugin wrote this.");
      await expect(reopened).toContainText("The author wrote this first.");
      await expect(reopened).toContainText("The author kept writing.");
      await expect(reopened).toContainText("The author typed on.");
    });
  });

  test.describe("an editor insert with editor:write granted", () => {
    test.use({
      library: "oneBookThreeChapters",
      plugins: ["fixture-everything"],
      pluginApprovals: [
        {
          pluginId: "fixture-everything",
          granted: [...REQUIRED_PERMISSIONS, EDITOR_WRITE],
        },
      ],
    });

    test("undo restores a Plugin editor insert in one step", async ({ page }) => {
      await openChapterEditor(page);
      const text = chapterText(page);

      await page.keyboard.type("The author wrote an ending.");

      await runPaletteCommand(page, "Insert greeting");
      await expect(text).toContainText("Hello from the Plugin");

      await expect(text).toBeFocused();
      await page.keyboard.press("ControlOrMeta+z");
      await expect(text).not.toContainText("Hello from the Plugin");
      await expect(text).toContainText("The author wrote an ending.");
    });
  });

  test.describe("an editor insert without editor:write", () => {
    test.use({
      library: "oneBookThreeChapters",
      plugins: ["fixture-everything"],
      pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
    });

    test("is refused and changes nothing", async ({ page }) => {
      await openChapterEditor(page);
      const text = chapterText(page);

      await page.keyboard.type("The author wrote an ending.");

      await runPaletteCommand(page, "Insert greeting");
      await expect(
        page
          .getByRole("status")
          .filter({ hasText: "Fixture insert greeting refused: permission-denied" })
      ).toBeVisible({ timeout: 5_000 });
      await expect(text).not.toContainText("Hello from the Plugin");
      await expect(text).toContainText("The author wrote an ending.");
    });
  });
});
