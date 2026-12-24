import { readFile } from "node:fs/promises";
import type { Download, Locator, Page } from "@playwright/test";
import { installFilePicker } from "../support/file-picker";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { paletteDialog, selectPaletteCommand } from "../support/palette";
import { forceDownloadSaves } from "../support/save-picker";
import { SEED_BOOK } from "../support/seed/names";
import {
  cells,
  createSpreadsheet,
  enterCells,
  openList,
  openSpreadsheet,
  spoken,
  SPREADSHEETS_PLUGIN,
  titleField,
  typeColumn,
} from "../support/spreadsheets";
import { expect, test } from "../support/test";

test.use(SPREADSHEETS_PLUGIN);
test.use({ library: "bookShelf" });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target, { max: 90 });
  await page.keyboard.press("Enter");
}

async function runCommand(page: Page, label: string): Promise<void> {
  await page.keyboard.press("Control+Alt+p");
  const dialog = paletteDialog(page);
  await expect(dialog).toBeVisible();
  await selectPaletteCommand(page, dialog, label);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

async function downloadBy(page: Page, action: () => Promise<void>): Promise<[string, Buffer]> {
  const [download] = await Promise.all([page.waitForEvent("download"), action()]);
  const path = await (download as Download).path();
  if (path === null) throw new Error("the browser kept no file for the download");
  return [download.suggestedFilename(), await readFile(path)];
}

async function pick(page: Page, trigger: Locator, option: RegExp): Promise<void> {
  await tabTo(page, trigger, { max: 30 });
  await page.keyboard.press("Enter");
  const listbox = page.getByRole("listbox").last();
  await expect(listbox).toBeVisible();
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", listbox.getByRole("option", { name: option }), {
    max: 30,
  });
  await page.keyboard.press("Enter");
  await expect(listbox).toBeHidden();
}

async function start(page: Page): Promise<void> {
  await openList(page);
  await createSpreadsheet(page, "Levels");
  await openSpreadsheet(page, "Levels");
  await enterCells(page);
}

async function leaveCells(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(cells(page)).not.toBeFocused();
}

test.describe("Spreadsheet transfer @wf:plugins-spreadsheets-transfer @sc:plugin.maibuk-spreadsheets.importCsv @sc:plugin.maibuk-spreadsheets.exportCsv @sc:plugin.maibuk-spreadsheets.saveChartPng @sc:plugin.maibuk-spreadsheets.insertIntoChapter @sandbox", () => {
  test("imports a CSV, undoes it, and exports the Sheet as CSV bytes", async ({ page }) => {
    await forceDownloadSaves(page);
    await installFilePicker(page, [
      { name: "lighthouse-sketch.csv", path: "e2e/fixtures/lighthouse-sketch.csv" },
    ]);
    await start(page);
    await typeColumn(page, ['tall, "old"', "7"]);
    await page.keyboard.press("ControlOrMeta+Home");

    await leaveCells(page);
    await tabTo(page, button(page, "Import CSV"), { max: 90, backwards: true });
    await page.keyboard.press("Enter");
    await expect(
      page.getByText("Imported lighthouse-sketch.csv into a new Sheet.").first()
    ).toBeVisible();
    await expect(spoken(page)).toHaveText("A1, tower");

    await enterCells(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(spoken(page)).toHaveText(/^A\d, (tall, "old"|7|empty)$/);
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(spoken(page)).toHaveText('A1, tall, "old"');

    await leaveCells(page);
    await tabTo(page, button(page, "Export CSV"), { max: 90, backwards: true });
    const [name, bytes] = await downloadBy(page, () => page.keyboard.press("Enter"));
    expect(name).toBe("Levels - Sheet1.csv");
    expect(bytes.toString("utf8")).toBe('\uFEFF"tall, ""old"""\r\n7\r\n');
  });

  test("saves a Chart as PNG and inserts a range and the Chart into a Chapter, and Back finds the Spreadsheet still open", async ({
    page,
  }) => {
    test.slow();
    await forceDownloadSaves(page);
    await start(page);
    await typeColumn(page, ["Power", "10", "20"]);
    await leaveCells(page);
    await tabTo(page, button(page, "Chart"), { max: 90, backwards: true });
    await page.keyboard.press("Enter");
    const form = page.getByRole("dialog", { name: "Insert chart" });
    await tabTo(page, form.getByRole("textbox", { name: "Data range" }), { max: 20 });
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("A1:A3");
    await press(page, form.getByRole("button", { name: "Add Chart" }));
    await expect(form).toBeHidden();

    const [name, png] = await downloadBy(page, () => runCommand(page, "Save Chart as PNG"));
    expect(name).toMatch(/\.png$/);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.readUInt32BE(16)).toBeGreaterThan(100);

    const insertInto = async (what: RegExp) => {
      const dialog = page.getByRole("dialog", { name: "Insert into Chapter" });
      await expect(dialog.getByRole("button", { name: /Chapter or Note$/ })).toBeVisible();
      await pick(page, dialog.getByRole("button", { name: /What to insert$/ }), what);
      await pick(
        page,
        dialog.getByRole("button", { name: /Chapter or Note$/ }),
        new RegExp(`${SEED_BOOK.title}.*Arrival|Arrival.*${SEED_BOOK.title}`)
      );
      await press(page, dialog.getByRole("button", { name: "Insert", exact: true }));
    };
    const editor = page.locator(".ProseMirror").first();
    const back = async () => {
      await page.goBack();
      await expect(titleField(page)).toHaveValue("Levels", { timeout: 30_000 });
      await expect(spoken(page)).toHaveText(/^A\d/);
    };

    await enterCells(page);
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowDown");
    await expect(spoken(page)).toHaveText(/^A1:A3/);
    await leaveCells(page);
    await tabTo(page, button(page, "Insert"), { max: 90, backwards: true });
    await page.keyboard.press("Enter");
    await insertInto(/^Selected cells \(A1:A3\)$/);
    await expect(editor.locator("table")).toContainText("Power", { timeout: 30_000 });
    await expect(editor.locator("table tr")).toHaveCount(3);
    await back();

    await runCommand(page, "Insert into Chapter");
    await insertInto(/^Chart: /);
    await expect(editor.locator("img")).toBeVisible({ timeout: 30_000 });
    await expect(editor.locator("table tr")).toHaveCount(3);
    await back();
  });
});
