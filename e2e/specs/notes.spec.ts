import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { capCenterOffset, coveredTopEdge, stacksAbove } from "../support/layout";
import {
  expectFocusWithin,
  expectRowFieldKeepsArrows,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { leaveNoteText } from "../support/notes";
import { SEED_BOOK, SEED_NOTES, SEED_NOTE_TAGS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "notesWithLinksAndTags" });

const galleryGrid = (page: Page) => page.getByRole("grid", { name: "Notes" });
const galleryCard = (page: Page, title: string) =>
  galleryGrid(page).getByRole("row", { name: title, exact: true });
const countText = (page: Page) => page.locator("h1 + p");
const noteText = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const notesListPane = (page: Page) => page.getByRole("region", { name: "Notes list" });
const notesListRow = (page: Page, title: string) =>
  page.getByRole("row", { name: title, exact: true }).first();
const menu = (page: Page) => page.getByRole("menu");
const deleteDialog = (page: Page) => page.getByRole("dialog", { name: "Delete this note?" });

async function openNote(page: Page, title: string) {
  await page.goto("/notes");
  await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
  await tabTo(page, galleryGrid(page).getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", galleryCard(page, title), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/notes\/.+/);
  await expect(noteText(page)).toBeVisible();
}

async function openNoteOutsideText(page: Page, title: string) {
  await openNote(page, title);
  await leaveNoteText(page);
}

async function focusNoteEditor(page: Page) {
  await tabTo(page, noteText(page), { max: 80 });
  await expect(noteText(page)).toBeFocused();
}

async function focusNotesListRow(page: Page, title: string) {
  for (let i = 0; i < 6 && !(await isFocusWithin(notesListPane(page))); i++) {
    await page.keyboard.press("F6");
  }
  await expectFocusWithin(notesListPane(page));
  await pressUntilFocused(page, "ArrowDown", notesListRow(page, title), { max: 10 });
}

async function chooseFromItemMenu(page: Page, item: string) {
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await pressUntilFocused(page, "ArrowDown", menu(page).getByRole("menuitem", { name: item }));
  await page.keyboard.press("Enter");
}

test.describe("Notes Gallery browsing @wf:notes-gallery-browse", () => {
  test("arrows move between cards and Enter opens the focused note", async ({ page }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(3);

    await tabTo(page, galleryGrid(page).getByRole("row").first(), { max: 40 });
    await expect(galleryCard(page, SEED_NOTES.tideTables)).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toBeFocused();

    await page.keyboard.press("End");
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(galleryCard(page, SEED_NOTES.tideTables)).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/.+/);
    await expect(page.getByRole("heading", { name: SEED_NOTES.keeperLog, level: 1 })).toBeVisible();
  });

  test("ArrowDown from the page enters the first Gallery card @wf:notes-gallery-browse", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(3);
    await expect(page.locator("body")).toBeFocused();

    await page.keyboard.press("ArrowDown");

    await expect(galleryCard(page, SEED_NOTES.tideTables)).toBeFocused();
  });

  test("a focused card is described by its full edit date @wf:notes-gallery-browse", async ({
    page,
  }) => {
    await page.goto("/notes");
    const card = galleryCard(page, SEED_NOTES.tideTables);
    await tabTo(page, galleryGrid(page).getByRole("row").first(), { max: 40 });
    await expect(card).toBeFocused();
    await expect(card).toHaveAccessibleDescription(/\d{4}/);
  });

  test.describe("empty Library @wf:notes-gallery-browse", () => {
    test.use({ library: "empty" });

    test("shows the empty state and its create control", async ({ page }) => {
      await page.goto("/notes");
      await expect(page.getByText("No notes yet. Capture your first thought.")).toBeVisible();
      await expect(page.getByRole("button", { name: "New note" }).first()).toBeVisible();
    });
  });
});

test.describe("Notes Gallery columns beside the nav sidebar @wf:notes-gallery-browse", () => {
  test.use({ library: "perfManyNotes" });

  for (const [columns, viewport] of [
    ["2", { width: 900, height: 800 }],
    ["3", { width: 1280, height: 800 }],
    ["4", { width: 1600, height: 800 }],
  ] as const) {
    test.describe(`${columns} columns`, () => {
      test.use({ viewport });

      test(`captures ${columns} columns, light and dark`, async ({ page }) => {
        await page.goto("/notes");
        await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
        await capture(page, `notes-gallery-${columns}-columns`);
      });
    });
  }
});

test.describe("Notes Gallery header never presses the scrolling grid to nothing or clips the open filters @wf:notes-gallery-browse", () => {
  test.use({ library: "perfManyNotes" });

  for (const [size, viewport] of [
    ["360x640", { width: 360, height: 640 }],
    ["1280x600", { width: 1280, height: 600 }],
  ] as const) {
    test.describe(size, () => {
      test.use({ viewport });

      test(`captures the advanced filters at ${size}, light and dark`, async ({ page }) => {
        await page.goto("/notes");
        await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
        await tabTo(page, page.getByRole("button", { name: "Filters", exact: true }), { max: 40 });
        await page.keyboard.press("Enter");
        await expect(page.getByPlaceholder("Any tag")).toBeVisible();
        await capture(page, `notes-gallery-filters-${size}`);
      });
    });
  }
});

test.describe("Notes creation @wf:notes-create", () => {
  test("creates a Note from the Gallery, reaches its editor and persists the body", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "New note" }).first(), { max: 40 });
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/notes\/.+/);
    await focusNoteEditor(page);
    await page.keyboard.type("A fresh start on the shore.");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.reload();
    await expect(noteText(page)).toContainText("A fresh start on the shore.");
  });

  test("creates a Note from the Notes list, names it and persists title and body", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await tabTo(page, page.getByRole("button", { name: "New note" }), { max: 60 });
    await page.keyboard.press("Enter");

    const created = notesListRow(page, "Untitled note");
    await expect(created).toBeVisible();

    await focusNotesListRow(page, "Untitled note");
    await chooseFromItemMenu(page, "Rename");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Fresh Thoughts");
    await page.keyboard.press("Enter");
    await expect(notesListRow(page, "Fresh Thoughts")).toBeVisible();

    await focusNoteEditor(page);
    await page.keyboard.type("Tide, wind and a new line.");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.goto("/notes");
    await expect(galleryCard(page, "Fresh Thoughts")).toBeVisible();
    await openNoteOutsideText(page, "Fresh Thoughts");
    await expect(noteText(page)).toContainText("Tide, wind and a new line.");
  });

  test("creates a Note from the empty page left by deleting the open Note", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await focusNotesListRow(page, SEED_NOTES.keeperLog);
    await chooseFromItemMenu(page, "Delete");
    await expect(deleteDialog(page)).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "Delete note" }), { max: 6 });
    await page.keyboard.press("Enter");
    await expect(deleteDialog(page)).toBeHidden();

    await tabTo(page, page.getByRole("button", { name: "New note" }).last(), { max: 60 });
    await page.keyboard.press("Enter");

    await expect(noteText(page)).toBeVisible();
    await expect(notesListRow(page, "Untitled note")).toBeVisible();
  });

  test("a Note created without a title falls back to Untitled note", async ({ page }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "New note" }).first(), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/.+/);

    await page.goto("/notes");
    await expect(galleryCard(page, "Untitled note")).toBeVisible();
  });
});

test.describe("Notes search and filters @wf:notes-search-filter", () => {
  async function openFilters(page: Page) {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "Filters" }), { max: 40 });
    await page.keyboard.press("Enter");
  }

  async function toggleTag(page: Page, inputName: string, tag: string) {
    const input = page.getByPlaceholder(inputName);
    await tabTo(page, input, { max: 30 });
    await page.keyboard.press("ArrowDown");
    await pressUntilFocused(page, "ArrowDown", page.getByRole("checkbox", { name: tag }), {
      max: 8,
    });
    await page.keyboard.press("Space");
  }

  test("search narrows the Gallery and the count reports matches", async ({ page }) => {
    await page.goto("/notes");
    await expect(countText(page)).toHaveText("3 notes");
    await tabTo(page, page.getByPlaceholder("Search notes..."), { max: 40 });
    await page.keyboard.type("Harbor");

    await expect(countText(page)).toHaveText("1 of 3 note");
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(1);
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toBeVisible();
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toHaveCount(0);
  });

  test("Mod+Shift+F opens the advanced filters with focus in the tag filter @sc:notes.advancedFilters", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();

    await page.keyboard.press("ControlOrMeta+Shift+f");

    const tagFilter = page.getByPlaceholder("Any tag");
    await expect(tagFilter).toBeVisible();
    await expect(tagFilter).toBeFocused();
  });

  test("a Tag filter narrows the Gallery", async ({ page }) => {
    await openFilters(page);
    await toggleTag(page, "Any tag", SEED_NOTE_TAGS.research);

    await expect(countText(page)).toHaveText("2 of 3 notes");
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(2);
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toHaveCount(0);
  });

  test("an excluded Tag hides matching Notes", async ({ page }) => {
    await openFilters(page);
    await toggleTag(page, "No excluded tags", SEED_NOTE_TAGS.harbor);

    await expect(countText(page)).toHaveText("2 of 3 notes");
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toHaveCount(0);
    await expect(galleryCard(page, SEED_NOTES.tideTables)).toBeVisible();
  });

  test("a date range chosen with the keyboard filters the Gallery", async ({ page }) => {
    await openFilters(page);
    await tabTo(page, page.getByRole("button", { name: "Updated from" }), { max: 30 });
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("button", { name: "1", exact: true }), { max: 45 });
    await page.keyboard.press("Enter");

    await expect(countText(page)).toHaveText("0 of 3 notes");
    await expect(page.getByRole("heading", { name: "No notes match" })).toBeVisible();
  });

  test("clearing the filters restores every Note", async ({ page }) => {
    await page.goto("/notes");
    await tabTo(page, page.getByPlaceholder("Search notes..."), { max: 40 });
    await page.keyboard.type("Harbor");
    await expect(countText(page)).toHaveText("1 of 3 note");

    await tabTo(page, page.getByRole("button", { name: "Clear filters" }).first(), { max: 40 });
    await page.keyboard.press("Enter");

    await expect(countText(page)).toHaveText("3 notes");
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(3);
  });

  test("an unmatched search shows the No matches state", async ({ page }) => {
    await page.goto("/notes");
    await tabTo(page, page.getByPlaceholder("Search notes..."), { max: 40 });
    await page.keyboard.type("zzzzz");

    await expect(page.getByRole("heading", { name: "No notes match" })).toBeVisible();
    await expect(countText(page)).toHaveText("0 of 3 notes");
  });
});

test.describe("Notes list filter @wf:notes-list-filter", () => {
  const filtersButton = (page: Page) => page.getByRole("button", { name: "Filters", exact: true });

  async function openSidebarFilters(page: Page) {
    await tabTo(page, filtersButton(page), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByPlaceholder("Any tag")).toBeFocused();
  }

  async function excludeTag(page: Page, tag: string) {
    const fields = page.getByRole("dialog", { name: "Filters" });
    await tabTo(page, fields.getByRole("combobox").nth(1), { max: 40 });
    await page.keyboard.press("ArrowDown");
    await pressUntilFocused(page, "ArrowDown", fields.getByRole("checkbox", { name: tag }), {
      max: 8,
    });
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    await expect(fields.getByRole("checkbox")).toHaveCount(0);
  }

  test("excluding a Tag in the Popover hides its Notes and Escape returns to the trigger", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    const header = [
      page.getByPlaceholder("Search notes..."),
      page.getByRole("button", { name: /^Sort notes/ }),
    ];
    await capture(page, "notes-list-filter-idle", { around: header });
    await openSidebarFilters(page);

    await excludeTag(page, SEED_NOTE_TAGS.harbor);
    await capture(page, "notes-list-filter-open", {
      around: [...header, page.getByRole("dialog", { name: "Filters" })],
    });

    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder("Any tag")).toBeHidden();
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toHaveCount(0);
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeVisible();
    await expect(notesListRow(page, SEED_NOTES.tideTables)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Filters, 1 active", exact: true })
    ).toBeFocused();
    await capture(page, "notes-list-filter-active", { around: header });
  });

  test("Mod+Shift+F opens the Popover with focus in the tag filter @sc:notes.advancedFilters", async ({
    page,
  }) => {
    await openNote(page, SEED_NOTES.keeperLog);
    await expect(filtersButton(page)).toBeVisible();

    await page.keyboard.press("ControlOrMeta+Shift+f");

    const tagFilter = page.getByPlaceholder("Any tag");
    await expect(tagFilter).toBeVisible();
    await expect(tagFilter).toBeFocused();
  });

  test("a Tag excluded in the sidebar stays excluded in the Gallery", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);
    await excludeTag(page, SEED_NOTE_TAGS.harbor);
    await page.keyboard.press("Escape");

    await page.goto("/notes");

    await expect(galleryGrid(page).getByRole("row")).toHaveCount(2);
    await expect(galleryCard(page, SEED_NOTES.harborNotes)).toHaveCount(0);
    const galleryFilters = page.getByRole("button", { name: "Filters, 1 active", exact: true });
    await capture(page, "notes-gallery-filter-active", {
      around: [page.getByPlaceholder("Search notes..."), galleryFilters],
    });
    await expect(galleryFilters).toBeVisible();
  });

  test("excluding every Tagged Note shows the no-matches state, whose Clear filters restores them @sc:notes.clearFilters", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);

    await excludeTag(page, SEED_NOTE_TAGS.research);
    await excludeTag(page, SEED_NOTE_TAGS.harbor);
    await page.keyboard.press("Escape");

    await expect(page.getByText("No notes match")).toBeVisible();
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toHaveCount(0);
    await expect(notesListRow(page, SEED_NOTES.tideTables)).toHaveCount(0);
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toHaveCount(0);

    await tabTo(page, page.getByRole("button", { name: "Clear filters" }), { max: 40 });
    await page.keyboard.press("Enter");

    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeVisible();
    await expect(notesListRow(page, SEED_NOTES.tideTables)).toBeVisible();
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeVisible();
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  });

  test("the include list opened on arrival closes with Escape or Tab, never the Popover first", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);
    const fields = page.getByRole("dialog", { name: "Filters" });
    const tagFilter = page.getByPlaceholder("Any tag");
    await expect(fields.getByRole("checkbox").first()).toBeVisible();

    await page.keyboard.press("Escape");
    await capture(page, "notes-list-filter-escape-closes-list", {
      around: [page.getByPlaceholder("Search notes..."), fields],
    });
    await expect(fields.getByRole("checkbox")).toHaveCount(0);
    await expect(fields).toBeVisible();
    await expect(tagFilter).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(fields.getByRole("checkbox").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(fields.getByRole("checkbox")).toHaveCount(0);
    await expect(tagFilter).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(tagFilter).toBeFocused();
    await expect(fields.getByRole("checkbox").first()).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(fields.getByRole("checkbox")).toHaveCount(0);
    await expect(
      fields.getByRole("button", { name: "Hides notes that have any of these tags" })
    ).toBeFocused();
  });

  test("each uppercase field label centers its icons on its capital letters", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);
    await page.keyboard.press("Escape");
    const fields = page.getByRole("dialog", { name: "Filters" });
    await capture(page, "notes-list-filter-label-icons", { around: [fields] });

    for (const [label, help] of [
      ["Tag", "Shows only notes that have all of these tags"],
      ["Exclude tags", "Hides notes that have any of these tags"],
    ]) {
      const text = fields.getByText(label, { exact: true });
      const info = fields.getByRole("button", { name: help });
      const { offset, trimmed } = await capCenterOffset(text, info);
      expect(trimmed, `${label} is trimmed to its caps`).toBe(true);
      expect(offset, `${label}'s help icon sits on its caps`).toBeLessThanOrEqual(0.5);
    }
  });

  test("the exclude help Tooltip paints above the Popover, and the count badge above the header", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);

    const help = page.getByRole("button", { name: "Hides notes that have any of these tags" });
    await tabTo(page, help, { max: 12 });
    const tip = page.getByRole("tooltip").filter({ hasText: "Hides notes" });
    await expect(tip).toBeVisible();
    const fields = page.getByRole("dialog", { name: "Filters" });
    await capture(page, "notes-list-filter-help-tooltip", { around: [fields, tip] });
    const popover = fields.locator("..");
    expect(await stacksAbove(tip, popover)).toBe(true);

    await excludeTag(page, SEED_NOTE_TAGS.harbor);
    await page.keyboard.press("Escape");
    const trigger = page.getByRole("button", { name: "Filters, 1 active", exact: true });
    await expect(trigger).toBeFocused();
    await capture(page, "notes-list-filter-badge", { around: [trigger] });
    expect(await coveredTopEdge(trigger.getByText("1", { exact: true }))).toBeNull();
  });

  test("Escape in the From calendar closes only the calendar", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await openSidebarFilters(page);

    await tabTo(page, page.getByRole("button", { name: "Updated from", exact: true }), {
      max: 40,
    });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeHidden();
    await expect(page.getByPlaceholder("Any tag")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder("Any tag")).toBeHidden();
  });
});

test.describe("Notes list grouping, view and sort @wf:notes-list-group-sort", () => {
  test("the sort menu reorders the Gallery by keyboard and persists", async ({ page }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await capture(page, "notes-gallery-sort");
    const sortButton = page.getByRole("button", { name: /^Sort notes:/ });
    await tabTo(page, sortButton, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("option", { name: "Title (A–Z)" })).toBeVisible();
    await capture(page, "notes-gallery-sort-menu");

    const titleAsc = page.getByRole("option", { name: "Title (A–Z)" });
    await pressUntilFocused(page, "ArrowUp", titleAsc);
    await page.keyboard.press("Enter");

    await expect(sortButton).toHaveAccessibleName("Sort notes: Title (A–Z)");
    await expect(sortButton).toContainText("Title (A–Z)");
    await expect(galleryGrid(page).getByRole("row").first()).toHaveAccessibleName(
      SEED_NOTES.tideTables
    );

    await page.reload();
    await expect(sortButton).toHaveAccessibleName("Sort notes: Title (A–Z)");
    await expect(galleryGrid(page).getByRole("row").first()).toHaveAccessibleName(
      SEED_NOTES.tideTables
    );
  });

  test("a pinned Note stays first under a title sort, ahead of the other titles @wf:notes-list-group-sort", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    const sortButton = page.getByRole("button", { name: /^Sort notes:/ });
    await tabTo(page, sortButton, { max: 40 });
    await page.keyboard.press("Enter");
    const titleAsc = page.getByRole("option", { name: "Title (A–Z)" });
    await pressUntilFocused(page, "ArrowUp", titleAsc);
    await page.keyboard.press("Enter");

    await expect(sortButton).toHaveAccessibleName("Sort notes: Title (A–Z)");
    await capture(page, "notes-gallery-pinned-first");
    const cards = galleryGrid(page).getByRole("row");
    await expect(cards.nth(0)).toHaveAccessibleName(SEED_NOTES.tideTables);
    await expect(cards.nth(1)).toHaveAccessibleName(SEED_NOTES.harborNotes);
    await expect(cards.nth(2)).toHaveAccessibleName(SEED_NOTES.keeperLog);
  });

  test("the list/tree view and group mode persist across a reload", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);

    const tree = page.getByRole("button", { name: "Tree", exact: true });
    await tabTo(page, tree, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(tree).toHaveAttribute("aria-pressed", "true");

    await tabTo(page, page.getByRole("button", { name: "Tag", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Tag", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await tabTo(page, page.getByRole("button", { name: "Date", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Date", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.reload();
    await expect(page.getByRole("button", { name: "Tree", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByRole("button", { name: "Date", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("tree view: arrows move between Notes and Enter opens the focused one", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await tabTo(page, page.getByRole("button", { name: "Tree", exact: true }), { max: 60 });
    await page.keyboard.press("Enter");

    await expect(
      page
        .getByTestId(/^book-group-/)
        .first()
        .getByRole("button", { name: SEED_BOOK.title })
    ).toBeVisible();
    await capture(page, "notes-tree-view");

    const notesGrid = page.getByRole("grid", { name: "Notes" });
    await tabTo(page, notesGrid.getByRole("row", { name: SEED_NOTES.keeperLog }), { max: 60 });
    await page.keyboard.press("ArrowUp");
    await expect(notesGrid.getByRole("row", { name: SEED_BOOK.title, exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(notesGrid.getByRole("row", { name: SEED_NOTES.keeperLog })).toBeFocused();

    await pressUntilFocused(
      page,
      "ArrowDown",
      notesGrid.getByRole("row", { name: SEED_NOTES.harborNotes })
    );
    await capture(page, "notes-tree-row-focused");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: SEED_NOTES.harborNotes, level: 1 })
    ).toBeVisible();
  });
});

test.describe("Note Item Menu @wf:notes-item-menu", () => {
  test("a Gallery card's Item Menu duplicates from Shift+F10 and returns focus", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await tabTo(page, galleryCard(page, SEED_NOTES.tideTables), { max: 40 });

    await page.keyboard.press("Shift+F10");
    await expect(menu(page)).toBeFocused();
    await expect(menu(page).getByRole("menuitem", { name: "Duplicate note" })).toBeVisible();

    await chooseFromItemMenu(page, "Duplicate note");
    await expect(galleryCard(page, `${SEED_NOTES.tideTables} (copy)`)).toBeVisible();
    await expect(galleryCard(page, SEED_NOTES.tideTables)).toBeFocused();
  });

  test("arrows and Shift+arrows move and extend the caret in the Notes list rename field", async ({
    page,
  }) => {
    await openNote(page, SEED_NOTES.keeperLog);
    await focusNotesListRow(page, SEED_NOTES.keeperLog);
    await chooseFromItemMenu(page, "Rename");
    const field = page.getByRole("textbox", { name: "Rename" });

    await expectRowFieldKeepsArrows(page, field, SEED_NOTES.keeperLog);

    await page.keyboard.type("Night Watch Log");
    await expect(field).toHaveValue("Night Watch Log");
    await page.keyboard.press("Escape");
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeFocused();
  });

  test("the Notes list Item Menu renames and pins by keyboard, persisting both", async ({
    page,
  }) => {
    await openNote(page, SEED_NOTES.keeperLog);

    await focusNotesListRow(page, SEED_NOTES.keeperLog);
    await chooseFromItemMenu(page, "Rename");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Night Watch Log");
    await page.keyboard.press("Enter");
    await expect(notesListRow(page, "Night Watch Log")).toBeVisible();

    await page.reload();
    await expect(notesListRow(page, "Night Watch Log")).toBeVisible();

    await focusNotesListRow(page, "Night Watch Log");
    await pressUntilFocused(page, "ArrowDown", notesListRow(page, SEED_NOTES.harborNotes));
    await chooseFromItemMenu(page, "Pin");
    await expect(page.getByText("2 pinned")).toBeVisible();

    await page.reload();
    await expect(notesListRow(page, "Night Watch Log")).toBeVisible();
    await expect(page.getByText("2 pinned")).toBeVisible();
  });

  test("the Notes list Item Menu moves a Note to a Book and duplicates it", async ({ page }) => {
    await openNote(page, SEED_NOTES.tideTables);
    await focusNotesListRow(page, SEED_NOTES.tideTables);

    await page.keyboard.press("Shift+F10");
    await expect(menu(page)).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu(page).getByRole("menuitem", { name: "Move to book" })
    );
    await page.keyboard.press("ArrowRight");
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu(page).getByRole("menuitem", { name: SEED_BOOK.title })
    );
    await page.keyboard.press("Enter");

    await focusNotesListRow(page, SEED_NOTES.tideTables);
    await chooseFromItemMenu(page, "Duplicate note");
    await expect(notesListRow(page, `${SEED_NOTES.tideTables} (copy)`)).toBeVisible();

    await page.reload();
    await tabTo(page, page.getByRole("button", { name: "Tree", exact: true }), { max: 60 });
    await page.keyboard.press("Enter");
    const bookGroup = page.getByTestId(/^book-group-/).filter({ hasText: SEED_BOOK.title });
    await expect(bookGroup).toContainText(SEED_NOTES.tideTables);
  });

  test("a row's own Edit, Duplicate and Delete buttons act on Enter, never open the Note", async ({
    page,
  }) => {
    await openNote(page, SEED_NOTES.keeperLog);
    const opened = page.url();
    const row = notesListRow(page, SEED_NOTES.harborNotes);
    const rowButton = (name: string) => row.getByRole("button", { name, exact: true });

    await focusNotesListRow(page, SEED_NOTES.keeperLog);
    await pressUntilFocused(page, "ArrowDown", row);
    await pressUntilFocused(page, "ArrowRight", rowButton("Edit"), { max: 3 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    await pressUntilFocused(page, "ArrowRight", rowButton("Duplicate note"), { max: 3 });
    await page.keyboard.press("Enter");
    await expect(notesListRow(page, `${SEED_NOTES.harborNotes} (copy)`)).toBeVisible();

    await pressUntilFocused(page, "ArrowRight", rowButton("Delete"), { max: 4 });
    await page.keyboard.press("Enter");
    await expect(deleteDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    expect(page.url()).toBe(opened);
  });

  test("Deleting from the Item Menu can be cancelled @wf:notes-item-menu", async ({ page }) => {
    await openNote(page, SEED_NOTES.keeperLog);
    const row = notesListRow(page, SEED_NOTES.keeperLog);
    await focusNotesListRow(page, SEED_NOTES.keeperLog);
    await chooseFromItemMenu(page, "Delete");

    await expect(deleteDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(deleteDialog(page)).toBeHidden();
    await expect(row).toBeFocused();
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeVisible();
  });
});

test.describe("Deleting a Note @wf:notes-delete", () => {
  test("the dialog traps Tab and Escape cancels back to the note's row", async ({ page }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    const row = galleryCard(page, SEED_NOTES.tideTables);
    await tabTo(page, row, { max: 40 });
    await chooseFromItemMenu(page, "Delete");

    await expect(deleteDialog(page)).toBeVisible();
    await expect(deleteDialog(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Delete note" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(deleteDialog(page).locator(":focus")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(deleteDialog(page)).toBeHidden();
    await expect(row).toBeFocused();
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(3);
  });

  test("confirming delete removes the Note, focuses its neighbour and persists", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    const row = galleryCard(page, SEED_NOTES.tideTables);
    await tabTo(page, row, { max: 40 });
    await chooseFromItemMenu(page, "Delete");

    await expect(deleteDialog(page)).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "Delete note" }), { max: 6 });
    await page.keyboard.press("Enter");

    await expect(galleryCard(page, SEED_NOTES.tideTables)).toHaveCount(0);
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toBeFocused();
    await expect(countText(page)).toHaveText("2 notes");

    await page.reload();
    await expect(galleryGrid(page).getByRole("row")).toHaveCount(2);
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toBeVisible();
  });
});
