import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { capture } from "../support/capture";
import {
  caretText,
  expectFocusWithin,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { SEED_BOOK, SEED_NOTES } from "../support/seed/names";
import { expect, test } from "../support/test";

const ECHO_CHAPTER = "Arrival";
const PLUGIN_NAME = "Echoes";
const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "editor:read",
  "editor:decorate",
];
const ECHO_COUNT = 12;

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const marks = (page: Page) => page.locator("role=mark");

const toast = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: text }).first();

async function openChapter(page: Page, title: string): Promise<void> {
  await page.goto("/");
  await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 60_000 });

  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();

  const grid = page.getByRole("grid", { name: "Chapters" });
  const row = grid.getByRole("row", { name: title });
  await page.keyboard.press("Escape");
  await tabTo(page, grid.getByRole("row", { selected: true }));
  await pressUntilFocused(page, "ArrowUp", row);
  await page.keyboard.press("Enter");

  const text = page.getByRole("textbox", { name: `Text of ${title}` });
  await expect(text).toBeVisible();
  await tabTo(page, text, { max: 20 });
  await page.keyboard.press("ControlOrMeta+End");
}

test.describe("Echoes editor Commands @wf:plugins-echoes-editor @sc:plugin.maibuk-echoes.toggleHighlights @sc:plugin.maibuk-echoes.nextEcho @sc:plugin.maibuk-echoes.previousEcho", () => {
  test.describe("Chapter editor", () => {
    test.use({
      library: "echoesBook",
      plugins: ["maibuk-echoes"],
      pluginApprovals: [{ pluginId: "maibuk-echoes", granted: [...REQUIRED_PERMISSIONS] }],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("its Default Shortcut toggles labelled highlights off and on", async ({ page }) => {
      await openChapter(page, ECHO_CHAPTER);
      await expect(marks(page)).toHaveCount(0);

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
      await expect(marks(page).first()).toHaveAccessibleDescription(
        "harbor, repeated 4 words later"
      );

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(0);
    });

    test("the first toggle after a cold start paints highlights and presses the button", async ({
      page,
    }) => {
      await openChapter(page, ECHO_CHAPTER);
      await expect(marks(page)).toHaveCount(0);
      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
      await expect(marks(page).first()).toHaveAccessibleDescription(
        "harbor, repeated 4 words later"
      );
    });

    test("Next and Previous move the caret, announce, and wrap at both ends", async ({ page }) => {
      await openChapter(page, ECHO_CHAPTER);
      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);

      await page.keyboard.press("Alt+F8");
      await expect(toast(page, "Echo 1 of 12: harbor, repeated 4 words later")).toBeVisible();
      await expect.poll(async () => (await caretText(page)).startsWith("harbor")).toBe(true);

      await page.keyboard.press("Alt+Shift+F8");
      await expect(toast(page, "Echo 12 of 12: night, repeated 6 words earlier")).toBeVisible();
      await expect.poll(async () => (await caretText(page)).startsWith("night")).toBe(true);

      await page.keyboard.press("Alt+F8");
      await expect(toast(page, "Echo 1 of 12: harbor, repeated 4 words later")).toBeVisible();
      await expect.poll(async () => (await caretText(page)).startsWith("harbor")).toBe(true);
    });

    test("with highlights off, Next announces they are off and moves nothing", async ({ page }) => {
      await openChapter(page, ECHO_CHAPTER);
      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(0);

      const before = await caretText(page);
      await page.keyboard.press("Alt+F8");
      await expect(toast(page, "Echo highlights are off")).toBeVisible();
      await expect(marks(page)).toHaveCount(0);
      await expect.poll(async () => caretText(page)).toBe(before);
    });

    test("with Color highlights by echo on, each Echo paints in its own color", async ({
      page,
    }) => {
      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
      const accordion = page.getByRole("button", { name: "Echoes" });
      await expect(accordion).toBeVisible({ timeout: 20_000 });
      await tabTo(page, accordion, { max: 250 });
      await page.keyboard.press("Enter");
      const colorSwitch = page.getByRole("switch", {
        name: "Color highlights by echo",
        exact: true,
      });
      await expect(colorSwitch).toBeVisible({ timeout: 15_000 });
      await expect(colorSwitch).not.toBeChecked();
      await tabTo(page, colorSwitch);
      await page.keyboard.press("Space");
      await expect(colorSwitch).toBeChecked();
      await tabTo(page, navOption(page, "Books"), { max: 80 });
      await page.keyboard.press("Enter");
      await expect(page.getByRole("grid", { name: "Books" })).toBeVisible({ timeout: 20_000 });

      await openChapter(page, ECHO_CHAPTER);
      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
      await capture(page, "echo-colors-on");

      const harbor = page.locator("role=mark").filter({ hasText: /^harbor$/ });
      await expect(harbor).toHaveCount(4);
      for (const mark of await harbor.all()) {
        await expect(mark).toHaveCSS("text-decoration-color", "rgb(185, 133, 70)");
      }
      const night = page.locator("role=mark").filter({ hasText: /^night$/ });
      await expect(night.first()).toHaveCSS("text-decoration-color", "rgb(169, 41, 255)");
    });

    test("the editor toolbar button toggles the same highlights", async ({ page }) => {
      await seedSettings(page, { toolbarExpanded: true });
      await openChapter(page, ECHO_CHAPTER);

      const toolbar = page.getByRole("toolbar", { name: "Toolbar" });
      const button = toolbar.getByRole("button", { name: "Toggle echo highlights", exact: true });
      await expect(button).toBeEnabled();

      await page.keyboard.press("Escape");
      await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
      for (let i = 0; i < 40; i++) {
        if (await isFocusWithin(toolbar)) break;
        await page.keyboard.press("Tab");
      }
      await pressUntilFocused(page, "ArrowRight", button, { max: 200 });
      await expect(button).toBeFocused();

      await expect(marks(page)).toHaveCount(0);
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await page.keyboard.press("Enter");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
      await expect(
        toolbar.getByRole("button", { name: "Toggle echo highlights", pressed: true })
      ).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(marks(page)).toHaveCount(0);
      await expect(
        toolbar.getByRole("button", { name: "Toggle echo highlights", pressed: false })
      ).toBeVisible();
    });
  });

  test.describe("Chapter editor, caret never placed", () => {
    test.use({
      library: "echoesBook",
      plugins: ["maibuk-echoes"],
      pluginApprovals: [{ pluginId: "maibuk-echoes", granted: [...REQUIRED_PERMISSIONS] }],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("toggles from its Shortcut straight from the Chapter list", async ({ page }) => {
      await page.goto("/");
      await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 60_000 });
      const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
      await page.keyboard.press("1");
      await expect(card).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();

      const grid = page.getByRole("grid", { name: "Chapters" });
      const row = grid.getByRole("row", { name: ECHO_CHAPTER });
      await page.keyboard.press("Escape");
      await tabTo(page, grid.getByRole("row", { selected: true }));
      await pressUntilFocused(page, "ArrowUp", row);
      await page.keyboard.press("Enter");
      const text = page.getByRole("textbox", { name: `Text of ${ECHO_CHAPTER}` });
      await expect(text).toBeVisible();
      await page.keyboard.press("Escape");
      await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(ECHO_COUNT);
    });
  });

  test.describe("Note editor", () => {
    test.use({
      library: "notesWithLinksAndTags",
      plugins: ["maibuk-echoes"],
      pluginApprovals: [{ pluginId: "maibuk-echoes", granted: [...REQUIRED_PERMISSIONS] }],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("a Note editor toggles highlights for its own content", async ({ page }) => {
      await page.goto("/notes");
      await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 60_000 });

      const grid = page.getByRole("grid", { name: "Notes" });
      const card = grid.getByRole("row", { name: new RegExp(SEED_NOTES.keeperLog) });
      await expect(card).toHaveCount(1);
      await tabTo(page, grid.getByRole("row").first(), { max: 40 });
      await page.keyboard.press("Home");
      await pressUntilFocused(page, "ArrowRight", card, { max: 10 });
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/notes\/.+/);

      const text = page.getByRole("textbox", { name: "Text", exact: true });
      await tabTo(page, text, { max: 80 });
      await expect(text).toBeFocused();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("The door opened. The door closed.");
      await expect(marks(page)).toHaveCount(0);

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(2);
      await expect(marks(page).first()).toHaveAccessibleDescription("door, repeated 3 words later");
    });

    async function openTideTables(page: Page): Promise<void> {
      await page.goto("/notes");
      await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 60_000 });
      const grid = page.getByRole("grid", { name: "Notes" });
      const card = grid.getByRole("row", { name: new RegExp(SEED_NOTES.tideTables) });
      await expect(card).toHaveCount(1);
      await tabTo(page, grid.getByRole("row").first(), { max: 40 });
      await page.keyboard.press("Home");
      await pressUntilFocused(page, "ArrowRight", card, { max: 10 });
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/notes\/.+/);
      await expect(page.getByRole("textbox", { name: "Text", exact: true })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Text", exact: true })).not.toBeFocused();
    }

    const WATER = /^water, repeated \d+ words later$/;

    test("an existing Note toggles from its Shortcut before the caret is placed", async ({
      page,
    }) => {
      await openTideTables(page);
      await expect(marks(page)).toHaveCount(0);

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(2);
      await expect(marks(page).first()).toHaveAccessibleDescription(WATER);
    });

    test("an existing Note toggles from the toolbar button before the caret is placed", async ({
      page,
    }) => {
      await seedSettings(page, { toolbarExpanded: true });
      await openTideTables(page);
      const text = page.getByRole("textbox", { name: "Text", exact: true });
      const toolbar = page.getByRole("toolbar", { name: "Toolbar" });
      const button = toolbar.getByRole("button", { name: "Toggle echo highlights", exact: true });
      await expect(button).toBeEnabled();

      for (let i = 0; i < 80; i++) {
        if (await isFocusWithin(toolbar)) break;
        await page.keyboard.press("Tab");
        await expect(text).not.toBeFocused();
      }
      await pressUntilFocused(page, "ArrowRight", button, { max: 200 });
      await page.keyboard.press("Enter");

      await expect.soft(marks(page)).toHaveCount(2);
      await capture(page, "echoes-note-no-caret");
      await expect(marks(page)).toHaveCount(2);
      await expect(marks(page).first()).toHaveAccessibleDescription(WATER);
      await expect(
        toolbar.getByRole("button", { name: "Toggle echo highlights", pressed: true })
      ).toBeVisible();
    });
  });

  test.describe("Ephemeral", () => {
    test.use({
      plugins: ["maibuk-echoes"],
      pluginApprovals: [{ pluginId: "maibuk-echoes", granted: [...REQUIRED_PERMISSIONS] }],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("the Ephemeral toggles highlights in its Spell Check language", async ({ page }) => {
      await page.goto("/ephemeral");
      await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 60_000 });
      const text = page.getByRole("textbox", { name: "Text", exact: true });
      await tabTo(page, text, { max: 40 });
      await page.keyboard.type("The door opened. The door closed.");
      await expect(marks(page)).toHaveCount(0);

      await page.keyboard.press("Alt+F7");
      await expect.soft(marks(page)).toHaveCount(2);
      await capture(page, "echoes-ephemeral");
      await expect(marks(page)).toHaveCount(2);
      await expect(marks(page).first()).toHaveAccessibleDescription("door, repeated 3 words later");

      await page.keyboard.press("Alt+F7");
      await expect(marks(page)).toHaveCount(0);
    });
  });
});
