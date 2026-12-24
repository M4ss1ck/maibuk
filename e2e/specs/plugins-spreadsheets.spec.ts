import { capture } from "../support/capture";
import { expectTabContained, pressUntilFocused, tabTo } from "../support/keyboard";
import {
  createSpreadsheet,
  openSpreadsheet,
  SPREADSHEETS_PLUGIN,
  titleField,
} from "../support/spreadsheets";
import { expect, test } from "../support/test";

test.use(SPREADSHEETS_PLUGIN);

test.describe("Spreadsheets list @wf:plugins-spreadsheets-list @sc:plugin.maibuk-spreadsheets.openSpreadsheets @sc:plugin.maibuk-spreadsheets.openSpreadsheet @sandbox", () => {
  test("creates, renames, duplicates, and deletes a Spreadsheet by keyboard alone", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("listbox", { name: "Primary navigation" });
    const option = (name: string) => nav.getByRole("option", { name: new RegExp(`^${name}`) });
    await expect(option("Spreadsheets")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, option("Books"), { max: 60 });
    await pressUntilFocused(page, "ArrowDown", option("Spreadsheets"), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-spreadsheets\/spreadsheets$/);
    await expect(page.getByText("No Spreadsheets yet")).toBeVisible();

    const trigger = page.getByRole("button", { name: "New Spreadsheet" });
    await tabTo(page, trigger, { max: 60 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "New Spreadsheet" });
    await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
    await expectTabContained(page, dialog);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await createSpreadsheet(page, "Levels");
    const row = (name: string) => page.getByRole("button", { name: new RegExp(`^${name} Edited`) });
    await expect(row("Levels")).toBeVisible();
    await capture(page, "spreadsheets-list");

    const act = async (title: string, action: string) => {
      await tabTo(page, page.getByRole("button", { name: `Actions for ${title}` }), { max: 60 });
      await page.keyboard.press("Enter");
      const item = page.getByRole("button", { name: action, exact: true });
      await expect(item).toBeVisible();
      await tabTo(page, item, { max: 10 });
      await page.keyboard.press("Enter");
    };

    await act("Levels", "Rename");
    await expect(page.getByRole("dialog", { name: "Rename Spreadsheet" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Actions for Levels" })).toBeFocused();

    await act("Levels", "Rename");
    const rename = page.getByRole("dialog", { name: "Rename Spreadsheet" });
    await expect(rename.getByRole("textbox", { name: "Title" })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Stats");
    await tabTo(page, rename.getByRole("button", { name: "Rename" }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(rename).toBeHidden();
    await expect(row("Stats")).toBeVisible();
    await expect(row("Levels")).toHaveCount(0);

    await act("Stats", "Duplicate");
    await expect(row("Stats \\(copy\\)")).toBeVisible();

    await act("Stats (copy)", "Delete");
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(confirm).toContainText("Delete Stats (copy)?");
    await tabTo(page, confirm.getByRole("button", { name: "Delete", exact: true }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(row("Stats \\(copy\\)")).toHaveCount(0);

    await page.reload();
    await expect(row("Stats")).toBeVisible({ timeout: 60_000 });
    await openSpreadsheet(page, "Stats");
    await expect(titleField(page)).toHaveValue("Stats");
  });
});
