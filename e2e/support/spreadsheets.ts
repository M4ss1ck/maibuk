import type { Page } from "@playwright/test";
import { tabTo } from "./keyboard";
import type { BuiltInPluginSeed, PluginApprovalSeed, PluginSeed } from "./storage";
import { expect } from "./test";

const ID = "maibuk-spreadsheets";

const seeded: PluginSeed[] = [ID];

const approvals: PluginApprovalSeed[] = [
  { pluginId: ID, granted: ["library:read", "editor:write", "files:pick", "files:save"] },
];

const builtIn: BuiltInPluginSeed[] = [{ id: ID }];

export const SPREADSHEETS_PLUGIN = {
  plugins: seeded,
  pluginApprovals: approvals,
  builtInPlugins: builtIn,
};

export const sheetFrame = (page: Page) =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
export const sheetIframe = (page: Page) => page.locator('[data-plugin-frame="embedded"] iframe');
export const cells = (page: Page) => sheetFrame(page).getByRole("application");
export const spoken = (page: Page) => sheetFrame(page).locator("[aria-live]");
export const titleField = (page: Page) => page.getByRole("textbox", { name: "Title" });

export async function openList(page: Page): Promise<void> {
  await page.goto("/plugin/maibuk-spreadsheets/spreadsheets");
  await expect(page.getByRole("heading", { name: "Spreadsheets", level: 1 })).toBeVisible({
    timeout: 60_000,
  });
}

export async function createSpreadsheet(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole("button", { name: "New Spreadsheet" });
  await tabTo(page, trigger, { max: 60 });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New Spreadsheet" });
  await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
  await page.keyboard.type(name);
  await tabTo(page, dialog.getByRole("button", { name: "Create" }), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

export async function openSpreadsheet(page: Page, name: string): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: new RegExp(`^${name} Edited`) }), {
    max: 60,
  });
  await page.keyboard.press("Enter");
  await expect(cells(page)).toBeVisible({ timeout: 60_000 });
  await expect(spoken(page)).toHaveText("A1, empty");
}

export async function enterCells(page: Page): Promise<void> {
  await tabTo(page, sheetIframe(page), { max: 40 });
  await expect(cells(page)).toBeFocused();
}

export async function typeColumn(page: Page, values: string[]): Promise<void> {
  for (const value of values) {
    await page.keyboard.type(value);
    await page.keyboard.press("Enter");
  }
}
