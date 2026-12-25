import { readFile } from "node:fs/promises";
import type { Download, Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { expectFocusWithin, isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { leaveNoteText } from "../support/notes";
import { SEED_BOOK, SEED_NOTES } from "../support/seed/names";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

test.use({ library: "notesWithLinksAndTags" });

const galleryGrid = (page: Page) => page.getByRole("grid", { name: "Notes" });
const galleryCard = (page: Page, title: string) =>
  galleryGrid(page).getByRole("row", { name: title, exact: true });
const noteText = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const notesListRow = (page: Page, title: string) =>
  page.getByRole("row", { name: title, exact: true }).first();
const menu = (page: Page) => page.getByRole("menu");
const deleteDialog = (page: Page) => page.getByRole("dialog", { name: "Delete this note?" });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Toolbar" });
const addTag = (page: Page) => page.getByRole("button", { name: "Add tag" });
const lastEdited = (page: Page, text: string) =>
  page.locator('[data-tutorial~="notes.tags"]').getByText(text).filter({ visible: true }).first();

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

async function chooseFromItemMenu(page: Page, item: string) {
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await pressUntilFocused(page, "ArrowDown", menu(page).getByRole("menuitem", { name: item }));
  await page.keyboard.press("Enter");
}

async function exportDownload(page: Page, buttonName: string): Promise<Download> {
  if (!(await isFocusWithin(toolbar(page)))) {
    await expect(toolbar(page)).toBeVisible();
    for (let i = 0; i < 60; i++) {
      if (await isFocusWithin(toolbar(page))) break;
      await page.keyboard.press("Tab");
    }
    if (!(await isFocusWithin(toolbar(page)))) throw new Error("Tab never reached the toolbar");
  }
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", page.getByRole("button", { name: buttonName }), {
    max: 200,
  });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Enter"),
  ]);
  return download;
}

test.describe("Pinned Notes @wf:notes-pin-order", () => {
  test("pinning a Note moves it into the Pinned section and the order persists", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);

    await expect(page.getByText("1 pinned")).toBeVisible();
    await tabTo(page, notesListRow(page, SEED_NOTES.keeperLog), { max: 60 });
    await page.keyboard.press("ArrowUp");
    await expect(notesListRow(page, SEED_NOTES.tideTables)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeFocused();

    await chooseFromItemMenu(page, "Pin");
    await expect(page.getByText("2 pinned")).toBeVisible();

    await pressUntilFocused(page, "ArrowUp", notesListRow(page, SEED_NOTES.tideTables), {
      max: 10,
    });
    await page.keyboard.press("ArrowDown");
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(notesListRow(page, SEED_NOTES.keeperLog)).toBeFocused();

    await page.reload();
    await expect(page.getByText("2 pinned")).toBeVisible();
    await tabTo(page, notesListRow(page, SEED_NOTES.keeperLog), { max: 60 });
    await page.keyboard.press("ArrowUp");
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(notesListRow(page, SEED_NOTES.tideTables)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeFocused();
  });
});

test.describe("Moving a Note to a Book @wf:notes-move-to-book", () => {
  test("an Unfiled Note joins a Book and can move back, both persisting", async ({ page }) => {
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    const unfiled = galleryCard(page, SEED_NOTES.tideTables);
    await expect(unfiled).not.toContainText(SEED_BOOK.title);
    await expect(galleryCard(page, SEED_NOTES.keeperLog)).toContainText(SEED_BOOK.title);

    await tabTo(page, unfiled, { max: 40 });
    await page.keyboard.press("Shift+F10");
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
    await expect(unfiled).toContainText(SEED_BOOK.title);

    await page.reload();
    await expect(galleryCard(page, SEED_NOTES.tideTables)).toContainText(SEED_BOOK.title);

    const filed = galleryCard(page, SEED_NOTES.tideTables);
    await tabTo(page, filed, { max: 40 });
    await page.keyboard.press("Shift+F10");
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu(page).getByRole("menuitem", { name: "Move to book" })
    );
    await page.keyboard.press("ArrowRight");
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu(page).getByRole("menuitem", { name: "Unfiled" })
    );
    await page.keyboard.press("Enter");
    await expect(filed).not.toContainText(SEED_BOOK.title);

    await page.reload();
    await expect(galleryCard(page, SEED_NOTES.tideTables)).not.toContainText(SEED_BOOK.title);
  });
});

test.describe("Notes list keyboard reorder @wf:notes-reorder-keyboard", () => {
  const listGrid = (page: Page) => page.getByRole("grid", { name: "Notes" }).first();
  const noteRows = (page: Page) =>
    listGrid(page).getByRole("row", {
      name: new RegExp(`^(${Object.values(SEED_NOTES).join("|")})$`),
    });
  const dropTarget = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
  const inOrder = (...titles: string[]) =>
    titles.map((title) => new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

  async function focusReorder(page: Page, title: string) {
    await tabTo(page, notesListRow(page, SEED_NOTES.keeperLog), { max: 60 });
    await pressUntilFocused(page, "ArrowDown", notesListRow(page, title), { max: 5 });
    const handle = notesListRow(page, title).getByRole("button", { name: "Reorder" });
    await pressUntilFocused(page, "ArrowRight", handle, { max: 6 });
    return handle;
  }

  test("Enter lifts a Note, arrows pick the gap, Enter drops; a reload keeps the order", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await expect(noteRows(page)).toHaveText(
      inOrder(SEED_NOTES.tideTables, SEED_NOTES.keeperLog, SEED_NOTES.harborNotes)
    );

    await focusReorder(page, SEED_NOTES.harborNotes);
    await page.keyboard.press("Enter");
    const target = dropTarget(page, `Insert before ${SEED_NOTES.keeperLog}`);
    await pressUntilFocused(page, "ArrowUp", target, { max: 6 });
    await page.keyboard.press("Enter");

    await expect(notesListRow(page, SEED_NOTES.harborNotes)).toBeFocused();
    const moved = inOrder(SEED_NOTES.tideTables, SEED_NOTES.harborNotes, SEED_NOTES.keeperLog);
    await expect(noteRows(page)).toHaveText(moved);
    await expect(page.getByText("1 pinned")).toBeVisible();

    await page.reload();
    await expect(noteRows(page)).toHaveText(moved);
  });

  test("dropping a Note among the Pinned Notes pins it, and a reload keeps it pinned", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await expect(page.getByText("1 pinned")).toBeVisible();

    await focusReorder(page, SEED_NOTES.harborNotes);
    await page.keyboard.press("Enter");
    await pressUntilFocused(
      page,
      "ArrowUp",
      dropTarget(page, `Insert before ${SEED_NOTES.tideTables}`),
      { max: 8 }
    );
    await page.keyboard.press("Enter");

    await expect(page.getByText("2 pinned")).toBeVisible();
    const pinned = inOrder(SEED_NOTES.harborNotes, SEED_NOTES.tideTables, SEED_NOTES.keeperLog);
    await expect(noteRows(page)).toHaveText(pinned);

    await page.reload();
    await expect(page.getByText("2 pinned")).toBeVisible();
    await expect(noteRows(page)).toHaveText(pinned);
  });

  test("Escape cancels the drag, leaves the order, and returns focus to Reorder", async ({
    page,
  }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    const handle = await focusReorder(page, SEED_NOTES.harborNotes);
    await page.keyboard.press("Enter");
    await pressUntilFocused(
      page,
      "ArrowUp",
      dropTarget(page, `Insert before ${SEED_NOTES.keeperLog}`),
      { max: 6 }
    );

    await page.keyboard.press("Escape");

    await expect(handle).toBeFocused();
    await expect(noteRows(page)).toHaveText(
      inOrder(SEED_NOTES.tideTables, SEED_NOTES.keeperLog, SEED_NOTES.harborNotes)
    );
  });
});

test.describe("Editing Note Tags @wf:notes-tags-edit", () => {
  test("adding a Tag saves it and the chip survives a reload", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await tabTo(page, addTag(page), { max: 60 });
    await page.keyboard.press("Enter");
    await page.keyboard.type("logbook");
    await page.keyboard.press("Enter");

    const chip = page.getByText("logbook", { exact: true }).filter({ visible: true });
    await expect(chip.first()).toBeVisible();

    await page.reload();
    await focusNoteEditor(page);
    await expect(
      page.getByText("logbook", { exact: true }).filter({ visible: true }).first()
    ).toBeVisible();
  });

  test("removing a Tag saves the change", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await tabTo(page, addTag(page), { max: 60 });
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("button", { name: "Remove lamp" }), {
      max: 10,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove lamp" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.reload();
    await tabTo(page, addTag(page), { max: 80 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove lamp" })).toHaveCount(0);
  });

  test("adding an already-present Tag does not duplicate the chip", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await tabTo(page, addTag(page), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove lamp" })).toHaveCount(1);

    await page.keyboard.type("lamp");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("button", { name: "Remove lamp" })).toHaveCount(1);
  });
});

test.describe("Note Links and Backlinks @wf:notes-links-backlinks", () => {
  test("a Backlink opens its source and the link persists", async ({ page }) => {
    await openNote(page, SEED_NOTES.keeperLog);

    await focusNoteEditor(page);
    await page.keyboard.press("Escape");
    const source = page.getByRole("button", { name: SEED_NOTES.harborNotes });
    await expect(source).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { name: SEED_NOTES.harborNotes, level: 1 })
    ).toBeVisible();
    await expect(noteText(page)).toContainText("See Keeper's Log for the watch.");

    await page.reload();
    await expect(page.getByRole("button", { name: SEED_NOTES.harborNotes })).toBeVisible();
  });

  test("deleting the linking Note removes the Backlink", async ({ page }) => {
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);
    await expect(page.getByRole("button", { name: SEED_NOTES.harborNotes })).toBeVisible();

    await tabTo(page, notesListRow(page, SEED_NOTES.keeperLog), { max: 60 });
    await pressUntilFocused(page, "ArrowDown", notesListRow(page, SEED_NOTES.harborNotes));
    await chooseFromItemMenu(page, "Delete");
    await expect(deleteDialog(page)).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "Delete note" }), { max: 6 });
    await page.keyboard.press("Enter");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Linked from" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: SEED_NOTES.harborNotes })).toHaveCount(0);
  });

  test("a typed Wikilink creates the Backlink on its target and it persists", async ({ page }) => {
    await openNote(page, SEED_NOTES.tideTables);
    await focusNoteEditor(page);
    await page.keyboard.press("End");
    await page.keyboard.type(" [[Harbor");

    const listbox = page.getByRole("listbox", { name: "Link suggestions" });
    await expect(listbox).toBeVisible();
    const option = listbox.getByRole("option").first();
    await expect(option).toHaveText(/Harbor Notes/);
    await expect(option).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(listbox).toBeHidden();
    await expect(noteText(page).locator("a.wikilink")).toHaveText("Harbor Notes");

    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await openNote(page, SEED_NOTES.harborNotes);
    await expect(page.getByRole("heading", { name: "Linked from" })).toBeVisible();
    const source = page.getByRole("button", { name: SEED_NOTES.tideTables });
    await expect(source).toBeVisible();

    await focusNoteEditor(page);
    await page.keyboard.press("Escape");
    await expect(source).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: SEED_NOTES.tideTables, level: 1 })
    ).toBeVisible();
    await expect(noteText(page).locator("a.wikilink")).toHaveText("Harbor Notes");

    await page.reload();
    await expect(page.getByRole("button", { name: SEED_NOTES.tideTables })).toBeVisible();
  });
});

test.describe("Note Last Edited @wf:notes-last-edited", () => {
  test("body and title edits move Last Edited while pinning and tagging do not", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-06-15T12:00:00Z") });
    await page.goto("/notes");
    await expect(galleryGrid(page).getByRole("row").first()).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: "New note" }).first(), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/.+/);
    await focusNoteEditor(page);

    await expect(lastEdited(page, "seconds ago")).toBeVisible();

    await page.clock.setFixedTime(new Date("2026-06-15T14:00:00Z"));
    await page.reload();
    await expect(lastEdited(page, "2 hours ago")).toBeVisible();

    await tabTo(page, notesListRow(page, "Untitled note"), { max: 60 });
    await chooseFromItemMenu(page, "Pin");
    await expect(lastEdited(page, "2 hours ago")).toBeVisible();

    const titleBar = page.getByRole("banner", { name: "Note title bar" });
    for (let i = 0; i < 3 && !(await isFocusWithin(titleBar)); i++) {
      await page.keyboard.press("F6");
    }
    await expectFocusWithin(titleBar);
    await pressUntilFocused(page, "ArrowLeft", addTag(page), { max: 4 });
    await page.keyboard.press("Enter");
    await page.keyboard.type("sharp");
    await page.keyboard.press("Enter");
    await expect(lastEdited(page, "2 hours ago")).toBeVisible();

    await focusNoteEditor(page);
    await page.keyboard.type("Set the net.");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(lastEdited(page, "seconds ago")).toBeVisible();

    await page.clock.setFixedTime(new Date("2026-06-15T15:00:00Z"));
    await page.reload();
    await expect(lastEdited(page, "1 hour ago")).toBeVisible();

    await tabTo(page, notesListRow(page, "Untitled note"), { max: 60 });
    await chooseFromItemMenu(page, "Rename");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Net Watch");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Net Watch", level: 1 })).toBeVisible();
    await expect(lastEdited(page, "seconds ago")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Net Watch", level: 1 })).toBeVisible();
    await expect(lastEdited(page, "seconds ago")).toBeVisible();
  });
});

test.describe("Note export @wf:notes-export", () => {
  test("Markdown, PDF and image exports carry the Note", async ({ page }) => {
    await seedSettings(page, { toolbarExpanded: true });
    await openNoteOutsideText(page, SEED_NOTES.keeperLog);

    const markdown = await exportDownload(page, "Export as Markdown");
    expect(markdown.suggestedFilename()).toBe("keeper-s-log.md");
    const markdownText = await readFile((await markdown.path()) as string, "utf8");
    expect(markdownText).toContain("The lamp holds through the gale.");

    const pdf = await exportDownload(page, "Export as PDF");
    expect(pdf.suggestedFilename()).toBe("keeper-s-log.pdf");
    const pdfBytes = await readFile((await pdf.path()) as string);
    expect(pdfBytes.subarray(0, 5).toString()).toBe("%PDF-");
    const document = await PDFDocument.load(pdfBytes);
    expect(document.getPageCount()).toBeGreaterThanOrEqual(1);

    const png = await exportDownload(page, "Export as Image");
    expect(png.suggestedFilename()).toBe("keeper-s-log.png");
    const pngBytes = await readFile((await png.path()) as string);
    expect([...pngBytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});
