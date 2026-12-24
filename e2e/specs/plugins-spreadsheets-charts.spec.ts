import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { tabTo } from "../support/keyboard";
import {
  cells,
  createSpreadsheet,
  enterCells,
  openList,
  openSpreadsheet,
  sheetFrame,
  spoken,
  SPREADSHEETS_PLUGIN,
  typeColumn,
} from "../support/spreadsheets";
import { expect, test } from "../support/test";

test.use(SPREADSHEETS_PLUGIN);

const chart = (page: Page, name: string) => sheetFrame(page).getByRole("group", { name });

async function position(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = await chart(page, name).boundingBox();
  if (box === null) throw new Error("the Chart has no box");
  return { x: Math.round(box.x), y: Math.round(box.y) };
}

test.describe("Spreadsheet Charts @wf:plugins-spreadsheets-charts @sc:plugin.maibuk-spreadsheets.insertChart @sandbox", () => {
  test("inserts a Chart with a Threshold, moves, edits, deletes and undoes it by keyboard alone", async ({
    page,
  }) => {
    await openList(page);
    await createSpreadsheet(page, "Levels");
    await openSpreadsheet(page, "Levels");
    await enterCells(page);
    await typeColumn(page, ["Level", "one", "two", "three"]);
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowRight");
    await typeColumn(page, ["Power", "10", "20", "40"]);
    await expect(spoken(page)).toHaveText("B5, empty");

    await page.keyboard.press("Escape");
    await expect(cells(page)).not.toBeFocused();
    const insert = page.getByRole("button", { name: "Chart", exact: true });
    await tabTo(page, insert, { max: 60, backwards: true });
    await page.keyboard.press("Enter");
    const form = page.getByRole("dialog", { name: "Insert chart" });
    await expect(form).toBeVisible();
    await tabTo(page, form.getByRole("textbox", { name: "Chart title" }), { max: 20 });
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Power");
    await tabTo(page, form.getByRole("textbox", { name: "Data range" }), { max: 20 });
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("A1:B4");
    await tabTo(page, form.getByRole("button", { name: "Add Threshold" }), { max: 30 });
    await page.keyboard.press("Enter");
    await tabTo(page, form.getByRole("textbox", { name: "Label 1" }), {
      max: 30,
      backwards: true,
    });
    await page.keyboard.type("Boss");
    await tabTo(page, form.getByRole("textbox", { name: "Value or cell 1" }), { max: 10 });
    await page.keyboard.type("30");
    await capture(page, "spreadsheets-chart-form");
    await tabTo(page, form.getByRole("button", { name: "Add Chart" }), { max: 30 });
    await page.keyboard.press("Enter");
    await expect(form).toBeHidden();

    const name = "Power, line Chart";
    await expect(chart(page, name)).toBeVisible();
    await expect(chart(page, name)).toHaveAccessibleDescription(
      /3 points per series\..*Power: 10 to 40, lowest 10, highest 40\..*Threshold Boss: 30\./
    );
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await capture(page, "spreadsheets-chart");

    await enterCells(page);
    await page.keyboard.press("F8");
    await expect(chart(page, name)).toBeFocused();
    const before = await position(page, name);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => position(page, name)).toEqual({ x: before.x + 10, y: before.y + 10 });

    await page.keyboard.press("Enter");
    const edit = page.getByRole("dialog", { name: "Edit chart" });
    await expect(edit).toBeVisible();
    await tabTo(page, edit.getByRole("textbox", { name: "Chart title" }), { max: 20 });
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Strength");
    await tabTo(page, edit.getByRole("button", { name: "Save Chart", exact: true }), { max: 30 });
    await page.keyboard.press("Enter");
    await expect(edit).toBeHidden();
    const renamed = "Strength, line Chart";
    await expect(chart(page, renamed)).toBeVisible();
    await expect
      .poll(() => position(page, renamed))
      .toEqual({ x: before.x + 10, y: before.y + 10 });

    await enterCells(page);
    await page.keyboard.press("F8");
    await expect(chart(page, renamed)).toBeFocused();
    await page.keyboard.press("Delete");
    await expect(chart(page, renamed)).toHaveCount(0);
    await expect(cells(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(chart(page, renamed)).toBeVisible();
    await expect
      .poll(() => position(page, renamed))
      .toEqual({ x: before.x + 10, y: before.y + 10 });

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(chart(page, renamed)).toBeVisible({ timeout: 60_000 });
  });
});
