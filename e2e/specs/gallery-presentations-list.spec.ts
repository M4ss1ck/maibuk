import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { clippedBy } from "../support/layout";
import { expect, test } from "../support/test";

const grid = (page: Page) => page.getByRole("grid", { name: "Presentations", exact: true });
const bodyRows = (page: Page) => grid(page).getByRole("rowgroup").getByRole("row");
const presentationRow = (page: Page, title: string) => grid(page).getByRole("row", { name: title });
const titleCell = (page: Page, title: string) =>
  presentationRow(page, title).getByRole("gridcell").first();
const moreCell = (page: Page, title: string) =>
  presentationRow(page, title).getByRole("gridcell", {
    name: `More actions for ${title}`,
    exact: true,
  });
const bookCell = (page: Page, title: string) =>
  presentationRow(page, title).getByRole("gridcell").nth(2);
const itemMenu = (page: Page, title: string) =>
  page.getByRole("menu", { name: `More actions for ${title}` });
const sortTrigger = (page: Page) => page.getByRole("button", { name: /^Sort presentations: / });
const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const header = (page: Page, name: string) => grid(page).getByRole("columnheader", { name });

async function openPresentationsList(page: Page) {
  await page.goto("/presentations");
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

async function chooseMenuItem(page: Page, title: string, name: string) {
  await pressUntilFocused(page, "ArrowRight", moreCell(page, title), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(itemMenu(page, title)).toBeVisible();
  await pressUntilFocused(page, "ArrowDown", page.getByRole("menuitem", { name, exact: true }));
  await page.keyboard.press("Enter");
}

test.describe("the Presentations List @wf:gallery-presentations-list @sc:presentationItem.rename @sc:presentationItem.duplicate", () => {
  test.use({ library: "fullGalleries" });

  test("the Book menu changes a Presentation's Book by keyboard", async ({ page }) => {
    await openPresentationsList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusTitle(page, "Fundraiser");
    await pressUntilFocused(page, "ArrowRight", bookCell(page, "Fundraiser"), { max: 10 });

    await page.keyboard.press("Enter");
    const salt = page.getByRole("option", { name: "Salt Road", exact: true });
    await expect(salt).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", salt);
    await page.keyboard.press("Enter");
    await expect(salt).toBeHidden();
    await expect(bookCell(page, "Fundraiser")).toContainText("Salt Road");
    const book = bookCell(page, "Fundraiser").getByRole("button");
    await expect(book).toBeFocused();
    await capture(page, "gallery-presentations-book-focus", {
      around: [presentationRow(page, "Fundraiser")],
    });
    expect(await clippedBy(book)).toEqual([]);
  });

  test("the Slides header sorts most then fewest, and the Sort button agrees", async ({ page }) => {
    await openPresentationsList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusHeader(page, "Slides");

    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName("Sort presentations: Slides (most first)");
    await expect(bodyRows(page).nth(0)).toContainText("Harbor Deck");
    await expect(bodyRows(page).nth(1)).toContainText("Fundraiser");

    await focusHeader(page, "Slides");
    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName(
      "Sort presentations: Slides (fewest first)"
    );
    await expect(bodyRows(page).nth(0)).toContainText("Harbor Deck");
    await expect(bodyRows(page).nth(1)).toContainText("Keeper Pitch");
  });

  test("the Book header sorts A to Z with no-Book Presentations last", async ({ page }) => {
    await openPresentationsList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusHeader(page, "Book");

    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName("Sort presentations: Book (A–Z)");
    await expect(bodyRows(page).nth(0)).toContainText("Harbor Deck");
    await expect(bodyRows(page).nth(1)).toContainText("Tide Review");
    await expect(bodyRows(page).nth(2)).toContainText("Reading Tour");
    await expect(bodyRows(page).nth(3)).toContainText("Workshop");
    await expect(bodyRows(page).nth(4)).toContainText(/Keeper Pitch|Fundraiser/);
    await expect(bodyRows(page).nth(5)).toContainText(/Keeper Pitch|Fundraiser/);
  });

  test("rename from the ⋯ menu changes the name, and Duplicate adds a row", async ({ page }) => {
    await openPresentationsList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusTitle(page, "Keeper Pitch");

    await chooseMenuItem(page, "Keeper Pitch", "Rename");
    const dialog = page.getByRole("dialog", { name: "Rename", exact: true });
    await expect(dialog).toBeVisible();
    const name = dialog.getByRole("textbox", { name: "Name", exact: true });
    await expect(name).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Keeper Pitch Final");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(presentationRow(page, "Keeper Pitch Final")).toHaveCount(1);
    await expectFocusWithin(presentationRow(page, "Keeper Pitch Final"));

    await expect(bodyRows(page)).toHaveCount(6);
    await focusTitle(page, "Workshop");
    await chooseMenuItem(page, "Workshop", "Duplicate");
    await expect(bodyRows(page)).toHaveCount(7);
    await expect(grid(page).getByRole("row", { name: "Workshop" })).toHaveCount(2);
  });

  test("the List passes axe and is captured", async ({ page }) => {
    await openPresentationsList(page);
    await capture(page, "gallery-presentations-list");
    await expectNoAxeViolations(page.mainFrame(), [], "[data-gallery-layout]");
  });
});
