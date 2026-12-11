import type { Page } from "@playwright/test";
import { isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.describe("Home Books gallery row controls @wf:books-navigate-collection", () => {
  test.use({ library: "bookShelf" });

  const booksGrid = (page: Page) => page.getByRole("grid", { name: "Books" });
  const firstCard = (page: Page) => booksGrid(page).getByRole("row").first();
  const statusButton = (page: Page) =>
    firstCard(page).getByRole("button", { name: /Change status of/ });
  const statusList = (page: Page) => page.getByRole("listbox", { name: /Change status of/ });

  async function openGallery(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
    await expect(firstCard(page)).toBeVisible();
    await tabTo(page, firstCard(page), { max: 40 });
    await expect(firstCard(page)).toBeFocused();
  }

  test("Enter on the status button opens the status list, never the Book", async ({ page }) => {
    await openGallery(page);
    await tabTo(page, statusButton(page), { max: 6 });
    await expect(statusButton(page)).toBeFocused();

    await page.keyboard.press("Enter");

    await expect(statusList(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press("Escape");
    await expect(statusList(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test("Space on the status button opens the status list, never the Book", async ({ page }) => {
    await openGallery(page);
    await tabTo(page, statusButton(page), { max: 6 });
    await expect(statusButton(page)).toBeFocused();

    await page.keyboard.press("Space");

    await expect(statusList(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press("Escape");
    await expect(statusList(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("Canvas Gallery row controls @wf:canvas-gallery", () => {
  test.use({ library: "canvasWithNodes" });

  const galleryGrid = (page: Page) => page.getByRole("grid", { name: "Canvases" });
  const firstCard = (page: Page) => galleryGrid(page).getByRole("row").first();
  const actionButton = (page: Page, name: string | RegExp) =>
    firstCard(page).getByRole("button", { name });

  async function openGallery(page: Page) {
    await page.goto("/canvas");
    await expect(page.getByRole("heading", { name: "Canvas", level: 1 })).toBeVisible();
    await expect(firstCard(page)).toBeVisible();
    await tabTo(page, firstCard(page), { max: 40 });
    await expect(firstCard(page)).toBeFocused();
  }

  async function focusAction(page: Page, name: string | RegExp) {
    await tabTo(page, firstCard(page), { max: 60 });
    await tabTo(page, actionButton(page, name), { max: 10 });
    await expect(actionButton(page, name)).toBeFocused();
  }

  async function expectStillInGallery(page: Page) {
    await expect(page).toHaveURL(/\/canvas$/);
  }

  test("Enter on Pin, Rename and Delete never opens the Canvas", async ({ page }) => {
    await openGallery(page);

    await focusAction(page, "Rename canvas");
    await page.keyboard.press("Enter");
    await expect(firstCard(page).getByRole("textbox")).toBeFocused();
    await expectStillInGallery(page);
    await page.keyboard.press("Escape");
    await expect(firstCard(page).getByRole("textbox")).toHaveCount(0);

    await focusAction(page, /Pin canvas|Unpin canvas/);
    await page.keyboard.press("Enter");
    await expectStillInGallery(page);

    await focusAction(page, "Delete canvas");
    await page.keyboard.press("Enter");
    const cancel = firstCard(page).getByRole("button", { name: "Cancel", exact: true });
    await expect(cancel).toBeVisible();
    await expectStillInGallery(page);
    await tabTo(page, cancel, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(firstCard(page)).toBeVisible();
    await expectStillInGallery(page);
  });

  test("Space on Pin, Rename and Delete never opens the Canvas", async ({ page }) => {
    await openGallery(page);

    await focusAction(page, "Rename canvas");
    await page.keyboard.press("Space");
    await expect(firstCard(page).getByRole("textbox")).toBeFocused();
    await expectStillInGallery(page);
    await page.keyboard.press("Escape");
    await expect(firstCard(page).getByRole("textbox")).toHaveCount(0);

    await focusAction(page, /Pin canvas|Unpin canvas/);
    await page.keyboard.press("Space");
    await expectStillInGallery(page);

    await focusAction(page, "Delete canvas");
    await page.keyboard.press("Space");
    const cancel = firstCard(page).getByRole("button", { name: "Cancel", exact: true });
    await expect(cancel).toBeVisible();
    await expectStillInGallery(page);
    await tabTo(page, cancel, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(firstCard(page)).toBeVisible();
    await expectStillInGallery(page);
  });
});

test.describe("Chapter list row controls @wf:chapters-navigate", () => {
  test.use({ library: "oneBookThreeChapters" });

  const LAMP = SEED_CHAPTERS[1].title;
  const STORM = SEED_CHAPTERS[2].title;
  const grid = (page: Page) => page.getByRole("grid", { name: "Chapters" });
  const row = (page: Page, title: string) => grid(page).getByRole("row", { name: title });
  const rowButton = (page: Page, title: string, name: string) =>
    row(page, title).getByRole("button", { name, exact: true });
  const openChapterText = (page: Page) => page.getByRole("textbox", { name: `Text of ${STORM}` });

  async function openBookAtChapters(page: Page) {
    await page.goto("/");
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await tabTo(page, card, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
    await expect(openChapterText(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(grid(page)).toBeVisible();
  }

  async function focusLamp(page: Page) {
    await tabTo(page, grid(page).getByRole("row", { selected: true }), { max: 40 });
    await pressUntilFocused(page, "ArrowUp", row(page, LAMP));
    await expect(row(page, LAMP)).toBeFocused();
  }

  async function expectStormStillOpen(page: Page) {
    await expect(openChapterText(page)).toBeVisible();
    await expect(grid(page).getByRole("row", { selected: true })).toHaveAccessibleName(STORM);
  }

  test("Enter on Reorder, Edit and Delete never selects the Chapter", async ({ page }) => {
    await openBookAtChapters(page);
    await focusLamp(page);

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Reorder"), { max: 8 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Insert between/ }).first()).toBeVisible();
    await expectStormStillOpen(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Insert between/ })).toHaveCount(0);

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Edit Chapter"), { max: 8 });
    await page.keyboard.press("Enter");
    await expect(row(page, LAMP).getByRole("textbox")).toBeFocused();
    await expectStormStillOpen(page);
    await page.keyboard.press("Escape");
    await expect(row(page, LAMP)).toBeFocused();

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Delete Chapter"), {
      max: 8,
    });
    await page.keyboard.press("Enter");
    const no = page.getByRole("button", { name: "No", exact: true });
    await expect(no).toBeFocused();
    await expectStormStillOpen(page);
    await page.keyboard.press("Enter");
    await expect(row(page, LAMP)).toBeVisible();
    await expectStormStillOpen(page);
    await expect(page).toHaveURL(/\/book\//);
  });

  test("Space on Reorder, Edit and Delete never selects the Chapter", async ({ page }) => {
    await openBookAtChapters(page);
    await focusLamp(page);

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Reorder"), { max: 8 });
    await page.keyboard.press("Space");
    await expectStormStillOpen(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Insert between/ })).toHaveCount(0);
    await expectStormStillOpen(page);

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Edit Chapter"), { max: 8 });
    await page.keyboard.press("Space");
    await expect(row(page, LAMP).getByRole("textbox")).toBeFocused();
    await expectStormStillOpen(page);
    await page.keyboard.press("Escape");
    await expect(row(page, LAMP)).toBeFocused();

    await pressUntilFocused(page, "ArrowRight", rowButton(page, LAMP, "Delete Chapter"), {
      max: 8,
    });
    await page.keyboard.press("Space");
    const no = page.getByRole("button", { name: "No", exact: true });
    await expect(no).toBeFocused();
    await expectStormStillOpen(page);
    await page.keyboard.press("Space");
    await expect(row(page, LAMP)).toBeVisible();
    await expectStormStillOpen(page);
    await expect(page).toHaveURL(/\/book\//);
  });
});

test.describe("Version history row controls @wf:versions-preview", () => {
  test.use({ library: "checkpointHistory" });

  const FIRST_DRAFT = "First draft";
  const panel = (page: Page) => page.getByRole("dialog", { name: "Version history" });
  const row = (page: Page) => panel(page).getByRole("row", { name: FIRST_DRAFT, exact: true });
  const rowButton = (page: Page, name: string) =>
    row(page).getByRole("button", { name, exact: true });
  const compareText = (page: Page) =>
    panel(page).getByText("Comparing this version to the current document");

  async function openHistoryAtFirstDraft(page: Page) {
    await page.goto("/");
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
    const chapters = page.getByRole("complementary", { name: "Chapter list" });
    for (let i = 0; i < 3; i++) {
      if (await isFocusWithin(chapters)) break;
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("g");
    await page.keyboard.press("v");
    await expect(panel(page)).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", row(page), { max: 8 });
  }

  for (const key of ["Enter", "Space"] as const) {
    test(`${key} on Preview, Restore, Rename and Delete never opens Compare`, async ({ page }) => {
      await openHistoryAtFirstDraft(page);

      await pressUntilFocused(page, "ArrowRight", rowButton(page, "Preview"), { max: 6 });
      await page.keyboard.press(key);
      await expect(panel(page).getByRole("button", { name: "Back" })).toBeFocused();
      await expect(compareText(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(row(page)).toBeFocused();

      await pressUntilFocused(page, "ArrowRight", rowButton(page, "Restore"), { max: 6 });
      await page.keyboard.press(key);
      await expect(panel(page).getByText(/Restore this version\?/)).toBeVisible();
      await expect(compareText(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(row(page)).toBeFocused();

      await pressUntilFocused(page, "ArrowRight", rowButton(page, "Rename"), { max: 6 });
      await page.keyboard.press(key);
      await expect(row(page).getByRole("textbox")).toBeFocused();
      await expect(compareText(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(row(page)).toBeFocused();

      await pressUntilFocused(page, "ArrowRight", rowButton(page, "Delete"), { max: 6 });
      await page.keyboard.press(key);
      await expect(panel(page).getByText(/Delete this version/)).toBeVisible();
      await expect(compareText(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(row(page)).toBeFocused();
      await expect(row(page)).toBeVisible();
    });
  }
});
