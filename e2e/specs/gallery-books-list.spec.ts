import type { Locator, Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { clippedBy } from "../support/layout";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const DATE_ORDER = {
  first: "The Lighthouse Keeper",
  second: "Árbol de sal",
  third: "Ébano",
  fourth: "Salt Road",
};

const grid = (page: Page) => page.getByRole("grid", { name: "Books" });
const row = (page: Page, title: string) => grid(page).getByRole("row", { name: title });
const focusedCell = (page: Page, title: string) => row(page, title).getByRole("gridcell").first();
const statusCell = (page: Page, title: string) => row(page, title).getByRole("gridcell").nth(1);

async function focusWordsHeader(page: Page) {
  await pressUntilFocused(
    page,
    "ArrowUp",
    grid(page).getByRole("columnheader", { name: "Title", exact: true }),
    { max: 60 }
  );
  await pressUntilFocused(
    page,
    "ArrowRight",
    grid(page).getByRole("columnheader", { name: /^Words/ })
  );
}
const sortTrigger = (page: Page, name: string) =>
  page.getByRole("button", { name: `Sort books: ${name}`, exact: true });
const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openBooksList(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: /^Filter by status/ }));
  await pressUntilFocused(page, "ArrowRight", layoutButton(page, "List"));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
  await expect(grid(page)).toBeVisible();
}

async function statusButton(page: Page, title: string): Promise<Locator> {
  return row(page, title).getByRole("button", {
    name: new RegExp(`change status of ${title}`, "i"),
  });
}

test.describe("the Books List @wf:gallery-books-list @sc:bookList.jumpBooks @sc:bookList.moveSelectionNext @sc:bookList.moveSelectionPrevious @sc:bookList.openSelected @sc:galleryLayout.list", () => {
  test.use({ library: "fullGalleries" });

  test("the Words header sorts largest then smallest, and the Sort button and reload keep it", async ({
    page,
  }) => {
    await openBooksList(page);

    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusWordsHeader(page);
    await page.keyboard.press("Enter");
    await expect(sortTrigger(page, "Words (most first)")).toBeVisible();
    await expect(grid(page).getByRole("row").nth(1)).toContainText("Night Tide");

    await focusWordsHeader(page);
    await page.keyboard.press("Enter");
    await expect(sortTrigger(page, "Words (fewest first)")).toBeVisible();
    await expect(grid(page).getByRole("row").nth(1)).toContainText(DATE_ORDER.first);

    await page.reload();
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
    await expect(sortTrigger(page, "Words (fewest first)")).toBeVisible();
    await expect(grid(page).getByRole("row").nth(1)).toContainText(DATE_ORDER.first);
  });

  test("a digit focuses the third Book, j/k and the arrows move, and Enter opens the Book", async ({
    page,
  }) => {
    await seedSettings(page, { booksSort: "date-asc" });
    await openBooksList(page);

    await page.keyboard.press("3");
    await expect(focusedCell(page, DATE_ORDER.third)).toBeFocused();

    await page.keyboard.press("j");
    await expect(focusedCell(page, DATE_ORDER.fourth)).toBeFocused();
    await page.keyboard.press("k");
    await expect(focusedCell(page, DATE_ORDER.third)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(focusedCell(page, DATE_ORDER.second)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(focusedCell(page, DATE_ORDER.third)).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await expect(page.getByRole("heading", { name: DATE_ORDER.third, level: 1 })).toBeVisible();
  });

  test("a Status cell opens its menu, Escape returns focus to it, and Archived keeps focus in the table", async ({
    page,
  }) => {
    await seedSettings(page, { booksSort: "date-asc" });
    await openBooksList(page);

    await page.keyboard.press("2");
    await expect(focusedCell(page, DATE_ORDER.second)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(statusCell(page, DATE_ORDER.second)).toBeFocused();
    const status = await statusButton(page, DATE_ORDER.second);

    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: `Change status of ${DATE_ORDER.second}` });
    await expect(menu).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(status).toBeFocused();
    await capture(page, "gallery-books-status-focus", { around: [row(page, DATE_ORDER.second)] });
    expect(await clippedBy(status)).toEqual([]);

    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();

    await expect(row(page, DATE_ORDER.second)).toHaveCount(0);
    await expectFocusWithin(grid(page));
  });

  test("the table names its four columns and passes axe", async ({ page }) => {
    await openBooksList(page);
    await capture(page, "gallery-books-list");
    for (const name of ["Title", "Status", "Words", "Last edited"]) {
      await expect(grid(page).getByRole("columnheader", { name, exact: true })).toBeVisible();
    }
    await expectNoAxeViolations(page.mainFrame(), [], "[data-gallery-layout]");
  });
});
