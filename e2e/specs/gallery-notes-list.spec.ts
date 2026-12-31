import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

const grid = (page: Page) => page.getByRole("grid", { name: "Notes", exact: true });
const bodyRows = (page: Page) => grid(page).getByRole("rowgroup").getByRole("row");
const noteRow = (page: Page, title: string) => grid(page).getByRole("row", { name: title });
const titleCell = (page: Page, title: string) => noteRow(page, title).getByRole("gridcell").first();
const moreCell = (page: Page, title: string) =>
  noteRow(page, title).getByRole("gridcell", { name: `More actions for ${title}`, exact: true });
const sortTrigger = (page: Page) => page.getByRole("button", { name: /^Sort notes: / });
const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const bookHeader = (page: Page) => grid(page).getByRole("columnheader", { name: /^Book/ });

async function openNotesList(page: Page) {
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "Notes", level: 1 })).toBeVisible();
  await tabTo(page, layoutButton(page, "List"));
  await page.keyboard.press("Enter");
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
  await expect(grid(page)).toBeVisible();
}

async function bookColumn(page: Page): Promise<string[]> {
  const rows = await bodyRows(page).all();
  return Promise.all(rows.map((row) => row.getByRole("gridcell").nth(1).innerText()));
}

async function focusBookHeader(page: Page) {
  await pressUntilFocused(
    page,
    "ArrowUp",
    grid(page).getByRole("columnheader", { name: "Title", exact: true }),
    { max: 60 }
  );
  await pressUntilFocused(page, "ArrowRight", bookHeader(page));
}

async function focusTitle(page: Page, title: string) {
  await pressUntilFocused(page, "ArrowDown", titleCell(page, title), { max: 30 });
}

async function focusMore(page: Page, title: string) {
  await focusTitle(page, title);
  await pressUntilFocused(page, "ArrowRight", moreCell(page, title), { max: 10 });
}

const REST_ASC = [
  "Árbol de sal",
  "Ébano",
  "Ébano",
  "Old Map",
  "Old Map",
  "Orchard Notes",
  "Salt Road",
  "The Lighthouse Keeper",
  "The Lighthouse Keeper",
  "",
  "",
  "",
];
const REST_DESC = [...REST_ASC.slice(0, 9).reverse(), "", "", ""];

test.describe("the Notes List @wf:gallery-notes-list @sc:common.zoomIn @sc:noteItem.delete", () => {
  test.use({ library: "fullGalleries" });

  test("the Book header sorts both ways with no-Book Notes last, and the Sort button agrees", async ({
    page,
  }) => {
    await openNotesList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusBookHeader(page);

    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName(/^Sort notes: Book \(A/);
    await expect.poll(async () => (await bookColumn(page)).slice(2)).toEqual(REST_ASC);
    await expect(bodyRows(page).nth(0)).toContainText(/Tide Tables|Keeper's Log/);
    await expect(bodyRows(page).nth(1)).toContainText(/Tide Tables|Keeper's Log/);

    await focusBookHeader(page);
    await page.keyboard.press("Enter");
    await expect(sortTrigger(page)).toHaveAccessibleName(/^Sort notes: Book \(Z/);
    await expect.poll(async () => (await bookColumn(page)).slice(2)).toEqual(REST_DESC);
    await expect(bodyRows(page).nth(0)).toContainText(/Tide Tables|Keeper's Log/);
  });

  test("the ⋯ menu moves a Note to a Book by keyboard, and Escape returns focus to ⋯", async ({
    page,
  }) => {
    await openNotesList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    await focusMore(page, "Harbor Notes");

    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "More actions for Harbor Notes" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(moreCell(page, "Harbor Notes")).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      page.getByRole("menuitem", { name: "Move to book" })
    );
    await page.keyboard.press("Enter");
    await pressUntilFocused(
      page,
      "ArrowDown",
      page.getByRole("menuitem", { name: "Ébano", exact: true })
    );
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(noteRow(page, "Harbor Notes").getByRole("gridcell").nth(1)).toHaveText("Ébano");
  });

  test("Delete asks first, Cancel keeps the Note, and confirming lands focus on the neighbour", async ({
    page,
  }) => {
    await openNotesList(page);
    await tabTo(page, grid(page).getByRole("gridcell").first());
    const before = (await bodyRows(page).allTextContents()).map((text) => text.trim());
    const deleted = before.findIndex((text) => text.startsWith("Loose ideas"));
    const survivorIndex = deleted + 1 < before.length ? deleted : deleted - 1;

    await focusMore(page, "Loose ideas");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu", { name: "More actions for Loose ideas" })).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      page.getByRole("menuitem", { name: "Delete", exact: true })
    );
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Delete this note?" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(noteRow(page, "Loose ideas")).toHaveCount(1);
    await expectFocusWithin(noteRow(page, "Loose ideas"));

    await pressUntilFocused(page, "ArrowRight", moreCell(page, "Loose ideas"), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu", { name: "More actions for Loose ideas" })).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      page.getByRole("menuitem", { name: "Delete", exact: true })
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await pressUntilFocused(
      page,
      "Tab",
      dialog.getByRole("button", { name: "Delete note", exact: true })
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(noteRow(page, "Loose ideas")).toHaveCount(0);
    await expectFocusWithin(bodyRows(page).nth(survivorIndex));
  });

  test("Ctrl+= steps List to Small cards to Cards and keeps the same Note focused", async ({
    page,
  }) => {
    await openNotesList(page);
    await focusTitle(page, "Chapter one beats");
    await expect(titleCell(page, "Chapter one beats")).toBeFocused();

    await page.keyboard.press("Control+=");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
    await expect(page.locator(":focus")).toContainText("Chapter one beats");

    await page.keyboard.press("Control+=");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
    await expect(page.locator(":focus")).toContainText("Chapter one beats");
  });

  test("the List passes axe and is captured", async ({ page }) => {
    await openNotesList(page);
    await capture(page, "gallery-notes-list");
    await expectNoAxeViolations(page.mainFrame(), [], "[data-gallery-layout]");
  });
});
