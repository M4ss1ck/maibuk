import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { columnNames, columnWidths, galleryCollection } from "../support/gallery-layout";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { pageScrollWidths } from "../support/layout";
import { dragColumnResizeHandle, rightClick } from "../support/pointer";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const BOOK_COLUMNS = ["Title", "Status", "Words", "Last edited", "Shortcut"];

const grid = (page: Page, name = "Books") => page.getByRole("grid", { name });
const header = (page: Page, name: string, table = "Books") =>
  grid(page, table).getByRole("columnheader", { name: new RegExp(`^${name}`) });
const menu = (page: Page, name: string) =>
  page.getByRole("menu", { name: `Column options for ${name}` });

async function openList(page: Page, path: string, table: string) {
  await seedSettings(page, { galleryLayouts: { books: "list", notes: "list" } });
  await page.goto(path);
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
  await expect(grid(page, table)).toBeVisible();
}

async function openMenu(page: Page, name: string) {
  await tabTo(page, grid(page).locator('[data-row-index][tabindex="0"]'));
  await pressUntilFocused(page, "ArrowUp", grid(page).locator('[role="columnheader"]:focus'), {
    max: 60,
  });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", header(page, name));
  await page.keyboard.press("Shift+F10");
  await expect(menu(page, name)).toBeVisible();
}

async function choose(page: Page, item: string) {
  await pressUntilFocused(
    page,
    "ArrowDown",
    page.getByRole("menuitem", { name: item, exact: true })
  );
  await page.keyboard.press("Enter");
}

async function expectNoSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await pageScrollWidths(page);
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe("a List's header menu @wf:gallery-header-menu @sc:dataTable.openColumnMenu @sc:dataTable.resetView", () => {
  test.use({ library: "fullGalleries" });

  test("hides, shows, moves, and resets columns, and a digit still lands on the title", async ({
    page,
  }) => {
    await openList(page, "/", "Books");
    await openMenu(page, "Title");
    await expect(page.getByRole("menuitem", { name: "Hide", exact: true })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(header(page, "Title")).toBeFocused();

    await openMenu(page, "Status");
    await capture(page, "gallery-header-menu");
    await choose(page, "Hide");
    await expect(header(page, "Status")).toHaveCount(0);
    await expect(header(page, "Words")).toBeFocused();

    await page.reload();
    await expect(header(page, "Words")).toBeVisible();
    await expect(header(page, "Status")).toHaveCount(0);

    await openMenu(page, "Words");
    await choose(page, "Show column");
    await expect(page.getByRole("menuitem", { name: "Status", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(header(page, "Status")).toBeVisible();

    await openMenu(page, "Status");
    await choose(page, "Move right");
    await expect
      .poll(() => columnNames(grid(page)))
      .toEqual(["Title", "Words", "Status", "Last edited", "Shortcut"]);
    await expect(header(page, "Status")).toBeFocused();
    await openMenu(page, "Status");
    await choose(page, "Move left");
    await openMenu(page, "Status");
    await choose(page, "Move left");
    await expect.poll(async () => (await columnNames(grid(page)))[0]).toBe("Status");
    await page.keyboard.press("2");
    await expect(grid(page).getByRole("row").nth(2).getByRole("gridcell").nth(1)).toBeFocused();

    await openMenu(page, "Status");
    await choose(page, "Reset view");
    await expect.poll(() => columnNames(grid(page))).toEqual(BOOK_COLUMNS);
  });

  test("the arrows resize a column against the next one, and the widths survive a reload", async ({
    page,
  }) => {
    await openList(page, "/", "Books");
    const before = await columnWidths(grid(page));
    await openMenu(page, "Words");
    await choose(page, "Resize column");
    await expect(header(page, "Words")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    const wider = [...before];
    wider[2] = (before[2] ?? 0) + 32;
    wider[3] = (before[3] ?? 0) - 32;
    await expect.poll(() => columnWidths(grid(page))).toEqual(wider);
    await expectNoSidewaysScroll(page);

    await page.reload();
    await expect(header(page, "Words")).toBeVisible();
    await expect.poll(() => columnWidths(grid(page))).toEqual(wider);

    await openMenu(page, "Status");
    await choose(page, "Resize column");
    await expect(header(page, "Status")).toBeFocused();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(async () => (await columnWidths(grid(page)))[1]).toBe(64);
    await capture(page, "gallery-column-resize-keys");
    await expectNoSidewaysScroll(page);
  });

  test("dragging an edge resizes, a right-click opens the menu without sorting, and the narrow List ignores both @pointer", async ({
    page,
  }) => {
    await openList(page, "/", "Books");
    const names = await grid(page).getByRole("row").allInnerTexts();
    const before = await columnWidths(grid(page));
    await dragColumnResizeHandle(page, header(page, "Title"), -120, () =>
      capture(page, "gallery-column-drag")
    );
    const dragged = [...before];
    dragged[0] = (before[0] ?? 0) - 120;
    dragged[1] = (before[1] ?? 0) + 120;
    await expect.poll(() => columnWidths(grid(page))).toEqual(dragged);
    await expectNoSidewaysScroll(page);
    expect(await grid(page).getByRole("row").allInnerTexts()).toEqual(names);

    await rightClick(page, header(page, "Words"));
    await expect(menu(page, "Words")).toBeVisible();
    expect(await grid(page).getByRole("row").allInnerTexts()).toEqual(names);
    await page.keyboard.press("Escape");
    await expect(menu(page, "Words")).toBeHidden();

    await page.setViewportSize({ width: 600, height: 800 });
    await expect(grid(page).getByRole("row").nth(1).getByRole("gridcell")).toHaveCount(2);
    await expectNoSidewaysScroll(page);
  });

  test("the Notes header menu sorts by Book in both directions", async ({ page }) => {
    await openList(page, "/notes", "Notes");
    const book = header(page, "Book", "Notes");
    await tabTo(page, grid(page, "Notes").getByRole("gridcell").first());
    await pressUntilFocused(page, "ArrowUp", header(page, "Title", "Notes"), { max: 60 });
    await pressUntilFocused(page, "ArrowRight", book);
    await page.keyboard.press("Alt+ArrowDown");
    await expect(menu(page, "Book")).toBeVisible();
    await choose(page, "Sort descending");
    await expect(book).toHaveAttribute("aria-sort", "descending");
    await expect(book).toBeFocused();
  });
});
