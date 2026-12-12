import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { FrameLocator, Locator, Page } from "@playwright/test";
import { unzipSync, zipSync } from "fflate";
import { capture } from "../support/capture";
import { dropFiles, type DroppedFile } from "../support/file-drop";
import {
  chooseNextFile,
  chooseNextFiles,
  installFilePicker,
  setFileMissing,
  useFolderInput,
} from "../support/file-picker";
import { leaveFrame, pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { paletteDialog, selectPaletteCommand } from "../support/palette";
import { resolvedColor } from "../support/primary-colors";
import { forceDownloadSaves } from "../support/save-picker";
import { REPO_ROOT } from "../support/seed/seeds";
import { expect, test } from "../support/test";

const PDF = "twelve-pages.pdf";
const EPUB = "flowing.epub";
const FB2 = "story.fb2";
const FONT = "Literata-Italic.woff2";

const FIXTURES = [
  { name: PDF, path: "plugins/maibuk-reader/fixtures/twelve-pages.pdf", type: "application/pdf" },
  {
    name: EPUB,
    path: "plugins/maibuk-reader/fixtures/flowing.epub",
    type: "application/epub+zip",
  },
  { name: FB2, path: "plugins/maibuk-reader/fixtures/story.fb2", type: "application/xml" },
  {
    name: FONT,
    path: "plugins/maibuk-reader/assets/ui/fonts/literata-latin-400-italic.woff2",
    type: "font/woff2",
  },
];

const fixturePath = (name: string) => resolve(REPO_ROOT, "plugins/maibuk-reader/fixtures", name);

function libraryFolder(files: Record<string, string | Uint8Array>): string {
  const root = join(mkdtempSync(join(tmpdir(), "maibuk-reader-import-")), "Library");
  for (const [path, source] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(join(target, ".."), { recursive: true });
    if (typeof source === "string") copyFileSync(fixturePath(source), target);
    else writeFileSync(target, source);
  }
  return root;
}

const importCard = (page: Page) => pageFrame(page).getByRole("status", { name: "Import progress" });

const importReport = (page: Page) => pageFrame(page).getByRole("dialog", { name: "Import report" });

async function importFolderWith(page: Page, button: Locator, folder: string): Promise<void> {
  await tabTo(page, button, { max: 60 });
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(folder);
}

async function openImportReport(page: Page): Promise<Locator> {
  await tabTo(page, importCard(page).getByRole("button", { name: "View report" }), { max: 60 });
  await page.keyboard.press("Enter");
  const report = importReport(page);
  await expect(report).toBeVisible();
  return report;
}

const reportTile = (report: Locator, label: string) =>
  report.locator(".shelf-report__tile").filter({ hasText: new RegExp(`^\\d+${label}$`) });

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

function droppedFixture(name: string): DroppedFile {
  const fixture = FIXTURES.find((candidate) => candidate.name === name);
  if (fixture === undefined) throw new Error(`no fixture named ${name}`);
  return {
    name: fixture.name,
    type: fixture.type,
    base64: readFileSync(resolve(REPO_ROOT, fixture.path)).toString("base64"),
  };
}

const pageFrameWrapper = (page: Page) => page.locator('[data-plugin-frame="page"]');

const pageFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="page"] iframe');

const frameElement = (page: Page) => pageFrameWrapper(page).locator("iframe");

const shelfHeading = (page: Page) =>
  pageFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 });

const shelfRow = (page: Page, title: string) =>
  pageFrame(page).getByRole("gridcell", { name: new RegExp(title) });

const documentMenu = (page: Page) =>
  pageFrame(page).getByRole("menu", { name: "Document actions" });

const pageIndicator = (page: Page) => pageFrame(page).locator("#page-indicator");

async function openReader(page: Page): Promise<void> {
  await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Reader"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
}

async function goHome(page: Page): Promise<void> {
  await tabTo(page, navOption(page, "Reader"), { max: 60, backwards: true });
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
}

async function importFiles(page: Page, title: string = "twelve-pages"): Promise<void> {
  await tabTo(page, pageFrame(page).getByRole("button", { name: "Import files", exact: true }), {
    max: 60,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(shelfRow(page, title)).toBeVisible({ timeout: 30_000 });
}

async function importFromToolbar(page: Page, title: string): Promise<void> {
  await tabToEither(page, pageFrame(page).getByRole("button", { name: "Import", exact: true }));
  await page.keyboard.press("Enter");
  const chooser = pageFrame(page).getByRole("dialog", { name: "Import" });
  await expect(chooser.getByRole("button", { name: /^Files/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(shelfRow(page, title)).toBeVisible({ timeout: 30_000 });
}

async function importAndOpen(page: Page, title: string = "twelve-pages"): Promise<void> {
  await importFiles(page, title);
  await openFromShelf(page, title);
}

async function openFromShelf(page: Page, title: string = "twelve-pages"): Promise<void> {
  await tabTo(page, shelfRow(page, title), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
}

async function focusDocument(page: Page): Promise<FrameLocator> {
  const frame = pageFrame(page);
  await expect(pageIndicator(page)).not.toBeEmpty({ timeout: 30_000 });
  await tabTo(page, frameElement(page), { max: 60 });
  return frame;
}

const readingToolbar = (page: Page) =>
  pageFrame(page).getByRole("banner", { name: "Reading toolbar" });

async function backToShelf(page: Page): Promise<void> {
  await focusDocument(page);
  await page.keyboard.press("m");
  await tabToEither(page, readingToolbar(page).getByRole("button", { name: "Back to Shelf" }));
  await page.keyboard.press("Enter");
}

async function openReadingMenu(page: Page): Promise<Locator> {
  await focusDocument(page);
  await page.keyboard.press("m");
  await tabToEither(
    page,
    readingToolbar(page).getByRole("button", { name: "More reading options" })
  );
  await page.keyboard.press("Enter");
  const menu = pageFrame(page).getByRole("menu", { name: "More reading options" });
  await expect(menu).toBeVisible();
  return menu;
}

async function zoomReadout(page: Page): Promise<string> {
  const menu = await openReadingMenu(page);
  const text = (await menu.getByRole("menuitem", { name: /Zoom in/ }).textContent()) ?? "";
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  return text;
}

async function pageForward(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await page.keyboard.press("ArrowRight");
}

async function runPalette(page: Page, label: string): Promise<void> {
  await page.keyboard.press("F1");
  const dialog = paletteDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await selectPaletteCommand(page, dialog, label);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

async function runHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await runPalette(page, label);
}

async function openRowMenu(page: Page): Promise<Locator> {
  await page.keyboard.press("Shift+F10");
  const menu = documentMenu(page);
  await expect(menu).toBeVisible();
  return menu;
}

async function expectGridCard(page: Page, title: string, width: number): Promise<void> {
  const card = shelfRow(page, title);
  const box = async (selector: string) => {
    const rect = await card.locator(selector).first().boundingBox();
    if (rect === null) throw new Error(`${selector} is not drawn`);
    return rect;
  };
  const cover = await box(".shelf-card__cover");
  const image = await box(".kit-cover");
  const badge = await box(".shelf-card__format");
  const progress = await box(".shelf-card__progress");
  const titleLine = await box(".shelf-card__title");
  const meta = await box(".shelf-card__meta");
  expect(cover.width).toBe(width);
  expect(cover.height).toBe(width * 1.5);
  expect(image.height).toBeLessThanOrEqual(cover.height);
  expect(badge.x + badge.width).toBeLessThanOrEqual(cover.x + cover.width);
  expect(progress.width).toBe(width);
  expect(titleLine.y).toBeGreaterThanOrEqual(cover.y + cover.height);
  expect(titleLine.height).toBeGreaterThan(0);
  expect(meta.height).toBeLessThanOrEqual(18);
}

test.use({
  plugins: ["maibuk-reader"],
  pluginApprovals: [
    {
      pluginId: "maibuk-reader",
      granted: ["files:pick", "clipboard", "library:write", "files:save"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-reader" }],
});

test.beforeEach(async ({ page }) => {
  await installFilePicker(page, FIXTURES);
});

test.describe("Reader", () => {
  test("page forward to page 4, back to the Shelf, reload, and reopen at page 4 @wf:reader-open-reopen @sc:plugin.maibuk-reader.openFile @sc:plugin.maibuk-reader.nextPage @sc:plugin.maibuk-reader.previousPage @sc:plugin.maibuk-reader.lastPage @sc:plugin.maibuk-reader.firstPage @sc:plugin.maibuk-reader.findInDocument @sc:plugin.maibuk-reader.toggleContents @sc:plugin.maibuk-reader.zoomIn @sc:plugin.maibuk-reader.zoomOut @sc:plugin.maibuk-reader.fitWidth @sc:plugin.maibuk-reader.fitPage @sc:plugin.maibuk-reader.backToShelf @sc:plugin.maibuk-reader.toggleContinuousScroll @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await expect(pageFrame(page).getByText("Your Shelf is empty", { exact: true })).toBeVisible();
    await capture(page, "reader-shelf-empty");

    await importAndOpen(page);
    const frame = await focusDocument(page);
    await expect(pageIndicator(page)).toContainText("1 of 12");

    await pageForward(page, 1);
    await expect(pageIndicator(page)).toContainText("2 of 12");
    await runHostCommand(page, "Next page");
    await expect(pageIndicator(page)).toContainText("3 of 12");
    await runHostCommand(page, "Previous page");
    await expect(pageIndicator(page)).toContainText("2 of 12");
    await focusDocument(page);
    await pageForward(page, 2);
    await expect(pageIndicator(page)).toContainText("4 of 12");
    await capture(page, "reader-page-view");

    await runHostCommand(page, "Find in Document");
    await expect(frame.getByRole("searchbox")).toBeVisible();
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("searchbox")).toBeHidden();

    await runHostCommand(page, "Toggle contents");
    await expect(frame.getByRole("tree")).toBeVisible();
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("tree")).toBeHidden();

    const before = await zoomReadout(page);
    await runHostCommand(page, "Zoom in");
    await expect.poll(() => zoomReadout(page)).not.toBe(before);
    await runHostCommand(page, "Zoom out");
    await runHostCommand(page, "Fit width");
    await runHostCommand(page, "Fit page");

    await runHostCommand(page, "Back to Shelf");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfHeading(page)).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");
    await capture(page, "reader-shelf-filled");

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page);
    await expect(pageIndicator(page)).toContainText("4 of 12", { timeout: 30_000 });

    await focusDocument(page);
    await runHostCommand(page, "Last page");
    await expect(pageIndicator(page)).toContainText("12 of 12");
    await runHostCommand(page, "First page");
    await expect(pageIndicator(page)).toContainText("1 of 12");

    const layout = async () =>
      (await openReadingMenu(page))
        .getByRole("menuitemcheckbox", { name: "Continuous scroll" })
        .getAttribute("aria-checked");
    await runHostCommand(page, "Continuous scroll");
    expect(await layout()).toBe("true");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(frame.locator(".pdf-page:not([hidden])")).toHaveCount(12);
    await capture(page, "reader-continuous-view");
    await runHostCommand(page, "Continuous scroll");
    expect(await layout()).toBe("false");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(frame.locator(".pdf-page:not([hidden])")).toHaveCount(1);
  });

  test("open the reflowable EPUB by Command, page forward twice, and reopen at the same spot @wf:reader-open-reopen @sc:plugin.maibuk-reader.openReader @sc:plugin.maibuk-reader.openFile @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
    await runPalette(page, "Open Reader");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });

    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");

    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });
    await pageForward(page, 2);

    const spot = await pageIndicator(page).textContent();
    const visible = frame.getByText(
      /The spice must flow across Arrakis\.|The journey continues past the desert\./
    );
    await expect(visible).toBeVisible();
    await capture(page, "reader-flowing-view");

    await backToShelf(page);
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfHeading(page)).toBeVisible();

    await openFromShelf(page, "Dune");
    await expect(pageIndicator(page)).toHaveText(spot ?? "", { timeout: 30_000 });
    await expect(
      pageFrame(page).getByText(
        /The spice must flow across Arrakis\.|The journey continues past the desert\./
      )
    ).toBeVisible();

    await focusDocument(page);
    await runHostCommand(page, "Toggle contents");
    await expect(frame.getByRole("tree").getByText("One", { exact: true })).toBeVisible();
    await capture(page, "reader-contents");
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("tree")).toBeHidden();

    await page.keyboard.press("ControlOrMeta+f");
    await expect(frame.getByRole("searchbox")).toBeVisible();
    await page.keyboard.type("spice");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText(/^1 of \d+$/, { timeout: 30_000 });
    await capture(page, "reader-search");
  });

  test("show and hide the reading bars, scrub the Document, switch the status bar off, and fill the screen @wf:reader-reading-bars @sc:plugin.maibuk-reader.toggleReadingBars @sc:plugin.maibuk-reader.nextChapter @sc:plugin.maibuk-reader.previousChapter @sc:plugin.maibuk-reader.toggleStatusBar @sc:plugin.maibuk-reader.toggleFullScreen @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    const frame = await focusDocument(page);

    const status = frame.getByRole("status", { name: "Reading status" });
    await expect(status).toContainText("p. 1 of 12");
    await expect(readingToolbar(page)).toBeHidden();
    await capture(page, "reader-reading-no-chrome");

    const controls = frame.getByRole("region", { name: "Reading controls" });
    await page.keyboard.press("m");
    await expect(readingToolbar(page)).toBeVisible();
    await expect(controls).toBeVisible();
    await capture(page, "reader-reading-menu");
    await page.keyboard.press("Escape");
    await expect(readingToolbar(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(pageIndicator(page)).toContainText("(1 of 12)");
    await page.keyboard.press("Enter");
    await expect(controls).toBeVisible();

    const slider = controls.getByRole("slider", { name: "Position in Document" });
    await tabToEither(page, slider);
    await page.keyboard.press("End");
    await expect(pageIndicator(page)).toContainText("(12 of 12)");
    await page.keyboard.press("Home");
    await expect(pageIndicator(page)).toContainText("(1 of 12)");
    await page.keyboard.press("ArrowRight");
    await expect(pageIndicator(page)).toContainText("(2 of 12)");
    await page.keyboard.press("Home");

    await runHostCommand(page, "Next chapter");
    await expect(pageIndicator(page)).not.toContainText("(1 of 12)");
    const chapterTwo = await pageIndicator(page).textContent();
    await runHostCommand(page, "Next chapter");
    await expect(pageIndicator(page)).not.toHaveText(chapterTwo ?? "");
    await runHostCommand(page, "Previous chapter");
    await expect(pageIndicator(page)).toHaveText(chapterTwo ?? "");

    await focusDocument(page);
    if (await readingToolbar(page).isVisible()) await page.keyboard.press("Escape");
    await expect(readingToolbar(page)).toBeHidden();

    await runHostCommand(page, "Status bar");
    await expect(status).toBeHidden();
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page);
    await focusDocument(page);
    await expect(status).toBeHidden();
    const menu = await openReadingMenu(page);
    await page.keyboard.press("End");
    const statusRow = menu.getByRole("menuitemcheckbox", { name: "Status bar" });
    await pressUntilFocused(page, "ArrowUp", statusRow, { max: 3 });
    await page.keyboard.press("Enter");
    await expect(status).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await focusDocument(page);
    await page.keyboard.press("f");
    await expect(pageFrameWrapper(page)).toHaveAttribute("data-fullscreen", "true");
    const viewport = page.viewportSize();
    const filled = await pageFrameWrapper(page).boundingBox();
    expect(filled?.x).toBe(0);
    expect(filled?.width ?? 0).toBeGreaterThanOrEqual(viewport?.width ?? Number.POSITIVE_INFINITY);
    await page.keyboard.press("m");
    await expect(readingToolbar(page)).toBeVisible();
    await capture(page, "reader-reading-full-screen");
    await page.keyboard.press("Escape");
    if (test.info().project.name === "firefox") {
      await expect(pageFrameWrapper(page)).not.toHaveAttribute("data-fullscreen", "true");
    } else {
      await expect(readingToolbar(page)).toBeHidden();
      await expect(pageFrameWrapper(page)).toHaveAttribute("data-fullscreen", "true");
      await page.keyboard.press("Escape");
      await expect(pageFrameWrapper(page)).not.toHaveAttribute("data-fullscreen", "true");
    }
    await expect(pageIndicator(page)).not.toBeEmpty();
    await expect(primaryNav(page)).toBeVisible();
  });

  test("read for a minute by page turns and see time left in the status bar @wf:reader-time-left @sandbox", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    const frame = await focusDocument(page);
    const status = frame.getByRole("status", { name: "Reading status" });
    await expect(status).toContainText("p. 1 of 12");
    await expect(status).not.toContainText("left");
    for (let turn = 2; turn <= 8; turn += 1) {
      await page.waitForTimeout(9_500);
      await pageForward(page, 1);
      await expect(pageIndicator(page)).toContainText(`${turn} of 12`);
    }
    await expect(status).toContainText(/p\. 8 of 12 · \d+ min left in (chapter|book)/);
    await capture(page, "reader-time-left");

    await runHostCommand(page, "Back to Shelf");
    await expect(shelfHeading(page)).toBeVisible();
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    const summary = (await openRowMenu(page)).locator(".shelf-summary");
    await expect(summary.locator(".shelf-summary__meta").first()).toHaveText(/PDF · \d+\.\d MB$/);
    await expect(summary.locator(".shelf-card__progress-fill")).toBeVisible();
    await expect(summary.locator(".shelf-summary__progress")).toHaveText(/ · \d+ (min|h) left$/);
    await capture(page, "reader-document-menu-summary");
  });

  test("pick a Tap Zone Layout by keyboard over the page preview, remembered after a reload @wf:reader-tap-zones @sc:plugin.maibuk-reader.chooseTapZoneLayout @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    const frame = await focusDocument(page);

    await runHostCommand(page, "Tap Zone Layout…");
    const picker = frame.getByRole("dialog", { name: "Tap Zone Layout" });
    await expect(picker).toBeVisible();
    await expect(frame.getByRole("img", { name: "Tap Zone preview" })).toBeVisible();
    const sides = picker.getByRole("radio", { name: "Sides (default)" });
    await expect(sides).toHaveAttribute("aria-checked", "true");
    await expect(sides).toBeFocused();
    await capture(page, "reader-tap-zones-wide");
    await page.keyboard.press("ArrowRight");
    const updown = picker.getByRole("radio", { name: "Up/down" });
    await expect(updown).toHaveAttribute("aria-checked", "true");
    await expect(updown).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(frame.getByRole("img", { name: "Tap Zone preview" })).toBeHidden();

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page);
    await focusDocument(page);
    await runHostCommand(page, "Tap Zone Layout…");
    await expect(picker.getByRole("radio", { name: "Up/down" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
  });

  test("pick a bundled font and import one from the font picker @wf:reader-fonts @sc:plugin.maibuk-reader.chooseFont @sc:plugin.maibuk-reader.importFont @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });
    const picker = () => frame.getByRole("dialog", { name: "Font" });
    const sheet = () => frame.getByRole("dialog", { name: "Text settings" });

    await runHostCommand(page, "Font…");
    await expect(picker()).toBeVisible();
    await expect(picker().getByRole("radio", { name: /Publisher font/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(picker().getByRole("radio", { name: /Literata/ })).toBeChecked();
    await capture(page, "reader-font-picker");

    await page.keyboard.press("Escape");
    await expect(sheet().getByRole("button", { name: "Font, Literata" })).toBeFocused();
    await capture(page, "reader-font-row");
    await page.keyboard.press("Escape");
    await expect(sheet()).toBeHidden();

    await chooseNextFile(page, FONT);
    await runHostCommand(page, "Import font file…");
    await expect(picker().getByRole("radio", { name: /Literata Italic/ })).toBeChecked({
      timeout: 30_000,
    });
    await expect(picker().getByText(/Literata-Italic\.woff2 · \d+ KB/)).toBeVisible();
    await capture(page, "reader-font-imported");
  });

  test("add a Bookmark by B and jump back to it from the list @wf:reader-bookmarks @sc:plugin.maibuk-reader.toggleBookmark @sc:plugin.maibuk-reader.showBookmarks @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    const frame = await focusDocument(page);
    await expect(pageIndicator(page)).toContainText("(1 of 12)");

    await pageForward(page, 2);
    await expect(pageIndicator(page)).toContainText("(3 of 12)");
    await page.keyboard.press("b");
    await page.keyboard.press("m");
    await expect(frame.getByRole("button", { name: "Remove Bookmark" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.keyboard.press("Escape");

    await page.keyboard.press("Home");
    await expect(pageIndicator(page)).toContainText("(1 of 12)");
    await page.keyboard.press("Shift+B");
    const panel = frame.getByRole("tabpanel", { name: "Bookmarks" });
    await expect(panel.getByText("1 Bookmark · newest first")).toBeVisible();
    await capture(page, "reader-bookmarks");
    await expect(panel.locator(".bookmark__jump")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pageIndicator(page)).toContainText("(3 of 12)");
    await expect(panel.locator('.bookmark__jump[aria-current="location"]')).toBeVisible();
  });

  test("select by Find, highlight by Shift+F10, and add a note by Command @wf:reader-highlights @sc:plugin.maibuk-reader.highlightSelection @sc:plugin.maibuk-reader.noteSelection @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });

    await page.keyboard.press("Control+f");
    await expect(frame.getByRole("searchbox")).toBeFocused();
    await page.keyboard.type("spice must flow");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText("1 of 1");
    await page.keyboard.press("Shift+F10");
    const menu = frame.getByRole("toolbar", { name: "Selection" });
    await expect(menu.getByRole("button", { name: "Highlight yellow" })).toBeFocused();
    await capture(page, "reader-selection-menu");
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(frame.locator("mark.reader-hl")).toHaveText(["spice must flow"]);

    await runHostCommand(page, "Add note to selection");
    const editor = frame.getByRole("dialog", { name: "Highlight" });
    const note = editor.getByRole("textbox", { name: "Note" });
    await tabTo(page, note);
    await page.keyboard.type("Water is life.");
    await capture(page, "reader-highlight-note");
    await tabTo(page, editor.getByRole("button", { name: "Save" }));
    await page.keyboard.press("Enter");
    await expect(editor).toBeHidden();
    await expect(frame.locator(".reader-hl-dot")).toHaveCount(1);
  });

  test("look up a word from the selection menu by keyboard @wf:reader-look-up @sc:plugin.maibuk-reader.lookUpSelection @sandbox", async ({
    page,
  }) => {
    await page.route("https://en.wiktionary.org/**", (route) =>
      route.fulfill({
        json: {
          parse: {
            text: '<div class="mw-parser-output"><ol><li>A desert planet.</li></ol></div>',
          },
        },
      })
    );
    await page.goto("/");
    await openReader(page);
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });

    await page.keyboard.press("Control+f");
    const search = frame.getByRole("searchbox");
    await expect(search).toBeFocused();
    await page.keyboard.type("Arrakis");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText(/^1 of/);
    await page.keyboard.press("Shift+F10");
    const menu = frame.getByRole("toolbar", { name: "Selection" });
    await expect(menu.getByRole("button", { name: "Highlight yellow" })).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(menu.getByRole("button", { name: "Look up" })).toBeFocused();
    await page.keyboard.press("Enter");

    const lookUp = frame.getByRole("dialog", { name: "Word lookup" });
    await expect(lookUp.getByText("A desert planet.")).toBeVisible();
    await expect(lookUp.getByText("English · from the Document's language")).toBeVisible();
    await expect(lookUp.getByRole("link", { name: "View on Wiktionary" })).toBeVisible();
    await capture(page, "reader-look-up");
    await page.keyboard.press("Escape");
    await expect(lookUp).toBeHidden();
    await expect(search).toBeFocused();
  });

  test("list Highlights by Shift+H, send them to a Note, and export them as Markdown @wf:reader-highlights-list @sc:plugin.maibuk-reader.showHighlights @sc:plugin.maibuk-reader.sendHighlightsToNote @sc:plugin.maibuk-reader.exportHighlights @sandbox", async ({
    page,
  }) => {
    await forceDownloadSaves(page);
    await page.goto("/");
    await openReader(page);
    await chooseNextFile(page, PDF);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.locator("#page-indicator")).toHaveText(/1 of 12/, { timeout: 30_000 });
    await expect(frame.locator(".pdf-page:not([hidden]) .textLayer")).toContainText("1");

    await page.keyboard.press("Control+f");
    await page.keyboard.type("1");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText(/^1 of /);
    await page.keyboard.press("Shift+F10");
    const menu = frame.getByRole("toolbar", { name: "Selection" });
    await expect(menu.getByRole("button", { name: "Highlight yellow" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(frame.locator(".textLayer mark.reader-hl")).toHaveText(["1"]);
    await page.keyboard.press("Escape");

    await page.keyboard.press("Shift+H");
    const panel = frame.getByRole("tabpanel", { name: "Highlights" });
    await expect(panel.getByText("1 Highlight · 0 with notes")).toBeVisible();
    await capture(page, "reader-highlights-list");

    await pressUntilFocused(page, "Tab", panel.getByRole("button", { name: "Send to Note" }), {
      max: 20,
    });
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: "Highlights sent to a new Note." })
    ).toBeVisible();
    await runHostCommand(page, "Send Highlights to Note");
    await expect(
      page.getByRole("status").filter({ hasText: "Highlights sent to a new Note." })
    ).toBeVisible();

    await tabTo(page, panel.getByRole("button", { name: "Export Markdown" }), { max: 60 });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.keyboard.press("Enter"),
    ]);
    const [again] = await Promise.all([
      page.waitForEvent("download"),
      runHostCommand(page, "Export Highlights as Markdown"),
    ]);
    expect(readFileSync(await again.path(), "utf8")).toContain("> 1");
    const markdown = readFileSync(await download.path(), "utf8");
    expect(markdown).toMatch(/^# .+\n/);
    expect(markdown).toContain("> 1");
  });

  test("highlight a PDF page's text by Find and Shift+F10, keep it across zoom and Continuous scroll, and delete it @wf:reader-pdf-highlights @sc:plugin.maibuk-reader.noteSelection @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFile(page, PDF);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.locator("#page-indicator")).toHaveText(/1 of 12/, { timeout: 30_000 });
    await expect(frame.locator(".pdf-page:not([hidden]) .textLayer")).toContainText("1");

    await page.keyboard.press("Control+f");
    await expect(frame.getByRole("searchbox")).toBeFocused();
    await page.keyboard.type("1");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText(/^1 of /);
    await page.keyboard.press("Shift+F10");
    const menu = frame.getByRole("toolbar", { name: "Selection" });
    await expect(menu.getByRole("button", { name: "Highlight yellow" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    const marks = frame.locator(".textLayer mark.reader-hl");
    await expect(marks).toHaveText(["1"]);

    await page.keyboard.press("Escape");
    await capture(page, "reader-pdf-highlight");
    await page.keyboard.press("=");
    await expect(marks).toHaveText(["1"]);
    await runHostCommand(page, "Continuous scroll");
    await expect(frame.locator(".pdf-page:not([hidden])")).toHaveCount(12);
    await expect(frame.locator('.pdf-page[data-page="0"] mark.reader-hl')).toHaveText(["1"]);

    await page.keyboard.press("Control+f");
    await expect(frame.getByRole("searchbox")).toBeFocused();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("1");
    await page.keyboard.press("Enter");
    await expect(frame.locator("#search-status")).toHaveText(/^1 of /);
    await page.keyboard.press("Shift+F10");
    await expect(menu.getByRole("button", { name: "Highlight yellow" })).toBeFocused();
    await runHostCommand(page, "Add note to selection");
    const editor = frame.getByRole("dialog", { name: "Highlight" });
    await tabTo(page, editor.getByRole("button", { name: "Delete highlight" }));
    await page.keyboard.press("Enter");
    await expect(editor).toBeHidden();
    await expect(marks).toHaveCount(0);
  });

  test("open Code view by Ctrl+Shift+U and switch versions by keyboard @wf:reader-code-view @sc:plugin.maibuk-reader.codeView @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFiles(page, [EPUB]);
    await runHostCommand(page, "Import files…");
    await expect(shelfRow(page, "Dune")).toBeVisible({ timeout: 30_000 });
    await tabTo(page, pageFrame(page).locator('[role="gridcell"][tabindex="0"]'), { max: 60 });
    await page.keyboard.press("Enter");
    const frame = await focusDocument(page);
    const panel = frame.getByRole("dialog", { name: "Code view" });
    const code = panel.getByRole("textbox");

    await page.keyboard.press("ControlOrMeta+Shift+U");
    await expect(panel).toBeVisible();
    await expect(
      panel.getByText("Exactly as the file has it. Nothing here can be changed.")
    ).toBeVisible();
    await expect(code).toContainText("https://example.com/tracker.png");
    await capture(page, "reader-code-view");

    const asDisplayed = panel.getByRole("radio", { name: "As displayed" });
    await tabTo(page, panel.getByRole("radio", { name: "As in file" }), { max: 10 });
    await page.keyboard.press("ArrowRight");
    await expect(asDisplayed).toBeChecked();
    await expect(
      panel.getByText(
        "What Reader draws after cleaning the section: scripts removed, styles scoped to the page."
      )
    ).toBeVisible();
    await expect(code).not.toContainText("https://example.com/tracker.png");

    await tabTo(page, panel.getByRole("tab", { name: "Markup" }), { max: 10 });
    await page.keyboard.press("ArrowRight");
    await expect(panel.getByRole("tab", { name: "Styles" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(code).toContainText("font-family: serif");
    await capture(page, "reader-code-view-styles");

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("write a Custom Style by keyboard, its network url() removed @wf:reader-custom-style @sc:plugin.maibuk-reader.customStyle @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFiles(page, [EPUB]);
    await runHostCommand(page, "Import files…");
    await expect(shelfRow(page, "Dune")).toBeVisible({ timeout: 30_000 });
    await tabTo(page, pageFrame(page).locator('[role="gridcell"][tabindex="0"]'), { max: 60 });
    await page.keyboard.press("Enter");
    const frame = await focusDocument(page);
    const editor = frame.getByRole("dialog", { name: "Custom Style" });
    const field = editor.getByRole("textbox");

    await runHostCommand(page, "Custom Style…");
    await expect(editor).toBeVisible();
    await tabTo(page, field, { max: 30 });
    await page.keyboard.type("p { line-height: 47px; }");
    await page.keyboard.press("Enter");
    await page.keyboard.type("body { background: url(https://example.net/bg.png); }");
    await expect(editor.getByRole("status")).toHaveText(
      "1 url() removed on line 2. Custom Style cannot load anything from the network."
    );
    await expect(frame.locator(".reader-flow p").first()).toHaveCSS("line-height", "47px");
    await capture(page, "reader-custom-style");

    await page.keyboard.press("Escape");
    await expect(editor.getByRole("button", { name: "Done" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();

    await runHostCommand(page, "Custom Style…");
    await expect(field).toHaveValue(/^p \{ line-height: 47px; \}\nbody/);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();

    await runHostCommand(page, "Text settings");
    const settings = frame.getByRole("dialog", { name: "Text settings" });
    const row = settings.getByRole("button", { name: "Custom Style, 2 rules" });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
    await capture(page, "reader-custom-style-row");
  });

  test("change text settings for All Documents and for This Document by keyboard @wf:reader-text-settings @sc:plugin.maibuk-reader.textSettings @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFiles(page, [EPUB, FB2]);
    await runHostCommand(page, "Import files…");
    await expect(shelfRow(page, "Dune")).toBeVisible({ timeout: 30_000 });
    let frame: FrameLocator;
    const sheet = () => frame.getByRole("dialog", { name: "Text settings" });
    const scope = () => sheet().getByRole("radiogroup", { name: "Apply to" });
    const alignment = () => sheet().getByRole("radiogroup", { name: "Alignment" });
    const openRow = async (title: string) => {
      await tabTo(page, pageFrame(page).locator('[role="gridcell"][tabindex="0"]'), { max: 60 });
      await page.keyboard.press("Home");
      await pressUntilFocused(page, "ArrowRight", shelfRow(page, title));
      await page.keyboard.press("Enter");
      return focusDocument(page);
    };

    frame = await openRow("Dune");

    await runHostCommand(page, "Text settings");
    await expect(sheet()).toBeVisible();
    await expect(
      sheet().getByText("Every Document without its own settings follows these.")
    ).toBeVisible();
    await tabTo(page, sheet().getByRole("button", { name: "Larger text" }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(sheet().getByText("22 px", { exact: true })).toBeVisible();
    await capture(page, "reader-text-settings-all");

    await tabTo(page, scope().getByRole("radio", { name: "All Documents" }), { max: 20 });
    await page.keyboard.press("ArrowRight");
    await expect(sheet().getByText("Dune uses its own settings.")).toBeVisible();
    await tabTo(page, alignment().getByRole("radio", { name: "Publisher" }), { max: 20 });
    await page.keyboard.press("End");
    await expect(alignment().getByRole("radio", { name: "Justify" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await capture(page, "reader-text-settings-document");
    await page.keyboard.press("Escape");
    await expect(sheet()).toBeHidden();

    await backToShelf(page);
    frame = await openRow("Notes from the Archive");
    await runHostCommand(page, "Text settings");
    await expect(sheet().getByText("22 px", { exact: true })).toBeVisible();
    await expect(scope().getByRole("radio", { name: "All Documents" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(alignment().getByRole("radio", { name: "Publisher" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await page.keyboard.press("Escape");

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    frame = await openRow("Dune");
    await runHostCommand(page, "Text settings");
    await expect(scope().getByRole("radio", { name: "This Document" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(alignment().getByRole("radio", { name: "Justify" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await tabTo(page, sheet().getByRole("button", { name: "Reset to All Documents" }), {
      max: 20,
    });
    await page.keyboard.press("Enter");
    await expect(scope().getByRole("radio", { name: "All Documents" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(alignment().getByRole("radio", { name: "Publisher" })).toHaveAttribute(
      "aria-checked",
      "true"
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sheet().getByText("21 px", { exact: true })).toBeVisible();
    await capture(page, "reader-text-settings-narrow");
  });

  test("change the Reading Theme by keyboard in Text settings, remembered, and E-ink Mode offers Light and Black @wf:reader-reading-themes @sc:plugin.maibuk-reader.textSettings @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
    await runPalette(page, "Open Reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    const root = frame.locator("html");
    await expect(root).toHaveAttribute("data-reading-theme", "light");

    await runHostCommand(page, "Text settings");
    const sheet = frame.getByRole("dialog", { name: "Text settings" });
    await expect(sheet).toBeVisible();
    const themes = sheet.getByRole("radiogroup", { name: "Reading Theme" });
    await tabTo(page, themes.getByRole("radio", { name: "Light Reading Theme" }), { max: 10 });
    await capture(page, "reader-theme-light-sheet");
    for (const theme of ["Sepia", "Dark", "Black"]) {
      await page.keyboard.press("ArrowRight");
      const radio = themes.getByRole("radio", { name: `${theme} Reading Theme` });
      await expect(radio).toHaveAttribute("aria-checked", "true");
      await expect(radio).toBeFocused();
      await expect(root).toHaveAttribute("data-reading-theme", theme.toLowerCase());
      await capture(page, `reader-theme-${theme.toLowerCase()}-sheet`);
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.keyboard.press("m");
    await expect(frame.getByRole("banner", { name: "Reading toolbar" })).toBeVisible();
    await capture(page, "reader-theme-black-menu");

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page, "Dune");
    await focusDocument(page);
    await expect(root).toHaveAttribute("data-reading-theme", "black");

    await runHostCommand(page, "Toggle E-ink mode");
    await focusDocument(page);
    await runHostCommand(page, "Text settings");
    await expect(themes.getByRole("radio")).toHaveCount(2);
    await expect(themes.getByRole("radio", { name: "Black" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await capture(page, "reader-theme-eink-sheet");
    await page.keyboard.press("Escape");
    await runHostCommand(page, "Toggle E-ink mode");
  });

  test("Maibuk Dark draws the bars and More reading options over a Light Reading Theme page @wf:reader-reading-themes @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
    await runPalette(page, "Open Reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.locator("html")).toHaveAttribute("data-reading-theme", "light");

    const resolve = (value: string, property: "backgroundColor" | "color") =>
      resolvedColor(frame.locator("body"), value, property);
    const maibukBackground = await resolve("var(--maibuk-color-background)", "backgroundColor");
    const maibukForeground = await resolve("var(--maibuk-color-foreground)", "color");
    const readingPage = await resolve("var(--reading-page)", "backgroundColor");
    expect(maibukBackground).not.toBe(readingPage);

    const menu = await openReadingMenu(page);
    await expect(readingToolbar(page)).toHaveCSS("background-color", maibukBackground);
    await expect(readingToolbar(page)).toHaveCSS("color", maibukForeground);
    await expect(frame.locator(".reading-bar--bottom")).toHaveCSS(
      "background-color",
      maibukBackground
    );
    await expect(menu.getByRole("menuitem").first()).toHaveCSS("color", maibukForeground);
    await expect(frame.locator(".reading-status")).toHaveCSS("background-color", readingPage);
    await capture(page, "reader-theme-light-on-maibuk-dark-menu");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  });

  test("Maibuk Dark draws the Contents, Bookmarks and Highlights panel and the search bar over a Light Reading Theme page @wf:reader-reading-themes @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
    await runPalette(page, "Open Reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");
    const frame = await focusDocument(page);
    await expect(frame.locator("html")).toHaveAttribute("data-reading-theme", "light");

    const resolve = (value: string, property: "backgroundColor" | "color") =>
      resolvedColor(frame.locator("body"), value, property);
    const readingInk = await resolve("var(--reading-ink)", "color");
    await expect
      .poll(() => resolve("var(--maibuk-color-foreground)", "color"))
      .not.toBe(readingInk);
    const maibukForeground = await resolve("var(--maibuk-color-foreground)", "color");

    await runHostCommand(page, "Toggle contents");
    const panel = frame.locator("#contents");
    const row = frame.getByRole("treeitem").first();
    await expect(row).toBeVisible();
    await capture(page, "reader-theme-light-on-maibuk-dark-contents");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(row).toHaveCSS("color", maibukForeground);
    await expect(panel).toHaveCSS("color", maibukForeground);
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("tree")).toBeHidden();

    await page.keyboard.press("b");
    await expect(frame.locator(".page-bookmark")).toHaveCSS("color", readingInk);
    await page.keyboard.press("Shift+B");
    const bookmarks = frame.getByRole("tabpanel", { name: "Bookmarks" });
    await expect(bookmarks.locator(".bookmark__jump")).toBeFocused();
    await capture(page, "reader-theme-light-on-maibuk-dark-bookmarks");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(bookmarks.locator(".bookmark__jump")).toHaveCSS("color", maibukForeground);
    await expect(panel).toHaveCSS("color", maibukForeground);
    await page.keyboard.press("Escape");

    await page.keyboard.press("ControlOrMeta+f");
    await expect(frame.getByRole("searchbox")).toBeFocused();
    await expect(frame.locator("#search-bar")).toHaveCSS("color", maibukForeground);
    await page.keyboard.press("Escape");
  });

  test.describe("a phone @touch @wf:reader-tap-zones", () => {
    test("turns pages by tapping zones, and the picker's Sheet changes the layout", async ({
      page,
    }) => {
      await page.goto("/plugin/maibuk-reader/reader");
      await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
      await importAndOpen(page);
      const frame = await focusDocument(page);
      const viewer = frame.locator("#viewer");
      const box = await viewer.boundingBox();
      const width = box?.width ?? 400;
      const height = box?.height ?? 800;

      await viewer.tap({ position: { x: width * 0.9, y: height / 2 } });
      await expect(pageIndicator(page)).toContainText("(2 of 12)");
      await viewer.tap({ position: { x: width * 0.1, y: height / 2 } });
      await expect(pageIndicator(page)).toContainText("(1 of 12)");

      await viewer.tap({ position: { x: width / 2, y: height / 2 } });
      await readingToolbar(page).getByRole("button", { name: "More reading options" }).tap();
      await frame.getByRole("menuitem", { name: /Tap Zone Layout/ }).tap();
      const sheet = frame.getByRole("dialog", { name: "Tap Zone Layout" });
      await expect(sheet).toBeVisible();
      await capture(page, "reader-tap-zones-narrow");
      await sheet.getByRole("radio", { name: "Up/down" }).tap();
      await sheet.getByRole("button", { name: "Done" }).tap();
      await expect(sheet).toBeHidden();
      if (await readingToolbar(page).isVisible()) {
        await viewer.tap({ position: { x: width / 2, y: height / 2 } });
      }
      await expect(readingToolbar(page)).toBeHidden();

      await viewer.tap({ position: { x: width * 0.1, y: height - 30 } });
      await expect(pageIndicator(page)).toContainText("(2 of 12)");
      await viewer.tap({ position: { x: width * 0.9, y: 30 } });
      await expect(pageIndicator(page)).toContainText("(1 of 12)");
    });
  });

  test("a Missing Document shows its state, and Locate again keeps the Reading Position @wf:reader-missing-locate @sc:plugin.maibuk-reader.openFile @sc:plugin.maibuk-reader.locateDocument @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    await focusDocument(page);
    await pageForward(page, 3);
    await expect(pageIndicator(page)).toContainText("4 of 12");
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");

    await setFileMissing(page, PDF, true);
    await goHome(page);
    await openReader(page);
    await expect(
      shelfRow(page, "twelve-pages").getByText("Missing", { exact: true })
    ).toBeVisible();
    await capture(page, "reader-missing-document");

    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    await setFileMissing(page, PDF, false);
    await chooseNextFile(page, PDF);
    await runHostCommand(page, "Locate");
    await expect(pageFrame(page).getByText("Missing", { exact: true })).toHaveCount(0);
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");

    await setFileMissing(page, PDF, true);
    await goHome(page);
    await openReader(page);
    await expect(
      shelfRow(page, "twelve-pages").getByText("Missing", { exact: true })
    ).toBeVisible();
    await setFileMissing(page, PDF, false);
    await chooseNextFile(page, PDF);
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    const menu = await openRowMenu(page);
    const locate = menu.getByRole("menuitem", { name: "Locate", exact: true });
    await expect(locate).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pageFrame(page).getByText("Missing", { exact: true })).toHaveCount(0);
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");

    await openFromShelf(page);
    await expect(pageIndicator(page)).toContainText("4 of 12", { timeout: 30_000 });
    await backToShelf(page);
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfRow(page, "twelve-pages")).toBeFocused();
  });

  test("open the Stats tab and a Document's stats @wf:reader-stats @sc:plugin.maibuk-reader.showStats @sc:plugin.maibuk-reader.documentStats @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await runHostCommand(page, "Show Reading Stats");
    const frame = pageFrame(page);
    await expect(frame.getByRole("heading", { name: "Reading Stats", level: 1 })).toBeVisible();
    await expect(frame.getByRole("img", { name: /^Calendar of reading time/ })).toBeVisible();
    await expect(frame.getByText("Stats start with your first Reading Session")).toBeVisible();
    await capture(page, "reader-stats-empty");
    await tabTo(page, frame.getByRole("button", { name: "Shelf", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");

    await importAndOpen(page);
    await backToShelf(page);
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    const menu = await openRowMenu(page);
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Document stats" })).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = frame.getByRole("dialog", { name: "Document stats" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Time spent")).toBeVisible();
    await capture(page, "reader-document-stats");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Remove from Shelf forgets the Document and leaves its file alone @wf:reader-remove @sc:plugin.maibuk-reader.removeFromShelf @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();

    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    const menu = await openRowMenu(page);
    await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeFocused();
    await capture(page, "reader-document-menu");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(
      menu.getByRole("menuitem", { name: "Remove from Shelf…", exact: true })
    ).toBeFocused();
    await page.keyboard.press("Enter");

    const dialog = pageFrame(page).getByRole("alertdialog", {
      name: 'Remove "twelve-pages" from the Shelf?',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Its 0 Bookmarks and 0 Highlights are deleted too.");
    await expect(dialog).toContainText("Reading Stats are kept. The file stays on your device.");
    await capture(page, "reader-remove-confirm");
    await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Remove", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);
    await expect(pageFrame(page).getByText("Your Shelf is empty", { exact: true })).toBeVisible();

    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    await runHostCommand(page, "Remove from Shelf…");
    const confirm = pageFrame(page).getByRole("alertdialog", {
      name: 'Remove "twelve-pages" from the Shelf?',
    });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);
    await expect(pageFrame(page).getByText("Your Shelf is empty", { exact: true })).toBeVisible();
  });

  test("switch the Shelf's view, sort by title, filter by format, search, and find it all again after a reload @wf:reader-shelf-view @sc:plugin.maibuk-reader.searchShelf @sc:plugin.maibuk-reader.showShelfOptions @sc:plugin.maibuk-reader.clearShelfFilters @sandbox", async ({
    page,
  }) => {
    const frame = pageFrame(page);
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await chooseNextFile(page, EPUB);
    await importFromToolbar(page, "Dune");
    await openFromShelf(page, "Dune");
    await backToShelf(page);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await expect(frame.getByText("2 Documents", { exact: true })).toBeVisible();
    await expect(frame.getByText("New", { exact: true })).toHaveCount(0);
    await expectGridCard(page, "Dune", 128);
    await capture(page, "reader-shelf-grid-medium");

    const sizes = frame.getByRole("radiogroup", { name: "Cover size" });
    await tabToEither(page, sizes.getByRole("radio", { name: "Medium" }), { max: 60 });
    await page.keyboard.press("ArrowLeft");
    await expect(sizes.getByRole("radio", { name: "Small" })).toBeChecked();
    await expectGridCard(page, "Dune", 88);
    await capture(page, "reader-shelf-grid-small");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(sizes.getByRole("radio", { name: "Large" })).toBeChecked();
    await expectGridCard(page, "Dune", 176);
    await capture(page, "reader-shelf-grid-large");
    await page.keyboard.press("ArrowLeft");
    await expect(sizes.getByRole("radio", { name: "Medium" })).toBeChecked();

    const views = frame.getByRole("radiogroup", { name: "Shelf view" });
    await tabTo(page, views.getByRole("radio", { name: "Grid" }), { max: 10, backwards: true });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(views.getByRole("radio", { name: "Compact" })).toBeChecked();
    await capture(page, "reader-shelf-compact");
    await page.keyboard.press("ArrowLeft");
    await expect(views.getByRole("radio", { name: "List" })).toBeChecked();
    await expect(frame.getByRole("radiogroup", { name: "Cover size" })).toHaveCount(0);
    await capture(page, "reader-shelf-list");

    await tabTo(page, frame.getByRole("button", { name: "Sort by: Recent" }), {
      max: 10,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    const sorts = frame.getByRole("radiogroup", { name: "Sort by" });
    await expect(sorts.getByRole("radio", { name: "Recent" })).toBeVisible();
    await capture(page, "reader-shelf-sort");
    await tabTo(page, sorts.getByRole("radio", { name: "Recent" }), { max: 10 });
    await page.keyboard.press("ArrowDown");
    await expect(sorts.getByRole("radio", { name: "Title" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("button", { name: "Sort by: Title" })).toBeVisible();
    const titles = frame.locator(".shelf-list__title");
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);

    await tabTo(page, frame.getByRole("button", { name: /^Filters/ }), { max: 60 });
    await page.keyboard.press("Enter");
    await tabTo(page, frame.getByRole("button", { name: "PDF", exact: true }), { max: 20 });
    await capture(page, "reader-shelf-filters");
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("button", { name: "Remove filter Format: PDF" })).toBeVisible();
    await expect(titles).toHaveText(["twelve-pages"]);
    await expect(frame.getByText("1 of 2", { exact: true })).toBeVisible();
    await capture(page, "reader-shelf-filtered");
    await runHostCommand(page, "View, sort and filter…");
    await expect(frame.getByRole("dialog", { name: "Filters" })).toBeVisible();
    await page.keyboard.press("Escape");
    await runHostCommand(page, "Clear Shelf filters");
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);

    await tabTo(page, shelfRow(page, "Dune"), { max: 60 });
    await page.keyboard.press("/");
    const search = frame.getByRole("searchbox", { name: "Search the Shelf" });
    await expect(search).toBeFocused();
    await page.keyboard.type("twelve");
    await expect(titles).toHaveText(["twelve-pages"]);
    await capture(page, "reader-shelf-search");
    await page.keyboard.type("zz");
    await expect(frame.getByRole("heading", { name: "No Documents match" })).toBeVisible();
    await capture(page, "reader-shelf-no-match");
    await page.keyboard.press("Escape");
    await expect(search).toHaveValue("");
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);
    await expect(shelfRow(page, "Dune")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+f");
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(shelfRow(page, "Dune")).toBeFocused();

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await expect(views.getByRole("radio", { name: "List" })).toBeChecked();
    await expect(frame.getByRole("button", { name: "Sort by: Title" })).toBeVisible();
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);
  });

  test("make a Collection, file a Document from its menu, filter the Shelf to it from the rail, reload, rename it, and delete it @wf:reader-collections @sc:plugin.maibuk-reader.newCollection @sc:plugin.maibuk-reader.renameCollection @sc:plugin.maibuk-reader.deleteCollection @sandbox", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    const frame = pageFrame(page);
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await chooseNextFile(page, EPUB);
    await importFromToolbar(page, "Dune");
    await openFromShelf(page, "Dune");
    await backToShelf(page);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    const rail = frame.getByRole("complementary", { name: "Collections" });
    await expect(rail).toBeVisible();

    await runHostCommand(page, "New Collection…");
    const create = frame.getByRole("dialog", { name: "New Collection" });
    await expect(create).toBeVisible();
    await expect(create.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.type("Research");
    await capture(page, "reader-collection-new");
    await page.keyboard.press("Enter");
    await expect(create).toBeHidden();
    const research = rail.getByRole("button", { name: /^Research\s*0$/ });
    await expect(research).toBeVisible();

    await tabTo(page, shelfRow(page, "Dune"), { max: 60 });
    const menu = await openRowMenu(page);
    const box = menu.getByRole("menuitemcheckbox", { name: /^Research/ });
    await pressUntilFocused(page, "ArrowDown", box, { max: 10 });
    await page.keyboard.press("Space");
    await expect(box).toHaveAttribute("aria-checked", "true");
    await capture(page, "reader-collection-menu");
    await page.keyboard.press("Escape");
    await expect(rail.getByRole("button", { name: /^Research\s*1$/ })).toBeVisible();

    const filed = rail.getByRole("button", { name: /^Research\s*1$/ });
    await tabTo(page, filed, { max: 60, backwards: true });
    await page.keyboard.press("Enter");
    await expect(filed).toHaveAttribute("aria-current", "true");
    await expect(frame.getByRole("heading", { level: 1, name: "Research" })).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await capture(page, "reader-collection-rail");

    await page.reload();
    await expect(frame.getByRole("heading", { level: 1, name: "Research" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);

    await runHostCommand(page, "Rename Collection…");
    const rename = frame.getByRole("dialog", { name: "Rename Collection" });
    const name = rename.getByRole("textbox", { name: "Name" });
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Research");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Notes");
    await page.keyboard.press("Enter");
    await expect(rename).toBeHidden();
    await expect(frame.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();

    await runHostCommand(page, "Delete Collection…");
    const confirm = frame.getByRole("alertdialog", { name: "Delete “Notes”?" });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByText("Its Documents stay on the Shelf.")).toBeVisible();
    await capture(page, "reader-collection-delete");
    await tabTo(page, confirm.getByRole("button", { name: "Delete", exact: true }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(confirm).toBeHidden();
    await expect(frame.getByRole("heading", { level: 1, name: "All Documents" })).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await expect(rail.getByText("No Collections yet")).toBeVisible();
  });

  test("drop the EPUB on the Shelf Frame, then the PDF on the open Document @wf:reader-drop @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await expect(pageFrame(page).getByText("Your Shelf is empty", { exact: true })).toBeVisible();

    await dropFiles(pageFrameWrapper(page), [droppedFixture(EPUB)]);
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });
    await expect(
      frame.getByText(
        /The spice must flow across Arrakis\.|The journey continues past the desert\./
      )
    ).toBeVisible();
    await capture(page, "reader-drop-epub");

    await dropFiles(pageFrameWrapper(page), [droppedFixture(PDF)]);
    await expect(pageIndicator(page)).toContainText("of 12", { timeout: 30_000 });
    await capture(page, "reader-drop-pdf");

    await backToShelf(page);
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await capture(page, "reader-shelf-dropped");
  });

  test("on a phone, the Shelf draws the phone grid and a tap on More opens the Document menu as a sheet @wf:reader-remove @touch", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/plugin/maibuk-reader/reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await capture(page, "reader-shelf-empty-phone");
    await pageFrame(page).getByRole("button", { name: "Import files" }).tap();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible({ timeout: 30_000 });
    await pageFrame(page).getByRole("button", { name: "More for twelve-pages" }).tap();
    await documentMenu(page).getByRole("menuitem", { name: "Open", exact: true }).tap();
    await expect(pageIndicator(page)).not.toBeEmpty({ timeout: 30_000 });
    await capture(page, "reader-reading-no-chrome-phone");
    await pageFrame(page).locator("#viewer").tap();
    await expect(readingToolbar(page)).toBeVisible();
    await capture(page, "reader-reading-menu-phone");
    await readingToolbar(page).getByRole("button", { name: "Back to Shelf" }).tap();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await capture(page, "reader-shelf-phone");

    await pageFrame(page).getByRole("button", { name: "View, sort and filter" }).tap();
    const sheet = pageFrame(page).getByRole("dialog", { name: "View and filters" });
    await expect(sheet).toBeVisible();
    await capture(page, "reader-shelf-options-phone");
    await sheet.getByRole("button", { name: "Done", exact: true }).tap();
    await expect(sheet).toBeHidden();

    await pageFrame(page).getByRole("button", { name: "Search the Shelf" }).tap();
    const phoneSearch = pageFrame(page).getByRole("searchbox", { name: "Search the Shelf" });
    await expect(phoneSearch).toBeFocused();
    await page.keyboard.type("twelve");
    await capture(page, "reader-shelf-search-phone");
    await pageFrame(page).getByRole("button", { name: "Close search" }).tap();
    await expect(phoneSearch).toHaveCount(0);

    await pageFrame(page).getByRole("button", { name: "More for twelve-pages" }).tap();
    const menu = documentMenu(page);
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
    await capture(page, "reader-document-menu-phone");
    await menu.getByRole("menuitem", { name: "Remove from Shelf…", exact: true }).tap();
    const confirm = pageFrame(page).getByRole("alertdialog", {
      name: 'Remove "twelve-pages" from the Shelf?',
    });
    await expect(confirm).toContainText("Its 0 Bookmarks and 0 Highlights are deleted too.");
    await capture(page, "reader-remove-confirm-phone");
    await confirm.getByRole("button", { name: "Remove", exact: true }).tap();
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);
    await expect(pageFrame(page).getByText("Your Shelf is empty", { exact: true })).toBeVisible();
  });
});

test.describe("Reader Import: picked files or a whole folder land on the Shelf while the author keeps reading, and the report names every file (#948)", () => {
  test("import two picked files, read the report by keyboard, and open its Details @wf:reader-import @sc:plugin.maibuk-reader.importFiles @sc:plugin.maibuk-reader.viewImportReport @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    await chooseNextFiles(page, [PDF, FB2]);
    await runHostCommand(page, "Import files…");

    await expect(shelfRow(page, "twelve-pages")).toBeVisible({ timeout: 30_000 });
    await expect(pageFrame(page).getByText("2 Documents", { exact: true })).toBeVisible();
    const card = importCard(page);
    await expect(card).toContainText("Imported files");
    await expect(card).toContainText("2 added");
    await capture(page, "reader-import-done");

    const report = await openImportReport(page);
    await expect(report).toContainText("Picked files");
    await expect(reportTile(report, "Added")).toContainText("2");
    await expect(reportTile(report, "Unreadable")).toContainText("0");
    await capture(page, "reader-import-report");

    const added = report.locator("details").first();
    const summary = added.locator("summary");
    await expect(summary).toHaveText(/^Added\s*2$/);
    await tabTo(page, summary, { max: 20 });
    await expect(added.getByText(PDF, { exact: true })).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(added.getByText(PDF, { exact: true })).toBeVisible();
    await expect(added.getByText(FB2, { exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(added.getByText(PDF, { exact: true })).toBeHidden();

    const already = report.locator("details").nth(1);
    const alreadySummary = already.locator("summary");
    await expect(alreadySummary).toHaveText(/^Already on the Shelf\s*0$/);
    await tabTo(page, alreadySummary, { max: 20 });
    await expect(already.getByText("None", { exact: true })).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(already.getByText("None", { exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(already.getByText("None", { exact: true })).toBeHidden();

    await page.keyboard.press("Escape");
    await expect(report).toBeHidden();
    await expect(card.getByRole("button", { name: "View report" })).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(importReport(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, "reader-import-report-narrow");
  });

  test("import a folder through the directory input, then import it again and add nothing @wf:reader-import @sc:plugin.maibuk-reader.importFolder @sc:plugin.maibuk-reader.viewImportReport @chromium-only", async ({
    page,
  }) => {
    const folder = libraryFolder({
      [EPUB]: EPUB,
      "Sub/twelve-pages.pdf": PDF,
      "Sub/broken.epub": "corrupt.epub",
      "notes.txt": new TextEncoder().encode("not a Document"),
    });
    await useFolderInput(page);
    await page.goto("/");
    await openReader(page);
    await importFolderWith(
      page,
      pageFrame(page).getByRole("button", { name: "Import folder", exact: true }),
      folder
    );

    await expect(shelfRow(page, "twelve-pages")).toBeVisible({ timeout: 30_000 });
    await expect(pageFrame(page).getByText("2 Documents", { exact: true })).toBeVisible();
    const card = importCard(page);
    await expect(card).toContainText('Imported "Library"');
    await expect(card).toContainText("2 added");
    await expect(card).toContainText("1 unreadable");

    let report = await openImportReport(page);
    await expect(report).toContainText('Folder "Library" and its subfolders');
    await expect(report).toContainText("3 files found");
    await expect(reportTile(report, "Added")).toContainText("2");
    await expect(reportTile(report, "Unreadable")).toContainText("1");
    const unreadable = report.getByRole("region", { name: "Unreadable" });
    await expect(unreadable).toContainText("broken.epub");
    await expect(unreadable).toContainText("Corrupt or incomplete file");
    await capture(page, "reader-import-folder-report");
    await page.keyboard.press("Escape");
    await expect(report).toBeHidden();

    await tabToEither(page, pageFrame(page).getByRole("button", { name: "Import", exact: true }));
    await page.keyboard.press("Enter");
    const chooser = pageFrame(page).getByRole("dialog", { name: "Import" });
    await expect(chooser.getByRole("button", { name: /^Files/ })).toBeFocused();
    await capture(page, "reader-import-chooser");
    await importFolderWith(page, chooser.getByRole("button", { name: /^Folder/ }), folder);
    await expect(card).toContainText("0 added", { timeout: 30_000 });
    await expect(card).toContainText("2 already on Shelf");
    await runHostCommand(page, "View import report");
    report = importReport(page);
    await expect(report).toBeVisible();
    await expect(reportTile(report, "Added")).toContainText("0");
    await expect(reportTile(report, "Already on the Shelf")).toContainText("2");
    await page.keyboard.press("Escape");
    await expect(pageFrame(page).getByText("2 Documents", { exact: true })).toBeVisible();
  });

  test("Cancel a running folder Import by keyboard and keep what it added, after a reload too @wf:reader-import @sc:plugin.maibuk-reader.importFolder @sc:plugin.maibuk-reader.cancelImport @chromium-only", async ({
    page,
  }) => {
    const story = readFileSync(fixturePath(FB2), "utf8");
    const files: Record<string, Uint8Array> = {};
    for (let index = 0; index < 400; index += 1) {
      const copy = story.replace(/<book-title>([^<]*)</, `<book-title>$1 ${index}<`);
      files[`story-${String(index).padStart(3, "0")}.fb2`] = new TextEncoder().encode(
        `${copy}\n<!-- copy ${index} -->\n`
      );
    }
    const folder = libraryFolder(files);
    await useFolderInput(page);
    await page.goto("/");
    await openReader(page);
    await importFolderWith(
      page,
      pageFrame(page).getByRole("button", { name: "Import folder", exact: true }),
      folder
    );

    const card = importCard(page);
    await expect(card).toContainText("of 400 files", { timeout: 30_000 });
    await capture(page, "reader-import-running");
    await runHostCommand(page, "Cancel import");
    await expect(card).toContainText("Import cancelled", { timeout: 30_000 });

    const counts = (await card.textContent()) ?? "";
    const added = Number(/(\d+) added/.exec(counts)?.[1]);
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThan(400);
    await expect(pageFrame(page).getByText(`${added} Documents`, { exact: true })).toBeVisible();

    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await expect(pageFrame(page).getByText(`${added} Documents`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  });
});

test.describe("Reader Import collisions: a file with another Fingerprint waits in the report until the author chooses (#949)", () => {
  test("resolve a collision by keyboard: Apply waits for a choice, and Close, decide later keeps it @wf:reader-import-collisions @sc:plugin.maibuk-reader.importFolder @sc:plugin.maibuk-reader.viewImportReport @chromium-only", async ({
    page,
  }) => {
    const original = unzipSync(readFileSync(fixturePath(EPUB)));
    const rezipped = zipSync(
      Object.fromEntries(
        Object.entries(original).map(([name, data]) => [
          name,
          [data, { level: name === "mimetype" ? 0 : 6 }] as const,
        ])
      )
    );
    await useFolderInput(page);
    await page.goto("/");
    await openReader(page);
    await importFolderWith(
      page,
      pageFrame(page).getByRole("button", { name: "Import folder", exact: true }),
      libraryFolder({ [EPUB]: EPUB })
    );
    const card = importCard(page);
    await expect(card).toContainText("1 added", { timeout: 30_000 });
    await tabTo(page, card.getByRole("button", { name: "Dismiss" }), { max: 60 });
    await page.keyboard.press("Enter");

    await tabToEither(page, pageFrame(page).getByRole("button", { name: "Import", exact: true }));
    await page.keyboard.press("Enter");
    const chooser = pageFrame(page).getByRole("dialog", { name: "Import" });
    await expect(
      chooser.getByRole("checkbox", { name: /^Put a folder's Documents in a Collection/ })
    ).toBeChecked();
    await capture(page, "reader-import-chooser-collect");
    await importFolderWith(
      page,
      chooser.getByRole("button", { name: /^Folder/ }),
      libraryFolder({ "dune-second-edition.epub": rezipped })
    );
    await expect(card).toContainText("1 collision", { timeout: 30_000 });
    await expect(card.getByRole("button", { name: "Dismiss" })).toHaveCount(0);

    const report = await openImportReport(page);
    await expect(reportTile(report, "Collisions to resolve")).toContainText("1");
    await expect(report).toContainText("dune-second-edition.epub");
    await expect(report).toContainText("0 of 1");
    const apply = report.getByRole("button", { name: "Apply choices" });
    await tabTo(page, apply, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(report).toContainText("0 of 1");

    const row = report.getByRole("radiogroup", { name: /^Choice for / });
    await tabTo(page, row.getByRole("radio", { name: "Keep both" }), { max: 40 });
    await page.keyboard.press("ArrowRight");
    await expect(row.getByRole("radio", { name: "Replace", checked: true })).toBeVisible();
    await expect(report.getByRole("note")).toContainText("Replace drops");
    await capture(page, "reader-import-collisions");

    await tabTo(page, report.getByRole("button", { name: "Close, decide later" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(report).toBeHidden();
    const reopened = await openImportReport(page);
    await expect(
      reopened
        .getByRole("radiogroup", { name: /^Choice for / })
        .getByRole("radio", { name: "Replace", checked: true })
    ).toBeVisible();

    const wideSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(reopened.getByRole("button", { name: "Close, decide later" })).toBeVisible();
    await capture(page, "reader-import-collisions-narrow");
    if (wideSize !== null) await page.setViewportSize(wideSize);
    await expect(reopened.getByRole("button", { name: "Close, decide later" })).toBeVisible();

    const all = reopened.getByRole("radiogroup", { name: "Apply to all collisions" });
    await tabTo(page, all.getByRole("radio", { name: "Keep both" }), { max: 40 });
    await page.keyboard.press("Space");
    await expect(reopened).toContainText("1 of 1");
    await tabTo(page, reopened.getByRole("button", { name: "Apply choices" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(reopened.getByRole("radiogroup", { name: /^Choice for / })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(pageFrame(page).getByText("2 Documents", { exact: true })).toBeVisible();
  });
});
