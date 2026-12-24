import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { leaveFrame, tabTo } from "../support/keyboard";
import { clickBox, dragBoxBy, rightClickBox, type ScreenBox } from "../support/pointer";
import {
  cells,
  createSpreadsheet,
  enterCells,
  openList,
  openSpreadsheet,
  sheetFrame,
  sheetIframe,
  spoken,
  SPREADSHEETS_PLUGIN,
  titleField,
} from "../support/spreadsheets";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

test.use(SPREADSHEETS_PLUGIN);

const SCROLLED_BY_ARROW_KEYS = [
  { id: "scrollable-region-focusable", target: ".ic-worksheet-wrapper" },
];

const saved = (page: Page) => page.getByText("Saved", { exact: true });

async function start(page: Page): Promise<void> {
  await openList(page);
  await createSpreadsheet(page, "Levels");
  await openSpreadsheet(page, "Levels");
}

async function cellBox(page: Page, column: number, row: number): Promise<ScreenBox> {
  const sheet = await sheetFrame(page).locator(".ic-worksheet-sheet-container").boundingBox();
  if (sheet === null) throw new Error("the grid has no box");
  const x = sheet.x + 31 + 90 * (column - 1);
  return { x, y: sheet.y + 28 + 25 * (row - 1), width: 90, height: 25 };
}

test.describe("Spreadsheet grid @wf:plugins-spreadsheets-editor @sc:plugin.maibuk-spreadsheets.undo @sc:plugin.maibuk-spreadsheets.redo @sandbox", () => {
  test("types values and a formula, undoes and redoes once per press, leaves the cells and keeps the values after a reload", async ({
    page,
  }) => {
    await start(page);
    await enterCells(page);
    await page.keyboard.type("12");
    await page.keyboard.press("Enter");
    await page.keyboard.type("30");
    await page.keyboard.press("Enter");
    await page.keyboard.type("=A1+A2");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await expect(spoken(page)).toHaveText("A3, 42, =A1+A2");

    await page.keyboard.press("ControlOrMeta+z");
    await expect(spoken(page)).toHaveText("A3, empty");
    await page.keyboard.press("ArrowUp");
    await expect(spoken(page)).toHaveText("A2, 30");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(spoken(page)).toHaveText(/^A2, empty$/);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(spoken(page)).toHaveText("A2, 30");
    await page.keyboard.press("ControlOrMeta+y");
    await page.keyboard.press("ArrowDown");
    await expect(spoken(page)).toHaveText("A3, 42, =A1+A2");

    await page.keyboard.press("Escape");
    await expect(cells(page)).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cells(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await leaveFrame(page, sheetIframe(page));
    await expect(sheetIframe(page)).not.toBeFocused();
    await expect(saved(page)).toBeVisible();
    await capture(page, "spreadsheets-editor");

    await page.reload();
    await expect(spoken(page)).toHaveText(/^A\d/, { timeout: 60_000 });
    await expect(titleField(page)).toHaveValue("Levels");
    await enterCells(page);
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(spoken(page)).toHaveText("A1, 12");
    await page.keyboard.press("ArrowDown");
    await expect(spoken(page)).toHaveText("A2, 30");
    await page.keyboard.press("ArrowDown");
    await expect(spoken(page)).toHaveText("A3, 42, =A1+A2");
  });

  test("the editor bar and the grid have no axe violations", async ({ page }) => {
    await start(page);
    await expectNoAxeViolations(page.mainFrame());
    const frame = await (await sheetIframe(page).elementHandle())?.contentFrame();
    if (!frame) throw new Error("the grid has no Frame");
    await expectNoAxeViolations(frame, SCROLLED_BY_ARROW_KEYS);
  });

  test("adds a Sheet and opens another from its tab by keyboard", async ({ page }) => {
    await start(page);
    await enterCells(page);
    const frame = sheetFrame(page);
    const [first, second] = ["Sheet1", "Sheet2"].map((name) =>
      frame.getByRole("button", { name, exact: true })
    );
    await page.keyboard.press("F9");
    await expect(first).toBeFocused();
    await tabTo(page, frame.getByRole("button", { name: "Add sheet" }), {
      max: 4,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(second).toHaveAttribute("aria-current", "true");
    await expect(cells(page)).toBeFocused();
    await page.keyboard.press("F9");
    await expect(second).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cells(page)).toBeFocused();
    await page.keyboard.press("F9");
    await tabTo(page, first, { max: 4, backwards: true });
    await page.keyboard.press("Enter");
    await expect(first).toHaveAttribute("aria-current", "true");
    await expect(second).not.toHaveAttribute("aria-current");
    await expect(cells(page)).toBeFocused();
  });
});

test.describe("Spreadsheet grid with the mouse @pointer @wf:plugins-spreadsheets-editor @sandbox", () => {
  test("a click after editing the title types into the cell, the fill handle continues a series, and Ctrl+Home goes to A1", async ({
    page,
  }) => {
    await start(page);
    const title = await titleField(page).boundingBox();
    if (title === null) throw new Error("the title field has no box");
    await clickBox(page, title);
    await page.keyboard.press("End");
    await page.keyboard.type(" one");
    await clickBox(page, await cellBox(page, 2, 2));
    await expect(spoken(page)).toHaveText("B2, empty");
    await page.keyboard.type("Level 1");
    await page.keyboard.press("Enter");
    await expect(titleField(page)).toHaveValue("Levels one");
    await clickBox(page, await cellBox(page, 2, 2));
    await expect(spoken(page)).toHaveText("B2, Level 1");

    const from = await cellBox(page, 2, 2);
    const handle = { x: from.x + from.width - 1, y: from.y + from.height - 1, width: 2, height: 2 };
    await dragBoxBy(page, handle, -45, 3 * from.height);
    await capture(page, "spreadsheets-fill");
    for (let level = 1; level <= 4; level += 1) {
      await clickBox(page, await cellBox(page, 2, level + 1));
      await expect(spoken(page)).toHaveText(`B${level + 1}, Level ${level}`);
    }

    await page.keyboard.press("ControlOrMeta+Home");
    await expect(spoken(page)).toHaveText("A1, empty");
  });

  test("the toolbar and the grid menu are in Spanish", async ({ page }) => {
    await seedSettings(page, { language: "es" });
    await page.goto("/plugin/maibuk-spreadsheets/spreadsheets");
    const create = page.getByRole("button", { name: "Nueva hoja de cálculo" });
    await expect(create).toBeVisible({ timeout: 60_000 });
    await tabTo(page, create, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Título" })).toBeFocused();
    await page.keyboard.type("Niveles");
    await tabTo(page, page.getByRole("button", { name: "Crear" }), { max: 10 });
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("button", { name: /^Niveles Editad/ }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(cells(page)).toBeVisible({ timeout: 60_000 });
    await expect(spoken(page)).toHaveText("A1, vacía");
    await expect(cells(page)).toHaveAccessibleName("Cuadrícula de la hoja de cálculo");
    for (const name of ["Volver a Hojas de cálculo", "Gráfico", "Importar CSV", "Insertar"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await rightClickBox(page, await cellBox(page, 2, 2));
    const menu = sheetFrame(page).getByRole("menu");
    await expect(menu).toContainText(/Insertar/);
    await expect(menu).not.toContainText(/Insert (row|column)|context_menu|\w+\.\w+_\w+/);
    await capture(page, "spreadsheets-es-menu");
  });
});
