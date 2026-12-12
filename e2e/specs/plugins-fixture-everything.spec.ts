import type { Locator, Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { capture } from "../support/capture";
import { isFocusWithin, expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { selectPaletteCommand } from "../support/palette";
import { seedSettings } from "../support/storage";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Fixture Everything";
const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const REQUIRED_READ = "Read your Library · Required to enable this Plugin";
const OPTIONAL_LABELS = [
  "Change the focused editor · Optional",
  "Use the clipboard · Optional",
  "Run programs on your computer · Optional",
];

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const pluginRow = (page: Page) => page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) });

async function openPluginsSection(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tree = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
  const pluginsEntry = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
  await expect(tree).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if (await isFocusWithin(tree)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function expandPluginRow(page: Page): Promise<void> {
  await tabTo(page, pluginRow(page), { max: 30 });
  await page.keyboard.press("Enter");
}

const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${PLUGIN_NAME}`, exact: true });

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

async function openPalette(page: Page, name = "Command palette"): Promise<Locator> {
  await page.keyboard.press("F1");
  const dialog = page.getByRole("dialog", { name });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function selectPaletteItem(
  page: Page,
  dialog: Locator,
  query: string,
  key: string
): Promise<void> {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(`>${query}`);
  const searchbox = dialog.getByRole("searchbox");
  await expect
    .poll(async () => (await searchbox.getAttribute("aria-activedescendant")) ?? "")
    .toContain(key);
}

const CHAPTER_A = SEED_CHAPTERS[0].title;
const CHAPTER_B = SEED_CHAPTERS[1].title;
const STAMP = "Stamp";

const stampedToast = (page: Page) =>
  page.getByRole("status").filter({ hasText: /Fixture stamped/ });

async function expectStampedChapterA(page: Page): Promise<void> {
  const toast = stampedToast(page);
  await expect(toast).toContainText(CHAPTER_A, { timeout: 5_000 });
  await expect(toast).not.toContainText(CHAPTER_B);
}

async function waitForPluginReady(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function openChapterA(page: Page): Promise<void> {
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
  const rowA = grid.getByRole("row", { name: CHAPTER_A });
  await expect(rowA).toBeVisible();
  await tabTo(page, grid.getByRole("row", { selected: true }));
  await pressUntilFocused(page, "ArrowUp", rowA);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: `Text of ${CHAPTER_A}` })).toBeVisible();
}

test.describe("fixture-everything approval @wf:plugins-contributions", () => {
  test.use({ library: "empty", unapprovedPlugins: ["fixture-everything"] });

  test("approves it from the permission dialog by keyboard and it starts", async ({ page }) => {
    await openPluginsSection(page);
    await expandPluginRow(page);

    const enable = enableSwitch(page);
    await tabTo(page, enable, { max: 20 });
    await page.keyboard.press("Space");

    const dialog = page.getByRole("dialog", { name: "Review access" });
    await expect(dialog).toBeVisible();
    const required = dialog.getByRole("checkbox", { name: REQUIRED_READ, exact: true });
    await expect(required).toBeChecked();
    await expect(required).toBeDisabled();
    for (const label of OPTIONAL_LABELS) {
      const optional = dialog.getByRole("checkbox", { name: label, exact: true });
      await expect(optional).toBeChecked();
      await tabTo(page, optional, { max: 20 });
      await page.keyboard.press("Space");
      await expect(optional).not.toBeChecked();
    }
    await capture(page, "plugins-fixture-permissions");

    const approve = dialog.getByRole("button", {
      name: "Approve this copy and enable",
      exact: true,
    });
    await tabTo(page, approve, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(enableSwitch(page)).toBeChecked();

    await page.goto("/plugin/fixture-everything/panel");
    await expect(page.getByRole("heading", { name: "Everything fixture", level: 1 })).toBeVisible();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    await capture(page, "plugins-fixture-page");

    await page.reload();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    await openPluginsSection(page);
    await expandPluginRow(page);
    await expect(enableSwitch(page)).toBeChecked();
    await openPermissions(page);
    await expect(
      page.getByRole("checkbox", { name: OPTIONAL_LABELS[0], exact: true })
    ).not.toBeChecked();
  });
});

test.describe("fixture-everything contributions @wf:plugins-contributions", () => {
  test.use({
    library: "oneBookThreeChapters",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("the sidebar entry opens the Plugin page and it renders its content", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Everything fixture")).toBeVisible({ timeout: 15_000 });
    await capture(page, "plugins-fixture-sidebar");

    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Everything fixture"), { max: 10 });
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/plugin\/fixture-everything\/panel$/);
    await expect(page.getByRole("heading", { name: "Everything fixture", level: 1 })).toBeVisible();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
  });

  test("the Command Palette lists the Commands it can run here", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Everything fixture")).toBeVisible({ timeout: 15_000 });

    const dialog = await openPalette(page);
    await selectPaletteCommand(page, dialog, "Open fixture page");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    const reopened = await openPalette(page);
    await selectPaletteCommand(page, reopened, "English only");
  });

  test("the target Command is listed and runs from the palette on the open Chapter", async ({
    page,
  }) => {
    await waitForPluginReady(page);
    await tabTo(page, navOption(page, "Books"));
    await page.keyboard.press("Enter");
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await page.keyboard.press("1");
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: `Text of ${SEED_CHAPTERS[2].title}` })
    ).toBeVisible();

    const dialog = await openPalette(page);
    const option = await selectPaletteCommand(page, dialog, "Stamp");
    await expect(option).toBeVisible();
    await page.keyboard.press("Enter");

    await expect(page.getByRole("status").filter({ hasText: /Fixture stamped .+/ })).toBeVisible({
      timeout: 5_000,
    });
  });

  test("the Settings row the Plugin declares mounts the Plugin's own controls", async ({
    page,
  }) => {
    await openPluginsSection(page);
    await expandPluginRow(page);
    await expect(page.getByRole("switch", { name: "Fixture switch" })).toBeVisible();
    await capture(page, "plugins-fixture-settings-row");
  });

  test("the editor toolbar shows the Plugin's button", async ({ page }) => {
    await seedSettings(page, { toolbarExpanded: true });
    await page.goto("/");
    await expect(navOption(page, "Everything fixture")).toBeVisible({ timeout: 15_000 });
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await page.keyboard.press("1");
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();

    const button = page
      .getByRole("toolbar", { name: "Toolbar" })
      .getByRole("button", { name: "Stamp" });
    await expect(button).toBeVisible({ timeout: 15_000 });
    await capture(page, "plugins-fixture-toolbar");
  });

  test("a Chapter Item Menu shows the Plugin's entry", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Everything fixture")).toBeVisible({ timeout: 15_000 });
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await page.keyboard.press("1");
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
    await page.keyboard.press("Escape");

    const grid = page.getByRole("grid", { name: "Chapters" });
    const row = grid.getByRole("row", { name: SEED_CHAPTERS[1].title });
    await expect(row).toBeVisible();
    await tabTo(page, grid.getByRole("row", { selected: true }));
    await pressUntilFocused(page, "ArrowUp", row);

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: `More actions for ${SEED_CHAPTERS[1].title}` });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Stamp" })).toBeVisible();
    await capture(page, "plugins-fixture-chapter-menu");
  });

  test("localizes its labels, keeping an English-only Command English", async ({ page }) => {
    await seedSettings(page, { language: "es" });
    await page.goto("/");
    const spanishNav = page.getByRole("listbox", { name: "Navegación principal" });
    await expect(spanishNav.getByRole("option", { name: /^Fixture completo/ })).toBeVisible({
      timeout: 15_000,
    });

    const dialog = await openPalette(page, "Paleta de comandos");
    await selectPaletteCommand(page, dialog, "Abrir la página del fixture");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    const reopened = await openPalette(page, "Paleta de comandos");
    await selectPaletteCommand(page, reopened, "English only");
  });
});

test.describe("fixture-everything target Command, four ways @wf:plugins-contributions @sandbox", () => {
  test.use({
    library: "oneBookTwoChapters",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("runs from its Shortcut and names the open Chapter A", async ({ page }) => {
    await openChapterA(page);
    await page.keyboard.press("ControlOrMeta+Alt+e");
    await expectStampedChapterA(page);
  });

  test("runs once from its Shortcut while Chapter A's row is focused", async ({ page }) => {
    await openChapterA(page);
    const pane = page.getByRole("complementary", { name: "Chapter list" });
    for (let i = 0; i < 3; i++) {
      if (await isFocusWithin(pane)) break;
      await page.keyboard.press("Escape");
    }
    const grid = page.getByRole("grid", { name: "Chapters" });
    const rowA = grid.getByRole("row", { name: CHAPTER_A });
    await tabTo(page, grid.getByRole("row", { selected: true }));
    await pressUntilFocused(page, "ArrowUp", rowA);
    await expect(rowA).toBeFocused();

    await page.keyboard.press("ControlOrMeta+Alt+e");

    await expect(stampedToast(page)).toHaveCount(1);
    await expectStampedChapterA(page);
  });

  test("runs on the focused Chapter row, not the open Chapter, when both bindings match", async ({
    page,
  }) => {
    await openChapterA(page);
    const pane = page.getByRole("complementary", { name: "Chapter list" });
    for (let i = 0; i < 3; i++) {
      if (await isFocusWithin(pane)) break;
      await page.keyboard.press("Escape");
    }
    const grid = page.getByRole("grid", { name: "Chapters" });
    const rowB = grid.getByRole("row", { name: CHAPTER_B });
    await tabTo(page, grid.getByRole("row", { selected: true }));
    await pressUntilFocused(page, "ArrowDown", rowB, { max: 10 });
    await expect(rowB).toBeFocused();

    await page.keyboard.press("ControlOrMeta+Alt+e");

    const toast = stampedToast(page);
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText(CHAPTER_B, { timeout: 5_000 });
    await expect(toast).not.toContainText(CHAPTER_A);
  });

  test("runs from the Command Palette by keyboard and names the open Chapter A", async ({
    page,
  }) => {
    await openChapterA(page);
    const dialog = await openPalette(page);
    const option = await selectPaletteCommand(page, dialog, STAMP);
    await expect(option).toBeVisible();
    await capture(page, "plugins-target-palette");
    await page.keyboard.press("Enter");
    await expectStampedChapterA(page);
  });

  test("runs from Chapter A's Item Menu by keyboard and names it", async ({ page }) => {
    await openChapterA(page);
    const pane = page.getByRole("complementary", { name: "Chapter list" });
    for (let i = 0; i < 3; i++) {
      if (await isFocusWithin(pane)) break;
      await page.keyboard.press("Escape");
    }
    const grid = page.getByRole("grid", { name: "Chapters" });
    const rowA = grid.getByRole("row", { name: CHAPTER_A });
    await tabTo(page, grid.getByRole("row", { selected: true }));
    await pressUntilFocused(page, "ArrowUp", rowA);
    await expect(rowA).toBeFocused();

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: `More actions for ${CHAPTER_A}` });
    await expect(menu).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", menu.getByRole("menuitem", { name: STAMP }), {
      max: 15,
    });
    await page.keyboard.press("Enter");
    await expectStampedChapterA(page);
  });

  test("runs from the editor toolbar button and names the open Chapter A", async ({ page }) => {
    await seedSettings(page, { toolbarExpanded: true });
    await openChapterA(page);
    const chapterList = page.getByRole("complementary", { name: "Chapter list" });
    const toolbar = page.getByRole("toolbar", { name: "Toolbar" });
    for (let i = 0; i < 2 && !(await isFocusWithin(chapterList)); i++) {
      await page.keyboard.press("Escape");
    }
    await expectFocusWithin(chapterList);
    for (let i = 0; i < 40; i++) {
      if (await isFocusWithin(toolbar)) break;
      await page.keyboard.press("Tab");
    }
    const button = toolbar.getByRole("button", { name: STAMP, exact: true });
    await expect(button).toBeVisible();
    await pressUntilFocused(page, "ArrowRight", button, { max: 100 });
    await capture(page, "plugins-target-toolbar");
    await page.keyboard.press("Enter");
    await expectStampedChapterA(page);
  });
});

test.describe("fixture-everything on demand @wf:plugins-contributions", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything-on-demand"],
    pluginApprovals: [
      { pluginId: "fixture-everything-on-demand", granted: [...REQUIRED_PERMISSIONS] },
    ],
  });

  test("warm-starts at launch and a Command from the Command Palette reaches it", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(navOption(page, "Everything fixture")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("iframe")).toHaveCount(1);

    const dialog = await openPalette(page);
    await selectPaletteItem(
      page,
      dialog,
      "Open fixture page",
      "command:plugin.fixture-everything-on-demand.openPage"
    );
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/fixture-everything-on-demand\/panel$/);
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
  });
});
