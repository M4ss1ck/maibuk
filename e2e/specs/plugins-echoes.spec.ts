import type { Page } from "@playwright/test";
import { caretText, pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { capture } from "../support/capture";
import { selectPaletteCommand } from "../support/palette";
import { SEED_BOOK } from "../support/seed/names";
import { expect, test } from "../support/test";

const ECHO_CHAPTER = "Arrival";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const chapterGrid = (page: Page) => page.getByRole("grid", { name: "Chapters" });
const chapterRow = (page: Page, title: string) =>
  chapterGrid(page).getByRole("row", { name: title });

const grid = (page: Page, name: string) => page.getByRole("grid", { name });
const nearbyGrid = (page: Page) => grid(page, "Nearby echo");
const nearbyRow = (page: Page, name: RegExp) => nearbyGrid(page).getByRole("row", { name });
const dataRows = (page: Page, name: string) =>
  grid(page, name)
    .getByRole("row")
    .filter({ has: page.getByRole("gridcell") });

async function openPalette(page: Page) {
  await page.keyboard.press("F1");
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openEchoesFromPalette(page: Page) {
  const dialog = await openPalette(page);
  await selectPaletteCommand(page, dialog, "Open Echoes", { timeout: 15_000 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
  await expect(page.getByRole("heading", { name: "Echoes", level: 1 })).toBeVisible();
}

async function backToBooks(page: Page) {
  await tabToEither(page, navOption(page, "Echoes"));
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
}

async function openEchoesFromSidebar(page: Page) {
  await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"));
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
  await expect(page.getByRole("heading", { name: "Echoes", level: 1 })).toBeVisible();
}

async function openBook(page: Page) {
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await tabTo(page, card, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
  await page.keyboard.press("Escape");
}

test.use({
  library: "echoesBook",
  plugins: ["maibuk-echoes"],
  pluginApprovals: [
    {
      pluginId: "maibuk-echoes",
      granted: ["library:read", "editor:read", "editor:decorate"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-echoes" }],
});

test.describe("Echoes report @wf:plugins-echoes @sc:plugin.maibuk-echoes.openEchoes @sc:plugin.maibuk-echoes.findEchoes @sc:plugin.maibuk-echoes.ignoreEcho", () => {
  test("opens from the Command Palette and shows rows for the Book", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });

    await openEchoesFromPalette(page);
    await expect(nearbyRow(page, /^harbor /)).toBeVisible({
      timeout: 20_000,
    });
  });

  test("opens from the sidebar entry and shows the same page", async ({ page }) => {
    await page.goto("/");
    await openEchoesFromSidebar(page);
    await expect(nearbyRow(page, /^harbor /)).toBeVisible({
      timeout: 20_000,
    });
  });

  test("switches tabs, lists only phrase rows, walks to an occurrence and opens its Chapter", async ({
    page,
  }) => {
    await page.goto("/");
    await openEchoesFromSidebar(page);
    await expect(nearbyRow(page, /^harbor /)).toBeVisible({ timeout: 20_000 });

    const nearbyTab = page.getByRole("tab", { name: "Nearby echo" });
    const phraseTab = page.getByRole("tab", { name: "Repeated phrase" });
    await tabTo(page, nearbyTab);
    await expect(nearbyTab).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(phraseTab).toBeFocused();

    const phrases = grid(page, "Repeated phrase");
    await expect(dataRows(page, "Repeated phrase")).toHaveCount(3);
    await expect(phrases.getByRole("row", { name: /^dark / })).toHaveCount(0);
    await expect(phrases.getByRole("row", { name: /^night / })).toHaveCount(0);
    await expect(phrases.getByRole("row", { name: /^harbor / })).toHaveCount(0);

    const firstRow = dataRows(page, "Repeated phrase").first();
    const firstCell = firstRow.getByRole("gridcell").first();
    const phrase = ((await firstCell.textContent()) ?? "").trim();
    await tabTo(page, firstCell, { max: 40 });
    await expect(firstCell).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(dataRows(page, "Repeated phrase")).toHaveCount(9);
    await expect(phrases.getByRole("row", { level: 2 })).toHaveCount(6);

    const occurrence = phrases.getByRole("row", { level: 2 }).first();
    const occurrenceCell = occurrence.getByRole("gridcell").first();
    await page.keyboard.press("ArrowDown");
    await expect(occurrenceCell).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(firstCell).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(occurrenceCell).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/book\/[^/]+$/);
    await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
    await expect(chapterRow(page, ECHO_CHAPTER)).toBeVisible();
    await expect(page.getByRole("textbox", { name: `Text of ${ECHO_CHAPTER}` })).toBeVisible();
    expect(phrase).not.toBe("");
    await expect.poll(async () => (await caretText(page)).startsWith(phrase)).toBe(true);
  });

  test("Find echoes from a Chapter Item Menu opens the report scoped to that Chapter", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await openBook(page);

    const row = chapterRow(page, ECHO_CHAPTER);
    await expect(row).toBeVisible();
    await tabTo(page, chapterGrid(page).getByRole("row", { selected: true }));
    await pressUntilFocused(page, "ArrowUp", row);
    await page.keyboard.press("Shift+F10");

    const menu = page.getByRole("menu", { name: `More actions for ${ECHO_CHAPTER}` });
    await expect(menu).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", menu.getByRole("menuitem", { name: "Find echoes" }));
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
    await expect(page.getByRole("button", { name: /Arrival/ }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(nearbyRow(page, /^harbor /)).toBeVisible({
      timeout: 20_000,
    });
    await expect(nearbyGrid(page).getByRole("row", { name: /^lamp / })).toHaveCount(0);
  });

  test("Ignore from the row Item Menu removes the row and it stays gone after reopening", async ({
    page,
  }) => {
    await page.goto("/");
    await openEchoesFromSidebar(page);

    const harbor = nearbyRow(page, /^harbor /);
    await expect(harbor).toBeVisible({ timeout: 20_000 });
    const firstCell = dataRows(page, "Nearby echo").first().getByRole("gridcell").first();
    await tabTo(page, firstCell, { max: 40 });
    await pressUntilFocused(page, "ArrowDown", harbor.getByRole("gridcell").first(), {
      max: 10,
    });

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Row actions" });
    await expect(menu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu.getByRole("menuitem", { name: "Ignore", exact: true }),
      { max: 4 }
    );
    await page.keyboard.press("Enter");
    await expect(nearbyRow(page, /^harbor /)).toHaveCount(0);

    await backToBooks(page);
    await openEchoesFromPalette(page);
    await expect(nearbyRow(page, /^dark /)).toBeVisible({
      timeout: 20_000,
    });
    await expect(nearbyRow(page, /^harbor /)).toHaveCount(0);
  });

  test("a Chapter edit marks the report out of date; Refresh updates it", async ({ page }) => {
    await page.goto("/");
    await openEchoesFromSidebar(page);
    const harbor = nearbyRow(page, /^harbor /);
    await expect(harbor).toBeVisible({ timeout: 20_000 });
    await expect(harbor).toContainText("4 times");

    await backToBooks(page);
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await tabTo(page, card, { max: 40 });
    await page.keyboard.press("Enter");
    const text = page.getByRole("textbox", { name: /^Text of / });
    await expect(text).toBeFocused();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" harbor harbor");
    await openEchoesFromPalette(page);

    const stale = page.getByText("This report is out of date. Refresh to update it.");
    await expect(stale).toBeVisible({ timeout: 20_000 });
    await expect(nearbyRow(page, /^harbor /)).toBeVisible();
    const rows = await dataRows(page, "Nearby echo").allTextContents();
    await page.waitForTimeout(600);
    await expect(dataRows(page, "Nearby echo")).toHaveText(rows);

    const refresh = page.getByRole("button", { name: "Refresh" });
    await tabTo(page, refresh);
    await page.keyboard.press("Enter");
    await expect(stale).toHaveCount(0);
    await expect(nearbyRow(page, /^harbor /)).toContainText("6 times");
  });

  test("Settings change what the report detects", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const accordion = page.getByRole("button", { name: "Echoes" });
    await expect(accordion).toBeVisible({ timeout: 20_000 });
    await tabTo(page, accordion, { max: 250 });
    await page.keyboard.press("Enter");

    const settingsRow = page.locator('[data-settings-row="plugin.maibuk-echoes.detection"]');
    await expect(settingsRow).toBeVisible({ timeout: 20_000 });
    await settingsRow.scrollIntoViewIfNeeded();
    await capture(page, "plugin-settings-row");

    const phraseSwitch = page.getByRole("switch", { name: "Repeated phrase", exact: true });
    await expect(phraseSwitch).toBeVisible({ timeout: 15_000 });
    await tabTo(page, phraseSwitch);
    await page.keyboard.press("Space");
    await expect(phraseSwitch).not.toBeChecked();

    const windowField = page.getByRole("textbox", { name: "Nearby window" });
    await tabTo(page, windowField);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");
    await expect(windowField).toHaveValue("10");

    const ignore = page.getByRole("combobox", { name: "Ignore list" });
    await tabTo(page, ignore, { max: 30 });
    await page.keyboard.type("harbor");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove harbor" })).toBeVisible();

    await openEchoesFromPalette(page);
    await expect(nearbyRow(page, /^dark /)).toBeVisible({
      timeout: 20_000,
    });
    await expect(nearbyRow(page, /^harbor /)).toHaveCount(0);
    await expect(nearbyRow(page, /^keeper /)).toHaveCount(0);

    const phraseTab = page.getByRole("tab", { name: "Repeated phrase" });
    await pressUntilFocused(page, "ArrowRight", phraseTab, { max: 3 });
    await expect(phraseTab).toBeFocused();
    await expect(page.getByText("This check is off in Settings.")).toBeVisible();
  });

  test("opens Echoes by tap and expands a row by tap @touch", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Open navigation menu" }).tap();
    const dialog = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(dialog).toBeVisible();
    const entry = dialog.getByRole("option", { name: "Echoes" });
    await expect(entry).toBeVisible({ timeout: 20_000 });
    await entry.tap();

    await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
    await expect(page.getByRole("heading", { name: "Echoes", level: 1 })).toBeVisible();

    const harbor = nearbyRow(page, /^harbor /);
    await expect(harbor).toBeVisible({ timeout: 20_000 });
    await harbor.getByRole("gridcell").first().locator("[data-disclosure]").tap();
    await expect(harbor).toHaveAttribute("aria-expanded", "true");
    await expect(
      nearbyGrid(page)
        .getByRole("row", { name: /The harbor was calm\. The harbor was empty/ })
        .first()
    ).toBeVisible();
  });
});
