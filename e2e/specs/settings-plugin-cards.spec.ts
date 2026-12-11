import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { runningAnimationCount } from "../support/layout";
import { expectFocusWithin, isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { selectPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Echoes";
const DESCRIPTION =
  "Points out words and phrases repeated closely enough, or often enough, that a reader would notice.";

const main = (page: Page) => page.getByRole("main", { name: "Main content" });
const navOption = (page: Page, name: string) =>
  page
    .getByRole("listbox", { name: "Primary navigation" })
    .getByRole("option", { name: new RegExp(`^${name}`) });
const card = (page: Page) => page.locator('[data-settings-row="pluginCard.maibuk-echoes"]');
const cardTrigger = (page: Page) => card(page).getByRole("button").first();
const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${PLUGIN_NAME}`, exact: true });
const permissionsTrigger = (page: Page) => page.getByRole("button", { name: /Plugin permissions/ });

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
  await expectFocusWithin(tree);
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(main(page).getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function chooseFromSelect(
  page: Page,
  trigger: ReturnType<Page["getByRole"]>,
  name: string,
  direction: "ArrowDown" | "ArrowUp" = "ArrowDown"
): Promise<void> {
  await tabTo(page, trigger, { max: 90 });
  await page.keyboard.press("Enter");
  const option = page.getByRole("option", { name, exact: true });
  await pressUntilFocused(page, direction, option, { max: 12 });
  await page.keyboard.press("Enter");
}

test.use({
  library: "echoesBook",
  plugins: ["maibuk-echoes"],
  builtInPlugins: [{ id: "maibuk-echoes" }],
});

test.describe("Settings Plugin cards @wf:settings-plugin-cards", () => {
  test("first sight: the Echoes switch is off and its entry is not available", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Books")).toBeVisible();
    await expect(navOption(page, PLUGIN_NAME)).toHaveCount(0);

    await page.keyboard.press("F1");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.type("Open Echoes");
    await expect(palette.getByRole("option", { name: "Open Echoes", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await openPluginsSection(page);
    await expect(card(page)).toBeVisible();
    await expect(enableSwitch(page)).not.toBeChecked();
    await capture(page, "settings-plugin-cards-collapsed");
    const cardBox = await card(page).boundingBox();
    const headerBox = await cardTrigger(page).locator("xpath=..").boundingBox();
    expect((cardBox?.height ?? 0) - (headerBox?.height ?? 0)).toBeLessThanOrEqual(2);
  });

  test("the switch turns Echoes on, and Open Echoes opens its report", async ({ page }) => {
    await openPluginsSection(page);
    const toggle = enableSwitch(page);
    await tabTo(page, toggle, { max: 60 });
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();

    await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 20_000 });

    await page.keyboard.press("F1");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await selectPaletteCommand(page, palette, "Open Echoes", { timeout: 20_000 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
    await expect(page.getByRole("heading", { name: PLUGIN_NAME, level: 1 })).toBeVisible();
  });

  test("the card expands to the description and the pre-granted Permissions", async ({ page }) => {
    await openPluginsSection(page);
    const trigger = cardTrigger(page);
    await tabTo(page, trigger, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await capture(page, "settings-plugin-cards-expanded");

    await expect(card(page).locator("p").first()).toHaveText(DESCRIPTION);

    await expect(card(page).getByText("Needs attention", { exact: true })).toHaveCount(0);

    const permissions = permissionsTrigger(page);
    await expect(permissions).toHaveAttribute("aria-expanded", "false");
    const permissionsBox = await permissions.locator("xpath=..").boundingBox();
    const permissionsTriggerBox = await permissions.boundingBox();
    expect(
      (permissionsBox?.height ?? 0) - (permissionsTriggerBox?.height ?? 0)
    ).toBeLessThanOrEqual(2);
    await tabTo(page, permissions, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(permissions).toHaveAttribute("aria-expanded", "true");
    await expect(card(page).getByRole("checkbox", { name: /Read your Library/ })).toBeVisible();
  });

  test("the collapsed Permissions panel takes no space on first open, and still animates", async ({
    page,
  }) => {
    await openPluginsSection(page);
    const trigger = cardTrigger(page);
    await tabTo(page, trigger, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const permissions = permissionsTrigger(page);
    await expect(permissions).toHaveAttribute("aria-expanded", "false");
    const panelId = await permissions.getAttribute("aria-controls");
    expect(panelId).not.toBeNull();
    const panel = page.locator(`[id="${panelId}"]`);
    const panelHeight = async () => Math.round((await panel.boundingBox())?.height ?? -1);
    await expect.poll(panelHeight).toBe(0);
    await capture(page, "settings-plugin-card-permissions-collapsed", { around: [card(page)] });

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await tabTo(page, permissions, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(permissions).toHaveAttribute("aria-expanded", "true");
    expect(await runningAnimationCount(panel)).toBeGreaterThan(0);
    await expect.poll(panelHeight).toBeGreaterThan(0);

    await page.keyboard.press("Enter");
    await expect(permissions).toHaveAttribute("aria-expanded", "false");
    expect(await runningAnimationCount(panel)).toBeGreaterThan(0);
    await expect.poll(panelHeight).toBe(0);
  });

  test("the outline lists the card by name and choosing it reveals it", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });

    const nav = page.getByRole("navigation", { name: "Settings sections" });
    const tree = nav.getByRole("treegrid", { name: "Settings sections" });
    const search = nav.getByRole("searchbox", { name: "Search settings" });
    await tabTo(page, search, { max: 150 });
    await page.keyboard.type(PLUGIN_NAME);
    const entry = tree.getByRole("row", { name: /^Echoes(, current)?$/ });
    await expect(entry).toBeVisible();
    const sectionRow = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
    await tabTo(page, sectionRow, { max: 12 });
    await pressUntilFocused(page, "ArrowDown", entry, { max: 6 });
    await page.keyboard.press("Enter");

    const trigger = cardTrigger(page);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  test("the card and its switch names follow the UI language", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const general = page.locator('[data-tutorial~="settings.general"]');
    await chooseFromSelect(page, general.getByRole("button", { name: "Language" }), "Español");
    await expect(page.getByRole("heading", { name: "Configuración", level: 1 })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Secciones de configuración" });
    const tree = nav.getByRole("treegrid", { name: "Secciones de configuración" });
    const search = nav.getByRole("searchbox", { name: "Buscar en la configuración" });
    await tabTo(page, search, { max: 150 });
    await page.keyboard.type("Ecos");
    const entry = tree.getByRole("row", { name: /^Ecos(, actual)?$/ });
    await expect(entry).toBeVisible();
    const sectionRow = tree.getByRole("row", { name: /^Plugins(, actual)?$/ });
    await tabTo(page, sectionRow, { max: 12 });
    await pressUntilFocused(page, "ArrowDown", entry, { max: 6 });
    await page.keyboard.press("Enter");
    await expect(cardTrigger(page)).toBeFocused();

    await expect(cardTrigger(page)).toHaveAccessibleName(/^Ecos/);
    await expect(page.getByRole("switch", { name: "Activar Ecos", exact: true })).toBeVisible();
  });

  test("with reduced motion the card still expands", async ({ page }) => {
    await openPluginsSection(page);
    const trigger = cardTrigger(page);
    await tabTo(page, trigger, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(card(page).locator("p").first()).toHaveText(DESCRIPTION);
  });
});
