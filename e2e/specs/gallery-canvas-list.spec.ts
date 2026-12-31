import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { openPalette, selectPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const grid = (page: Page) => page.getByRole("grid", { name: "Canvases", exact: true });
const bodyRows = (page: Page) => grid(page).getByRole("rowgroup").getByRole("row");
const canvasRow = (page: Page, title: string) => grid(page).getByRole("row", { name: title });
const titleCell = (page: Page, title: string) =>
  canvasRow(page, title).getByRole("gridcell").first();
const moreCell = (page: Page, title: string) =>
  canvasRow(page, title).getByRole("gridcell", { name: `More actions for ${title}`, exact: true });
const itemMenu = (page: Page, title: string) =>
  page.getByRole("menu", { name: `More actions for ${title}` });
const sortTrigger = (page: Page) => page.getByRole("button", { name: /^Sort canvases: / });
const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const header = (page: Page, name: string) => grid(page).getByRole("columnheader", { name });

async function openCanvasList(page: Page) {
  await page.goto("/canvas");
  await tabTo(page, layoutButton(page, "List"));
  await page.keyboard.press("Enter");
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
  await expect(grid(page)).toBeVisible();
}

async function focusHeader(page: Page, name: string) {
  await pressUntilFocused(page, "ArrowUp", header(page, "Title"), { max: 60 });
  await pressUntilFocused(page, "ArrowRight", header(page, name));
}

async function focusTitle(page: Page, title: string) {
  await pressUntilFocused(page, "ArrowDown", titleCell(page, title), { max: 30 });
}

async function openItemMenu(page: Page, title: string) {
  await pressUntilFocused(page, "ArrowRight", moreCell(page, title), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(itemMenu(page, title)).toBeVisible();
}

async function chooseMenuItem(page: Page, title: string, name: string) {
  await openItemMenu(page, title);
  await pressUntilFocused(page, "ArrowDown", page.getByRole("menuitem", { name, exact: true }));
  await page.keyboard.press("Enter");
}

test.describe("the Canvas List @wf:gallery-canvas-list @sc:canvasItem.rename @sc:canvasItem.togglePinned @sc:canvasItem.delete", () => {
  test.use({ library: "fullGalleries" });

  test("the Nodes header sorts most then fewest, pinned Map stays first, and the Sort button agrees", async ({
    page,
  }) => {
    await openCanvasList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusHeader(page, "Nodes");

    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName("Sort canvases: Nodes (most first)");
    await expect(bodyRows(page).nth(0)).toContainText("Map");
    await expect(bodyRows(page).nth(1)).toContainText("Structure");

    await focusHeader(page, "Nodes");
    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName("Sort canvases: Nodes (fewest first)");
    await expect(bodyRows(page).nth(0)).toContainText("Map");
    await expect(bodyRows(page).nth(1)).toContainText("Scratch");
  });

  test("rename in the title cell: Enter saves and keeps focus on the row, Escape cancels", async ({
    page,
  }) => {
    await openCanvasList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusTitle(page, "Ideas");

    await chooseMenuItem(page, "Ideas", "Rename canvas");
    const field = page.getByRole("textbox", { name: "Rename canvas", exact: true });
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Ideas Board");
    await page.keyboard.press("Enter");
    await expect(field).toBeHidden();
    await expect(canvasRow(page, "Ideas Board")).toHaveCount(1);
    await expectFocusWithin(canvasRow(page, "Ideas Board"));

    await chooseMenuItem(page, "Ideas Board", "Rename canvas");
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Nope");
    await page.keyboard.press("Escape");
    await expect(field).toBeHidden();
    await expect(canvasRow(page, "Ideas Board")).toHaveCount(1);
    await expect(canvasRow(page, "Nope")).toHaveCount(0);
    await expectFocusWithin(canvasRow(page, "Ideas Board"));
  });

  test("Pin moves a Canvas into the pinned group at the top", async ({ page }) => {
    await openCanvasList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusTitle(page, "Scratch");

    await chooseMenuItem(page, "Scratch", "Pin canvas");
    await expect(bodyRows(page).nth(0)).toContainText(/Map|Scratch/);
    await expect(bodyRows(page).nth(1)).toContainText(/Map|Scratch/);
    await expect(bodyRows(page).nth(2)).toContainText("Structure");
  });

  test("delete asks first, Cancel returns focus to the row, and confirming lands on the neighbour", async ({
    page,
  }) => {
    await openCanvasList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    const before = (await bodyRows(page).allTextContents()).map((text) => text.trim());
    const deleted = before.findIndex((text) => text.startsWith("Research"));
    const survivorIndex = deleted + 1 < before.length ? deleted : deleted - 1;

    await focusTitle(page, "Research");
    await chooseMenuItem(page, "Research", "Delete canvas");
    const dialog = page.getByRole("alertdialog", { name: "Delete canvas", exact: true });
    await expect(dialog).toBeVisible();
    await pressUntilFocused(
      page,
      "Tab",
      dialog.getByRole("button", { name: "Cancel", exact: true })
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(canvasRow(page, "Research")).toHaveCount(1);
    await expectFocusWithin(canvasRow(page, "Research"));

    await chooseMenuItem(page, "Research", "Delete canvas");
    await expect(dialog).toBeVisible();
    await pressUntilFocused(
      page,
      "Tab",
      dialog.getByRole("button", { name: "Delete canvas", exact: true })
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(canvasRow(page, "Research")).toHaveCount(0);
    await expectFocusWithin(bodyRows(page).nth(survivorIndex));
  });

  test("a Command from the palette acts on the focused Canvas", async ({ page }) => {
    await openCanvasList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusTitle(page, "Ideas");

    const palette = await openPalette(page);
    await selectPaletteCommand(page, palette, "Pin or unpin canvas");
    await page.keyboard.press("Enter");
    await expect(palette).toBeHidden();

    await expect(bodyRows(page).nth(0)).toContainText(/Map|Ideas/);
    await expect(bodyRows(page).nth(1)).toContainText(/Map|Ideas/);
    await openItemMenu(page, "Ideas");
    await expect(
      itemMenu(page, "Ideas").getByRole("menuitem", { name: "Unpin canvas", exact: true })
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("the List passes axe and is captured", async ({ page }) => {
    await openCanvasList(page);
    await capture(page, "gallery-canvas-list");
    await expectNoAxeViolations(page.mainFrame(), [], "[data-gallery-layout]");
  });
});
