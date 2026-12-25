import type { Page } from "@playwright/test";
import {
  expectFocusWithin,
  expectTabContained,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { capture } from "../support/capture";
import { longestAnimationMs } from "../support/layout";
import { paletteDialog, runPaletteCommand } from "../support/palette";
import { columnHeaderWidth, dragColumnResizeHandle } from "../support/pointer";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const settingsMain = (page: Page) => page.getByRole("main", { name: "Main content" });

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}

async function chooseFromSelect(
  page: Page,
  trigger: ReturnType<Page["getByRole"]>,
  name: string,
  direction: "ArrowDown" | "ArrowUp" = "ArrowDown"
) {
  await tabTo(page, trigger, { max: 90 });
  await page.keyboard.press("Enter");
  const option = page.getByRole("option", { name, exact: true });
  await pressUntilFocused(page, direction, option, { max: 12 });
  await page.keyboard.press("Enter");
}

test.describe("Settings theme @wf:settings-theme", () => {
  test("Light, Dark, and System are chosen by keyboard, set the html class, and persist", async ({
    page,
  }) => {
    await openSettings(page);
    const theme = settingsMain(page).getByRole("group", { name: "Theme" });
    const button = (name: string) => theme.getByRole("button", { name, exact: true });

    await expect(button("System")).toHaveAttribute("aria-pressed", "true");
    await tabTo(page, button("Dark"));
    await page.keyboard.press("Enter");
    await expect(button("Dark")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.reload();
    await expect(button("Dark")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveClass(/dark/);

    await tabTo(page, button("System"));
    await page.keyboard.press("Enter");
    await expect(button("System")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("color-scheme follows the theme live, so native scrollbars and controls do too", async ({
    page,
  }) => {
    await openSettings(page);
    await capture(page, "settings-scrollbars");
    const theme = settingsMain(page).getByRole("group", { name: "Theme" });
    const button = (name: string) => theme.getByRole("button", { name, exact: true });
    const html = page.locator("html");

    await expect(html).toHaveCSS("color-scheme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html).toHaveCSS("color-scheme", "dark");

    await tabTo(page, button("Light"));
    await page.keyboard.press("Enter");
    await expect(html).toHaveCSS("color-scheme", "light");
    await tabTo(page, button("Dark"));
    await page.keyboard.press("Enter");
    await expect(html).toHaveCSS("color-scheme", "dark");
  });

  test("native-only Window and Always-on-top settings are absent on web", async ({ page }) => {
    await openSettings(page);
    for (const name of ["Launch on startup", "Close to tray", "Always on top", "Window"]) {
      await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    }
  });
});

test.describe("Settings tray Resource Usage @wf:settings-tray-resource-usage", () => {
  test("the web build offers no Resource Usage toggle in Settings or the Command Palette", async ({
    page,
  }) => {
    const label = "Show resource usage in tray";
    await openSettings(page);
    await expect(page.getByRole("switch", { name: label })).toHaveCount(0);
    await expect(page.getByText(label, { exact: true })).toHaveCount(0);

    await page.keyboard.press("F1");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.type(label);
    await expect(palette.getByText("No results", { exact: true })).toBeVisible();
    await expect(palette.getByRole("option", { name: label, exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
  });
});

test.describe("Settings E-ink mode @wf:settings-eink-mode @sc:global.toggleEinkMode", () => {
  test("the switch turns E-ink mode on by keyboard, stills modals, persists, and the Command turns it off", async ({
    page,
  }) => {
    await openSettings(page);
    await capture(page, "settings-appearance");
    const html = page.locator("html");
    const eink = settingsMain(page).getByRole("switch", { name: "E-ink mode" });

    await expect(eink).not.toBeChecked();
    await tabTo(page, eink);
    await page.keyboard.press("Space");
    await expect(eink).toBeChecked();
    await expect(html).toHaveClass(/\beink\b/);
    await expect(html).toHaveAttribute("data-motion", "reduce");
    await expect(settingsMain(page).getByRole("button", { name: "Primary Color" })).toBeDisabled();
    await capture(page, "settings-eink-mode-on");

    await page.keyboard.press("F1");
    const palette = paletteDialog(page);
    await expect(palette).toBeVisible();
    expect(await longestAnimationMs(palette)).toBeLessThan(1);
    await capture(page, "settings-eink-mode-palette");
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    await page.reload();
    await expect(html).toHaveClass(/\beink\b/);
    await expect(eink).toBeChecked();

    await runPaletteCommand(page, "Toggle E-ink mode");
    await expect(html).not.toHaveClass(/\beink\b/);
    await expect(eink).not.toBeChecked();
  });
});

test.describe("Settings primary colour @wf:settings-primary-color", () => {
  test("keyboard changes the accent and persists it", async ({ page }) => {
    await openSettings(page);
    const color = settingsMain(page).getByRole("button", { name: "Primary Color" });
    const reset = settingsMain(page).getByRole("button", { name: "Reset", exact: true });
    await expect(reset).toBeDisabled();
    await tabTo(page, color);
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Primary Color" });
    await expectFocusWithin(picker);
    await expectTabContained(page, picker);
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#123456");
    await page.keyboard.press("Enter");
    await expect(reset).toBeEnabled();
    await expect(page.locator("html")).toHaveCSS("--color-primary", "#123456");
    await expect(page.locator("html")).toHaveCSS("--color-primary-foreground", "#FFFFFF");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(color).toBeFocused();
    await page.reload();
    await expect(page.locator("html")).toHaveCSS("--color-primary", "#123456");
    await expect(page.locator("html")).toHaveCSS("--color-primary-foreground", "#FFFFFF");
  });

  test("the hue thumb sits centred on its track", async ({ page }) => {
    await openSettings(page);
    const color = settingsMain(page).getByRole("button", { name: "Primary Color" });
    await tabTo(page, color);
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Primary Color" });
    await expectFocusWithin(picker);
    await capture(page, "settings-primary-color-picker", { around: [color, picker] });
    const hue = picker.getByRole("slider", { name: "Hue" });
    const thumb = hue.locator("xpath=..");
    const track = thumb.locator("xpath=..");
    const [thumbBox, trackBox] = [await thumb.boundingBox(), await track.boundingBox()];
    const centre = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(centre(thumbBox!) - centre(trackBox!))).toBeLessThanOrEqual(1);
  });

  test("Escape discards an uncommitted hex edit", async ({ page }) => {
    await openSettings(page);
    const color = settingsMain(page).getByRole("button", { name: "Primary Color" });
    const reset = settingsMain(page).getByRole("button", { name: "Reset", exact: true });
    await tabTo(page, color);
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Primary Color" });
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#123456");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(color).toBeFocused();
    await expect(reset).toBeDisabled();
    await expect(page.locator("html")).not.toHaveCSS("--color-primary", "#123456");
  });
});

test.describe("Settings language @wf:settings-language", () => {
  test("Español swaps the UI copy and back, and the choice persists", async ({ page }) => {
    await openSettings(page);
    const general = page.locator('[data-tutorial~="settings.general"]');
    await chooseFromSelect(page, general.getByRole("button", { name: "Language" }), "Español");

    await expect(page.getByRole("heading", { name: "Configuración", level: 1 })).toBeVisible();
    const nav = page.getByRole("listbox", { name: "Navegación principal" });
    await expect(nav.getByRole("option", { name: /^Libros/ })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Configuración", level: 1 })).toBeVisible();

    await chooseFromSelect(
      page,
      general.getByRole("button", { name: "Idioma" }),
      "English",
      "ArrowUp"
    );
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(
      page
        .getByRole("listbox", { name: "Primary navigation" })
        .getByRole("option", { name: /^Books/ })
    ).toBeVisible();
  });
});

test.describe("Settings editor defaults @wf:settings-editor-defaults", () => {
  test("editor defaults are set by keyboard and survive a reload", async ({ page }) => {
    test.slow();
    await openSettings(page);
    const main = settingsMain(page);

    await chooseFromSelect(page, main.getByRole("button", { name: "Font Size" }), "Large");
    await expect(main.getByRole("button", { name: "Font Size" })).toHaveText(/Large/);

    await chooseFromSelect(page, main.getByRole("button", { name: "Font Family" }), "Monospace");
    await expect(main.getByRole("button", { name: "Font Family" })).toHaveText(/Monospace/);

    await chooseFromSelect(page, main.getByRole("button", { name: "Default Format" }), "PDF");
    await expect(main.getByRole("button", { name: "Default Format" })).toHaveText(/PDF/);

    const autoSave = main.getByRole("switch", { name: "Toggle auto-save" });
    await tabTo(page, autoSave, { max: 90 });
    await expect(autoSave).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Space");
    await expect(autoSave).toHaveAttribute("aria-checked", "false");

    const autoClose = main.getByRole("switch", { name: "Toggle auto-close pairs" });
    await tabTo(page, autoClose, { max: 90 });
    await expect(autoClose).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(autoClose).toHaveAttribute("aria-checked", "true");

    const hints = main.getByRole("switch", { name: "Toggle keyboard hints" });
    await tabTo(page, hints, { max: 4, backwards: true });
    await page.keyboard.press("Space");
    await expect(hints).toHaveAttribute("aria-checked", "true");

    const lookups = main.getByRole("switch", { name: "Toggle word lookups in browser" });
    await tabTo(page, lookups, { max: 90 });
    await page.keyboard.press("Space");
    await expect(lookups).toHaveAttribute("aria-checked", "true");

    await page.reload();
    await expect(main.getByRole("button", { name: "Font Size" })).toHaveText(/Large/);
    await expect(main.getByRole("button", { name: "Font Family" })).toHaveText(/Monospace/);
    await expect(main.getByRole("button", { name: "Default Format" })).toHaveText(/PDF/);
    await expect(main.getByRole("switch", { name: "Toggle auto-save" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    await expect(main.getByRole("switch", { name: "Toggle auto-close pairs" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(main.getByRole("switch", { name: "Toggle keyboard hints" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(
      main.getByRole("switch", { name: "Toggle word lookups in browser" })
    ).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("Paste Cleanup @wf:settings-paste-cleanup", () => {
  test("preset, stripped properties, and custom rules are managed by keyboard and persist", async ({
    page,
  }) => {
    await openSettings(page);
    const main = settingsMain(page);

    await chooseFromSelect(
      page,
      main.getByRole("button", { name: "Paste style" }),
      "Plain text only"
    );
    await expect(main.getByRole("button", { name: "Paste style" })).toHaveText(/Plain text only/);

    const advanced = main.getByRole("button", { name: "Advanced" }).first();
    await tabTo(page, advanced, { max: 120 });
    await page.keyboard.press("Enter");

    const textColor = main.getByRole("switch", { name: "Text color" });
    await tabTo(page, textColor, { max: 30 });
    await expect(textColor).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Space");
    await expect(textColor).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(textColor).toHaveAttribute("aria-checked", "true");

    const propertyInput = main.getByPlaceholder("CSS property, e.g. word-spacing");
    await tabTo(page, propertyInput, { max: 40 });
    await page.keyboard.type("word-spacing");
    await page.keyboard.press("Enter");
    await expect(main.getByText("word-spacing", { exact: true })).toBeVisible();

    const manage = main.getByRole("button", { name: "Manage rules" });
    await tabTo(page, manage, { max: 60 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Custom rules" });
    await expect(dialog).toBeVisible();
    await expectFocusWithin(dialog);

    const addRule = dialog.getByRole("button", { name: "Add rule" });
    const nameInput = (index: number) =>
      dialog.getByRole("textbox", { name: "Name", exact: true }).nth(index);

    await tabTo(page, addRule, { max: 20 });
    await page.keyboard.press("Enter");
    await tabTo(page, nameInput(0), { max: 20 });
    await page.keyboard.type("Alpha");

    await tabTo(page, addRule, { max: 20 });
    await page.keyboard.press("Enter");
    await tabTo(page, nameInput(1), { max: 20 });
    await page.keyboard.type("Beta");

    const moveUp = dialog.getByRole("button", { name: "Move up", exact: true });
    await tabTo(page, moveUp.nth(1), { max: 30 });
    await page.keyboard.press("Enter");
    await expect(nameInput(0)).toHaveValue("Beta");
    const moveDown = dialog.getByRole("button", { name: "Move down", exact: true });
    await tabTo(page, moveDown.first(), { max: 30 });
    await page.keyboard.press("Enter");
    await expect(nameInput(0)).toHaveValue("Alpha");

    const enabled = dialog.getByRole("switch", { name: "Enabled" }).first();
    await tabTo(page, enabled, { max: 30 });
    await page.keyboard.press("Space");
    await expect(enabled).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(enabled).toHaveAttribute("aria-checked", "true");

    const remove = dialog.getByRole("button", { name: "Remove", exact: true });
    await tabTo(page, remove.nth(1), { max: 30 });
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("textbox", { name: "Name", exact: true })).toHaveCount(1);
    await expect(nameInput(0)).toHaveValue("Alpha");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manage).toBeFocused();

    await page.reload();
    await expect(main.getByRole("button", { name: "Paste style" })).toHaveText(/Custom/);
    await tabTo(page, main.getByRole("button", { name: "Advanced" }).first(), { max: 120 });
    await page.keyboard.press("Enter");
    await expect(main.getByText("word-spacing", { exact: true })).toBeVisible();
    await expect(main.getByRole("switch", { name: "Text color" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await tabTo(page, main.getByRole("button", { name: "Manage rules" }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Custom rules" })).toBeVisible();
    await expect(
      page
        .getByRole("dialog", { name: "Custom rules" })
        .getByRole("textbox", { name: "Name", exact: true })
    ).toHaveValue("Alpha");
  });
});

test.describe("Metrics Categories @wf:settings-metrics", () => {
  test("categories toggle by keyboard; deleting a data category asks first and persists", async ({
    page,
  }) => {
    await openSettings(page);
    const main = settingsMain(page);

    const writing = main.getByRole("switch", { name: "Writing volume" });
    await tabTo(page, writing, { max: 120 });
    await expect(writing).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Space");
    const dialog = page.getByRole("dialog", { name: "Delete Writing volume?" });
    await expect(dialog).toBeVisible();
    await expectFocusWithin(dialog);
    await tabTo(page, dialog.getByRole("button", { name: "Delete Writing volume" }));
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(writing).toHaveAttribute("aria-checked", "false");

    const engagement = main.getByRole("switch", { name: "Engagement" });
    await tabTo(page, engagement, { max: 30 });
    await expect(engagement).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Space");
    await expect(engagement).toHaveAttribute("aria-checked", "false");

    await page.reload();
    await expect(main.getByRole("switch", { name: "Writing volume" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    await expect(main.getByRole("switch", { name: "Engagement" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  test("Cancel keeps the category on and returns focus to its switch", async ({ page }) => {
    await openSettings(page);
    const main = settingsMain(page);
    const time = main.getByRole("switch", { name: "Time tracking" });

    await tabTo(page, time, { max: 120 });
    await page.keyboard.press("Space");
    const dialog = page.getByRole("dialog", { name: "Delete Time tracking?" });
    await expect(dialog).toBeVisible();
    await expectFocusWithin(dialog);
    await expectTabContained(page, dialog);

    await tabTo(page, dialog.getByRole("button", { name: "Cancel" }));
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(time).toHaveAttribute("aria-checked", "true");
    await expect(time).toBeFocused();
  });
});

test.describe("Settings screens", () => {
  test("full-page captures across scroll stops with Advanced open", async ({ page }) => {
    await openSettings(page);
    const main = settingsMain(page);
    const editorScope = page.locator('[data-tutorial~="settings.editor"]');
    const advancedScope = page.locator('section[data-tutorial="settings.advanced"]');
    const byName = (scope: Page | ReturnType<Page["locator"]>, name: string) =>
      scope.getByRole("button", { name, exact: true });

    await capture(page, "settings-01-top");

    await tabTo(page, byName(main, "Customize shortcuts"), { max: 200 });
    await capture(page, "settings-02-shortcuts");

    await tabTo(page, byName(main, "Create Backup Now"), { max: 200 });
    await capture(page, "settings-03-backups");

    await tabTo(page, byName(editorScope, "Advanced"), { max: 200 });
    await page.keyboard.press("Enter");
    await tabTo(page, byName(main, "Manage rules"), { max: 200 });
    await capture(page, "settings-04-editor");

    await tabTo(page, byName(main, "Start from the beginning"), { max: 200 });
    await capture(page, "settings-05-tutorial");

    await tabTo(page, byName(advancedScope, "Advanced"), { max: 200 });
    await page.keyboard.press("Enter");
    await tabTo(page, byName(advancedScope, "Reset"), { max: 200 });
    await capture(page, "settings-06-advanced");
  });
});

test.describe("Backups Data Table @wf:settings-backups-data-table", () => {
  test("Create Backup Now lists a Manual row; Date sort, Manual filter, persistence, and Reset view work by keyboard", async ({
    page,
  }) => {
    const main = settingsMain(page);
    const byName = (scope: Page | ReturnType<Page["locator"]>, name: string) =>
      scope.getByRole("button", { name, exact: true });
    const grid = main.getByRole("grid", { name: "Backups" });
    const dailyRow = grid.getByRole("row").filter({ hasText: "Daily" });
    const manualRow = grid.getByRole("row").filter({ hasText: "Manual" });
    const dateHeader = grid.getByRole("columnheader", { name: "Date" });

    await openSettings(page);
    await expect
      .poll(
        async () => {
          if ((await dailyRow.count()) > 0) return true;
          await page.reload();
          await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
          return (await dailyRow.count()) > 0;
        },
        { timeout: 20_000 }
      )
      .toBe(true);

    await tabTo(page, byName(main, "Create Backup Now"), { max: 200 });
    await page.keyboard.press("Enter");
    await expect(manualRow).toHaveCount(1);
    await expect(dailyRow).toHaveCount(1);

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 200 });
    await pressUntilFocused(page, "ArrowUp", grid.getByRole("columnheader").first(), { max: 6 });
    await pressUntilFocused(page, "ArrowRight", dateHeader, { max: 6 });
    await page.keyboard.press("Alt+ArrowDown");
    const menu = page.getByRole("menu", { name: "Column options for Date" });
    await expect(menu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu.getByRole("menuitem", { name: "Sort ascending" }),
      { max: 6 }
    );
    await page.keyboard.press("Enter");
    await expect(dateHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(grid.getByRole("row").nth(1)).toContainText("Daily");
    await expect(grid.getByRole("row").nth(2)).toContainText("Manual");

    await tabTo(page, byName(main, "Filters"), { max: 12, backwards: true });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Filters" });
    await expect(dialog).toBeVisible();
    const triggerList = dialog.getByRole("listbox", { name: "Trigger" });
    await tabTo(page, triggerList.getByRole("option").first(), { max: 12 });
    await pressUntilFocused(
      page,
      "ArrowDown",
      triggerList.getByRole("option", { name: /manual/i }),
      {
        max: 6,
      }
    );
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(manualRow).toBeVisible();
    await expect(dailyRow).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(manualRow).toBeVisible();
    await expect(dailyRow).toHaveCount(0);
    await expect(dateHeader).toHaveAttribute("aria-sort", "ascending");

    await tabTo(page, byName(main, "Reset view"), { max: 200 });
    await page.keyboard.press("Enter");
    await expect(dailyRow).toBeVisible();
    await expect(manualRow).toBeVisible();
    await expect(dateHeader).not.toHaveAttribute("aria-sort", "ascending");
  });
});

test.describe("Data Table column resize @wf:data-table-column-resize", () => {
  test("drags the Date header resize handle to widen the column @pointer", async ({ page }) => {
    const main = settingsMain(page);
    const grid = main.getByRole("grid", { name: "Backups" });
    const dailyRow = grid.getByRole("row").filter({ hasText: "Daily" });
    const dateHeader = grid.getByRole("columnheader", { name: "Date" });

    await openSettings(page);
    await expect
      .poll(
        async () => {
          if ((await dailyRow.count()) > 0) return true;
          await page.reload();
          await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
          return (await dailyRow.count()) > 0;
        },
        { timeout: 20_000 }
      )
      .toBe(true);

    const widthBefore = await columnHeaderWidth(dateHeader);
    await dragColumnResizeHandle(page, dateHeader, 40);
    await expect.poll(() => columnHeaderWidth(dateHeader)).toBeGreaterThan(widthBefore);
  });

  test("shows the resize hint from the Date column menu and hides it on Escape", async ({
    page,
  }) => {
    const main = settingsMain(page);
    const grid = main.getByRole("grid", { name: "Backups" });
    const dailyRow = grid.getByRole("row").filter({ hasText: "Daily" });
    const dateHeader = grid.getByRole("columnheader", { name: "Date" });

    await openSettings(page);
    await expect
      .poll(
        async () => {
          if ((await dailyRow.count()) > 0) return true;
          await page.reload();
          await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
          return (await dailyRow.count()) > 0;
        },
        { timeout: 20_000 }
      )
      .toBe(true);

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 200 });
    await pressUntilFocused(page, "ArrowUp", grid.getByRole("columnheader").first(), { max: 6 });
    await pressUntilFocused(page, "ArrowRight", dateHeader, { max: 6 });
    await page.keyboard.press("Alt+ArrowDown");
    const menu = page.getByRole("menu", { name: "Column options for Date" });
    await expect(menu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu.getByRole("menuitem", { name: "Resize column" }),
      { max: 12 }
    );
    await page.keyboard.press("Enter");

    const hint = page
      .getByRole("status")
      .filter({ hasText: "Resize with ← and →, Shift for bigger steps, Enter or Esc to finish" });
    await expect(hint).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(hint).toBeHidden();
  });
});
