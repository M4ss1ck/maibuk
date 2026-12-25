import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const grid = (page: Page) => page.getByRole("grid", { name: "Canvases" });
const rows = (page: Page) => grid(page).getByRole("row");

async function focusCard(page: Page, name: RegExp) {
  await tabTo(page, grid(page).getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  const row = grid(page).getByRole("row", { name });
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await expect(row).toBeFocused();
}

test.describe("opening a Canvas @wf:canvas-gallery", () => {
  test("Tab enters the gallery, arrows move between cards, and Enter opens the focused one", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(page.getByRole("heading", { name: "Canvas", level: 1 })).toBeVisible();
    await expect(page.getByText("3 canvases", { exact: true })).toBeVisible();

    await tabTo(page, rows(page).first(), { max: 40 });
    await expect(rows(page).first()).toBeFocused();
    await expect(rows(page).first()).toContainText("Map");

    await page.keyboard.press("ArrowRight");
    await expect(rows(page).nth(1)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(rows(page).first()).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");
  });

  test("each card shows its size on the date line", async ({ page }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();
    await capture(page, "canvas-card-size", { around: [rows(page).first()] });

    await expect(rows(page).first()).toContainText(/\d (byte|kB|MB)/);
    const size = rows(page)
      .first()
      .getByText(/^\d+(\.\d)? (byte|kB|MB)$/);
    const rowBox = await rows(page).first().boundingBox();
    const sizeBox = await size.boundingBox();
    if (!rowBox || !sizeBox) throw new Error("card or size has no bounding box");
    const rowRight = rowBox.x + rowBox.width;
    const sizeRight = sizeBox.x + sizeBox.width;
    expect(Math.abs(rowRight - sizeRight)).toBeLessThanOrEqual(24);
  });
});

test.describe("card actions @wf:canvas-gallery", () => {
  test("Rename canvas opens an inline input that saves with Enter", async ({ page }) => {
    await page.goto("/canvas");
    await tabTo(page, rows(page).first(), { max: 40 });

    const rename = rows(page).first().getByRole("button", { name: "Rename canvas" });
    await tabTo(page, rename, { max: 6 });
    await page.keyboard.press("Enter");

    const input = rows(page).first().getByRole("textbox");
    await expect(input).toBeFocused();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Chart");
    await page.keyboard.press("Enter");

    await expect(grid(page).getByRole("row", { name: /Chart/ })).toHaveCount(1);
    await page.reload();
    await expect(grid(page).getByRole("row", { name: /Chart/ })).toHaveCount(1);
  });

  test("Pin canvas moves the card to the front and survives a reload", async ({ page }) => {
    await page.goto("/canvas");
    const broken = rows(page).nth(2);
    await tabTo(page, rows(page).first(), { max: 40 });
    await page.keyboard.press("End");
    await expect(broken).toBeFocused();
    await expect(broken).toContainText("Broken map");

    await tabTo(page, broken.getByRole("button", { name: "Pin canvas" }), { max: 6 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Unpin canvas" })).toHaveCount(1);

    await page.reload();
    await tabTo(page, rows(page).first(), { max: 40 });
    await expect(rows(page).first()).toContainText("Broken map");
  });

  test("Delete canvas asks to confirm, and Cancel keeps the card", async ({ page }) => {
    await page.goto("/canvas");
    const ideas = grid(page).getByRole("row", { name: /Ideas/ });
    await focusCard(page, /Ideas/);

    await tabTo(page, ideas.getByRole("button", { name: "Delete canvas" }), { max: 6 });
    await page.keyboard.press("Enter");
    await expect(ideas).toContainText("Delete this canvas? This cannot be undone.");

    await tabTo(page, ideas, { max: 60 });
    await tabTo(page, ideas.getByRole("button", { name: "Cancel", exact: true }), { max: 6 });
    await page.keyboard.press("Enter");
    await expect(grid(page).getByRole("row", { name: /Ideas/ })).toHaveCount(1);
  });

  test("Delete canvas confirmed removes the card for good", async ({ page }) => {
    await page.goto("/canvas");
    const ideas = grid(page).getByRole("row", { name: /Ideas/ });
    await focusCard(page, /Ideas/);

    await tabTo(page, ideas.getByRole("button", { name: "Delete canvas" }), { max: 6 });
    await page.keyboard.press("Enter");

    await tabTo(page, ideas, { max: 60 });
    await tabTo(page, ideas.getByRole("button", { name: "Delete canvas", exact: true }), {
      max: 6,
    });
    await page.keyboard.press("Enter");
    await expect(grid(page).getByRole("row", { name: /Ideas/ })).toHaveCount(0);
    await page.reload();
    await expect(grid(page).getByRole("row", { name: /Ideas/ })).toHaveCount(0);
  });
});

test.describe("searching the gallery @wf:canvas-gallery", () => {
  test("a search with no match shows the empty message and clearing restores the cards", async ({
    page,
  }) => {
    await page.goto("/canvas");
    const search = page.getByPlaceholder("Search canvases…");
    await tabTo(page, search, { max: 40 });
    await page.keyboard.type("zzz");

    await expect(page.getByText("No canvases match your search")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);

    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await expect(rows(page)).toHaveCount(3);
  });
});

test.describe("empty gallery @wf:canvas-gallery", () => {
  test.use({ library: "empty" });

  test("a fresh device offers New canvas, which opens an Untitled canvas", async ({ page }) => {
    await page.goto("/canvas");
    await expect(page.getByText("No canvases yet")).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "New canvas" }).first(), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    await expect(page.getByRole("heading", { name: "Untitled canvas", level: 1 })).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "Back to canvas gallery" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas$/);
    await expect(grid(page).getByRole("row", { name: /Untitled canvas/ })).toHaveCount(1);
  });
});

test.describe("sorting and filtering the gallery @wf:canvas-gallery-sort-filter @sc:canvas.advancedFilters @sc:common.find", () => {
  const searchInput = (page: Page) => page.getByPlaceholder("Search canvases…");
  const sortButton = (page: Page) => page.getByRole("button", { name: /^Sort canvases:/ });
  const filtersButton = (page: Page) => page.getByRole("button", { name: /^Filters/ });
  const clearButton = (page: Page) => page.getByRole("button", { name: "Clear filters" });
  const fromDate = (page: Page) => page.getByRole("button", { name: "Updated from", exact: true });
  const textBoxSwitch = (page: Page) => page.getByRole("switch", { name: "Search in Text Boxes" });

  test("title sort reorders the cards, and the pinned card stays first after a reload", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await focusCard(page, /Ideas/);
    await tabTo(
      page,
      grid(page).getByRole("row", { name: /Ideas/ }).getByRole("button", { name: "Pin canvas" }),
      { max: 6 }
    );
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Unpin canvas" })).toHaveCount(1);

    await tabTo(page, sortButton(page), { max: 40 });
    await page.keyboard.press("Enter");
    const titleAsc = page.getByRole("option", { name: "Title (A–Z)" });
    await expect(titleAsc).toBeVisible();
    await pressUntilFocused(page, "ArrowUp", titleAsc);
    await page.keyboard.press("Enter");

    await expect(sortButton(page)).toContainText("Title (A–Z)");
    await expect(rows(page).nth(0)).toContainText("Ideas");
    await expect(rows(page).nth(1)).toContainText("Broken map");
    await expect(rows(page).nth(2)).toContainText("Map");

    await page.reload();
    await expect(sortButton(page)).toContainText("Title (A–Z)");
    await expect(rows(page).nth(0)).toContainText("Ideas");
    await expect(rows(page).nth(2)).toContainText("Map");
  });

  test("Mod+F focuses the search, and a second Mod+F opens the panel with Updated from focused", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();

    await page.keyboard.press("ControlOrMeta+f");
    await expect(searchInput(page)).toBeFocused();

    await page.keyboard.press("ControlOrMeta+f");
    await expect(filtersButton(page)).toHaveAttribute("aria-expanded", "true");
    await expect(fromDate(page)).toBeFocused();
  });

  test("a word that only a Text Box holds matches only with Search in Text Boxes on", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();

    await page.keyboard.press("ControlOrMeta+f");
    await page.keyboard.type("second");
    await expect(page.getByText("No canvases match your search")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+Shift+f");
    await expect(fromDate(page)).toBeFocused();
    await tabTo(page, textBoxSwitch(page), { max: 10 });
    await expect(textBoxSwitch(page)).not.toBeChecked();
    await page.keyboard.press("Space");

    await expect(textBoxSwitch(page)).toBeChecked();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("Map");

    await page.reload();
    await expect(textBoxSwitch(page)).toBeChecked();
    await expect(searchInput(page)).toHaveValue("second");
    await expect(rows(page)).toHaveCount(1);
  });

  test("the Filters button names its active count, and Clear filters restores every card", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();

    await page.keyboard.press("ControlOrMeta+f");
    await page.keyboard.type("second");
    await expect(rows(page)).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+Shift+f");
    await tabTo(page, textBoxSwitch(page), { max: 10 });
    await page.keyboard.press("Space");
    await expect(textBoxSwitch(page)).toBeChecked();
    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 active");

    await page.keyboard.press("ControlOrMeta+f");
    await tabTo(page, clearButton(page), { max: 6 });
    await page.keyboard.press("Enter");

    await expect(rows(page)).toHaveCount(3);
    await expect(searchInput(page)).toHaveValue("");
    await expect(filtersButton(page)).toHaveAccessibleName("Filters");
    await expect(textBoxSwitch(page)).toBeVisible();
    await expect(textBoxSwitch(page)).not.toBeChecked();
  });

  test("Escape closes an open calendar and leaves the panel open", async ({ page }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();

    await page.keyboard.press("ControlOrMeta+Shift+f");
    await expect(fromDate(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeHidden();
    await expect(textBoxSwitch(page)).toBeVisible();
  });

  test("the panel with an active filter is captured on desktop and at phone width", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(rows(page).first()).toBeVisible();
    await capture(page, "canvas-gallery");
    await page.keyboard.press("ControlOrMeta+Shift+f");
    await tabTo(page, textBoxSwitch(page), { max: 10 });
    await page.keyboard.press("Space");
    await expect(textBoxSwitch(page)).toBeChecked();
    await capture(page, "canvas-gallery-filter-active");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(textBoxSwitch(page)).toBeVisible();
    for (const control of [textBoxSwitch(page), filtersButton(page), clearButton(page)]) {
      const box = await control.boundingBox();
      if (!box) throw new Error("control has no bounding box");
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await capture(page, "canvas-gallery-filter-phone");
  });
});
