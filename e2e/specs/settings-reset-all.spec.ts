import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  expectTabContained,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { expect, test } from "../support/test";

const ROW_NAME = "Approvals Fixture";
const ran = (page: Page) =>
  page.getByRole("status").filter({ hasText: "approvals fixture running" });
const devMode = (page: Page) => page.getByRole("switch", { name: "Development mode" });
const pluginRow = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${ROW_NAME} v\\d`) });
const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${ROW_NAME}`, exact: true });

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
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function expandPluginRow(page: Page): Promise<Locator> {
  const row = pluginRow(page);
  await tabTo(page, row, { max: 30 });
  await page.keyboard.press("Enter");
  return row;
}

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

async function openAdvanced(page: Page): Promise<Locator> {
  const toggle = page.getByRole("button", { name: "Advanced", exact: true }).last();
  await tabTo(page, toggle, { max: 200 });
  await page.keyboard.press("Enter");
  const section = page
    .locator("section")
    .filter({ has: page.getByRole("button", { name: "Export", exact: true }) });
  await expect(section.getByRole("button", { name: "Export", exact: true })).toBeVisible();
  return section;
}

const RESET_SETTINGS = "Reset settings";
const CONFIRM = "Reset settings and delete credentials";

test.describe("Reset settings @wf:settings-reset-all", () => {
  test.use({
    plugins: ["approvals"],
    pluginApprovals: [{ pluginId: "approvals", granted: ["library:read", "editor:read"] }],
  });

  test("Escape cancels; confirming needs approval again and returns a setting to default", async ({
    page,
  }) => {
    await openPluginsSection(page);
    await expect(ran(page)).toBeVisible({ timeout: 15_000 });
    await expect(enableSwitch(page)).toBeChecked();

    await tabTo(page, devMode(page), { max: 12 });
    await page.keyboard.press("Space");
    await expect(devMode(page)).toBeChecked();

    const section = await openAdvanced(page);
    const reset = section.getByRole("button", { name: RESET_SETTINGS, exact: true });
    await tabTo(page, reset, { max: 8 });
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("alertdialog", { name: "Reset all settings?" });
    await expect(dialog).toBeVisible();
    await expectFocusWithin(dialog);
    await expectTabContained(page, dialog);
    await capture(page, "settings-reset-all");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(reset).toBeFocused();

    await openPluginsSection(page);
    await expect(ran(page)).toBeVisible({ timeout: 15_000 });
    await expect(enableSwitch(page)).toBeChecked();
    await expect(devMode(page)).toBeChecked();

    const sectionAgain = await openAdvanced(page);
    await tabTo(page, sectionAgain.getByRole("button", { name: RESET_SETTINGS, exact: true }), {
      max: 8,
    });
    await page.keyboard.press("Enter");
    const confirmDialog = page.getByRole("alertdialog", { name: "Reset all settings?" });
    await expect(confirmDialog).toBeVisible();
    await tabTo(page, confirmDialog.getByRole("button", { name: CONFIRM, exact: true }), {
      max: 8,
    });
    await page.keyboard.press("Enter");
    await expect(confirmDialog).toBeHidden();

    await openPluginsSection(page);
    await expect(enableSwitch(page)).not.toBeChecked();
    await expandPluginRow(page);
    await expect(page.getByText("Needs attention", { exact: true })).toBeVisible();
    await openPermissions(page);
    await expect(page.getByRole("button", { name: "Review", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Approvals kept data" })).toHaveCount(0);
    await expect(ran(page)).toHaveCount(0);
    await expect(devMode(page)).not.toBeChecked();
  });
});
