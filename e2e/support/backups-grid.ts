import { expect, type Locator, type Page } from "@playwright/test";
import { isFocusWithin, pressUntilFocused } from "./keyboard";

export const backupsGrid = (page: Page) => page.getByRole("grid", { name: "Backups" });
export const backupRows = (page: Page) =>
  backupsGrid(page)
    .getByRole("row")
    .filter({ has: page.getByRole("gridcell") });
export const selectPageCell = (page: Page) => backupsGrid(page).getByRole("columnheader").first();

async function enterGrid(page: Page, backwards: boolean): Promise<void> {
  const grid = backupsGrid(page);
  for (let i = 0; i < 60; i++) {
    if (await isFocusWithin(grid)) return;
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");
  }
  throw new Error(`${backwards ? "Shift+Tab" : "Tab"} never reached the Backups grid`);
}

export async function focusGridCell(
  page: Page,
  target: Locator,
  { backwards = false }: { backwards?: boolean } = {}
): Promise<void> {
  await enterGrid(page, backwards);
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowUp");
  await pressUntilFocused(page, "ArrowDown", target, { max: 40 });
}

export async function openRowMenu(page: Page, row: Locator): Promise<Locator> {
  await focusGridCell(page, row.getByRole("gridcell").first());
  await pressUntilFocused(page, "ArrowRight", row.getByRole("gridcell").last(), { max: 12 });
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Row actions" });
  await expect(menu).toBeVisible();
  return menu;
}

export async function restoreFromRowMenu(page: Page, row: Locator): Promise<void> {
  const menu = await openRowMenu(page, row);
  await pressUntilFocused(
    page,
    "ArrowDown",
    menu.getByRole("menuitem", { name: "Restore", exact: true }),
    { max: 4 }
  );
  await page.keyboard.press("Enter");
}
