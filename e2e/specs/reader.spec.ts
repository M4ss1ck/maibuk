// Reader, the Built-in Plugin that opens the author's own files (#653): the
// Shelf lists Documents it remembers, opening one hands the Frame to the
// Document's Reading Position, a Missing Document can be located again without
// losing that Position, and Remove forgets it. Since #944 the Shelf is the
// reader page's own Frame (`assets/ui/shelf.html`): opening a Document from the
// Shelf, and going Back to it, happens inside that one Frame, so the host URL
// stays `/plugin/maibuk-reader/reader` throughout. A file dropped from the file
// manager is the one way in no key reaches (#828), so that path goes through
// `support/file-drop.ts`, which sends the events a real drag sends. The file
// dialog is the E2E lane's File System Access double (`support/file-picker.ts`):
// a real `File` stands in for the browser's handle, so the grant persists in
// IndexedDB and the reload proves the Reading Position survives a restart.
// Tagged @sandbox because Reader is a Frame and a Worker plugin: the lane runs
// it on Chromium, WebKit, and Firefox.
//
// Every pick is made by a key press (the Shelf's "Import files" button, or the
// "Open file…" Command); the double only answers the dialog the browser would
// have shown. "Import files" shelves the pick in the background and leaves it
// closed, so Enter on its row opens it; "Open file…" opens it at once. Every
// Shelf action is a key press too: Enter on a row, the
// row's Document menu from Shift+F10, or a palette Command acting on the row
// the author last focused.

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

/** The fixtures Reader opens: a twelve-page PDF and a reflowable EPUB. */
const FIXTURES = [
  { name: PDF, path: "plugins/maibuk-reader/fixtures/twelve-pages.pdf", type: "application/pdf" },
  {
    name: EPUB,
    path: "plugins/maibuk-reader/fixtures/flowing.epub",
    type: "application/epub+zip",
  },
  { name: FB2, path: "plugins/maibuk-reader/fixtures/story.fb2", type: "application/xml" },
  // A real WOFF2 for the font import (#955): one of Reader's bundled Literata files.
  {
    name: FONT,
    path: "plugins/maibuk-reader/assets/ui/fonts/literata-latin-400-italic.woff2",
    type: "font/woff2",
  },
];

/** A committed Reader fixture, by file name. */
const fixturePath = (name: string) => resolve(REPO_ROOT, "plugins/maibuk-reader/fixtures", name);

/**
 * A folder named `Library` in a fresh temporary directory, for a folder Import
 * (#948): `files` maps each path inside it to the bytes or fixture it holds.
 */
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

/** The Shelf's Import card, a live status region inside the Frame. */
const importCard = (page: Page) => pageFrame(page).getByRole("status", { name: "Import progress" });

/** The Import report, a Dialog at desktop widths. */
const importReport = (page: Page) => pageFrame(page).getByRole("dialog", { name: "Import report" });

/**
 * Imports a folder: Enter on `button` (the empty Shelf's "Import folder", or
 * the chooser's Folder option) opens the folder dialog, which answers with `folder`.
 */
async function importFolderWith(page: Page, button: Locator, folder: string): Promise<void> {
  await tabTo(page, button, { max: 60 });
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(folder);
}

/** Opens the finished Import's report from its card by keyboard. */
async function openImportReport(page: Page): Promise<Locator> {
  await tabTo(page, importCard(page).getByRole("button", { name: "View report" }), { max: 60 });
  await page.keyboard.press("Enter");
  const report = importReport(page);
  await expect(report).toBeVisible();
  return report;
}

/** The report's count tile for `label`, e.g. "Added". */
const reportTile = (report: Locator, label: string) =>
  report.locator(".shelf-report__tile").filter({ hasText: new RegExp(`^\\d+${label}$`) });

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

/** A fixture as the file manager would hand it over: its own bytes, base64. */
function droppedFixture(name: string): DroppedFile {
  const fixture = FIXTURES.find((candidate) => candidate.name === name);
  if (fixture === undefined) throw new Error(`no fixture named ${name}`);
  return {
    name: fixture.name,
    type: fixture.type,
    base64: readFileSync(resolve(REPO_ROOT, fixture.path)).toString("base64"),
  };
}

/**
 * The reader page's one page Frame wrapper, the host element around the iframe.
 * It is also where the host's drop listener takes a file: the hook lives on the
 * page root, so a drop on the wrapper bubbles to it whether the Frame draws the
 * Shelf or an open Document.
 */
const pageFrameWrapper = (page: Page) => page.locator('[data-plugin-frame="page"]');

/** The Frame the reader page mounts: the Shelf, and the Document opened in it. */
const pageFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="page"] iframe');

/** The wrapper's iframe, as a host locator, for the keyboard helpers. */
const frameElement = (page: Page) => pageFrameWrapper(page).locator("iframe");

/**
 * The Shelf's own heading, drawn inside the Frame: "All Documents" on the Wide
 * toolbar, "Shelf" in the phone header (#945).
 */
const shelfHeading = (page: Page) =>
  pageFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 });

/** The Shelf row for a Document, by the title its cover and title line carry. */
const shelfRow = (page: Page, title: string) =>
  pageFrame(page).getByRole("gridcell", { name: new RegExp(title) });

/** The Document menu a Shelf row opens, inside the Frame. */
const documentMenu = (page: Page) =>
  pageFrame(page).getByRole("menu", { name: "Document actions" });

/** The Frame's own page indicator, e.g. "2 (4 of 12)". */
const pageIndicator = (page: Page) => pageFrame(page).locator("#page-indicator");

/** Opens Reader from the sidebar, waiting for the Frame's Shelf. */
async function openReader(page: Page): Promise<void> {
  await expect(navOption(page, "Reader")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Reader"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
}

/** Leaves the Plugin page for the Library, so the next mount starts fresh. */
async function goHome(page: Page): Promise<void> {
  // The Primary navigation is a roving-focus listbox: only its active option is
  // in the tab order, so move from wherever focus is to Books with the arrow.
  // The sidebar comes before the page, so walk back to it: Firefox's Tab does
  // not wrap from the page's last control to the document's start.
  await tabTo(page, navOption(page, "Reader"), { max: 60, backwards: true });
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Shelves a file from the empty Shelf: "Import files" opens the picker, and the
 * pick imports in the background. The Document is not opened; its row appears
 * on the Shelf, and the host URL stays on /reader.
 */
async function importFiles(page: Page, title: string = "twelve-pages"): Promise<void> {
  await tabTo(page, pageFrame(page).getByRole("button", { name: "Import files", exact: true }), {
    max: 60,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(shelfRow(page, title)).toBeVisible({ timeout: 30_000 });
}

/**
 * Shelves a file from a Shelf that already has rows: the toolbar's Import opens
 * the chooser with "Files" focused, and Enter picks. Like the empty Shelf's
 * button, the pick imports in the background and only its row appears.
 */
async function importFromToolbar(page: Page, title: string): Promise<void> {
  // The toolbar sits before the rows, so focus may have to walk back to it.
  await tabToEither(page, pageFrame(page).getByRole("button", { name: "Import", exact: true }));
  await page.keyboard.press("Enter");
  const chooser = pageFrame(page).getByRole("dialog", { name: "Import" });
  await expect(chooser.getByRole("button", { name: /^Files/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(shelfRow(page, title)).toBeVisible({ timeout: 30_000 });
}

/** Shelves a file from the empty Shelf, then opens its row: the old one-step pick. */
async function importAndOpen(page: Page, title: string = "twelve-pages"): Promise<void> {
  await importFiles(page, title);
  await openFromShelf(page, title);
}

/**
 * Opens a Document whose row is on the Shelf: Tab to the grid's one cell for
 * that title and Enter, which asks the Worker to open it inside the same Frame.
 * The URL never leaves /reader, so nothing else marks the switch.
 */
async function openFromShelf(page: Page, title: string = "twelve-pages"): Promise<void> {
  await tabTo(page, shelfRow(page, title), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
}

/** Tabs from the host into the Frame, so the reading keys reach it. */
async function focusDocument(page: Page): Promise<FrameLocator> {
  const frame = pageFrame(page);
  // The page indicator is a visually hidden live region (#950); text means a page drew.
  await expect(pageIndicator(page)).not.toBeEmpty({ timeout: 30_000 });
  await tabTo(page, frameElement(page), { max: 60 });
  return frame;
}

/** The reading view's top bar (#950), shown by M, Enter, or a center tap. */
const readingToolbar = (page: Page) =>
  pageFrame(page).getByRole("banner", { name: "Reading toolbar" });

/** Leaves the open Document for the Shelf with the top bar's Back to Shelf: Escape never does (#950). */
async function backToShelf(page: Page): Promise<void> {
  await focusDocument(page);
  await page.keyboard.press("m");
  await tabToEither(page, readingToolbar(page).getByRole("button", { name: "Back to Shelf" }));
  await page.keyboard.press("Enter");
}

/** Opens More reading options from the bars; Escape twice closes it and the bars. */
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

/** The zoom level the reading menu's Zoom in row shows. */
async function zoomReadout(page: Page): Promise<string> {
  const menu = await openReadingMenu(page);
  const text = (await menu.getByRole("menuitem", { name: /Zoom in/ }).textContent()) ?? "";
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  return text;
}

/** Pages forward `count` times inside the Frame. */
async function pageForward(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await page.keyboard.press("ArrowRight");
}

/**
 * Opens the palette with F1 and runs the Command named `label`. The palette's
 * field takes focus a beat after the dialog draws, so this waits for it before
 * typing: a key that lands before the field does would be typed nowhere and the
 * query would arrive with its head missing under load.
 */
async function runPalette(page: Page, label: string): Promise<void> {
  await page.keyboard.press("F1");
  const dialog = paletteDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await selectPaletteCommand(page, dialog, label);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

/**
 * Runs a palette Command from the host. The Frame keeps keyboard focus while it
 * is mounted, so focus leaves it first or F1 would open nothing.
 */
async function runHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await runPalette(page, label);
}

/** Opens the focused row's Document menu with Shift+F10 and returns it. */
async function openRowMenu(page: Page): Promise<Locator> {
  await page.keyboard.press("Shift+F10");
  const menu = documentMenu(page);
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * The wide grid card's layout at one cover size, measured in the browser:
 * the cover box is the cover's own width at 2:3, the format badge sits inside
 * it, the progress bar spans the card, the title starts below the cover, and
 * the meta line stays on one line. jsdom cannot lay these out.
 */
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
  // One line of `--type-small-line` (18 px in tokens.css).
  expect(meta.height).toBeLessThanOrEqual(18);
}

test.use({
  plugins: ["maibuk-reader"],
  // A seeded Built-in approval starts disabled; Reader needs to be enabled. Its
  // grants are what first sight pre-grants (`approveBuiltInCopy`): every
  // declared Plugin Permission, required and optional (#961).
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

    // "Import files" shelves the PDF in the background; Enter on its row opens
    // it inside the same Frame, and the host URL stays on /reader.
    await importAndOpen(page);
    const frame = await focusDocument(page);
    await expect(pageIndicator(page)).toContainText("1 of 12");

    // Arrow keys page inside the Frame; the Command does the same from the
    // host's keyboard, and both leave the indicator on the same page.
    await pageForward(page, 1);
    await expect(pageIndicator(page)).toContainText("2 of 12");
    await runHostCommand(page, "Next page");
    await expect(pageIndicator(page)).toContainText("3 of 12");
    await runHostCommand(page, "Previous page");
    await expect(pageIndicator(page)).toContainText("2 of 12");
    // The host palette hands focus back to the host, so re-enter the Frame
    // before the arrow keys page inside it.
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

    // The zoom Commands are keyboard-reachable through the palette even
    // though Reader ships them unbound; the Frame's own zoom readout moves.
    const before = await zoomReadout(page);
    await runHostCommand(page, "Zoom in");
    await expect.poll(() => zoomReadout(page)).not.toBe(before);
    await runHostCommand(page, "Zoom out");
    await runHostCommand(page, "Fit width");
    await runHostCommand(page, "Fit page");

    // Back to Shelf returns to the Shelf inside the same Frame, still on
    // /reader, with the Reading Position drawn on the row.
    await runHostCommand(page, "Back to Shelf");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfHeading(page)).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");
    await capture(page, "reader-shelf-filled");

    // A reload at /reader draws the Shelf again; reopening its row opens the
    // Document in the Frame at page 4.
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page);
    await expect(pageIndicator(page)).toContainText("4 of 12", { timeout: 30_000 });

    // Last page and first page round-trip the same Position from the host.
    await focusDocument(page);
    await runHostCommand(page, "Last page");
    await expect(pageIndicator(page)).toContainText("12 of 12");
    await runHostCommand(page, "First page");
    await expect(pageIndicator(page)).toContainText("1 of 12");

    // Continuous scroll stacks every page; the Command and the reading menu agree.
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

    // "Open file…" from the palette shelves the EPUB and opens it in the
    // reader page's Frame; the host URL never leaves /reader.
    await chooseNextFile(page, EPUB);
    await runHostCommand(page, "Open file…");

    const frame = await focusDocument(page);
    await expect(frame.getByRole("heading", { name: "One" })).toBeVisible({ timeout: 30_000 });
    await pageForward(page, 2);

    // The spot is whichever of the two chapters' text is on screen; the
    // indicator says where in its section the page sits.
    const spot = await pageIndicator(page).textContent();
    const visible = frame.getByText(
      /The spice must flow across Arrakis\.|The journey continues past the desert\./
    );
    await expect(visible).toBeVisible();
    await capture(page, "reader-flowing-view");

    // Back to Shelf returns to the Shelf inside the same Frame, still on /reader.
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

    // Contents is the EPUB's nav (One, Two). It opens by the Command, so it
    // runs before the search and no palette step follows the capture.
    await focusDocument(page);
    await runHostCommand(page, "Toggle contents");
    await expect(frame.getByRole("tree").getByText("One", { exact: true })).toBeVisible();
    await capture(page, "reader-contents");
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("tree")).toBeHidden();

    // Search runs inside the Frame: Ctrl+F opens the bar with focus in its
    // input, the query types there, and Enter runs it. The status reads
    // "1 of N" once the first match is shown.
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

    // A Document opens with nothing but the page and the status bar.
    const status = frame.getByRole("status", { name: "Reading status" });
    await expect(status).toContainText("p. 1 of 12");
    await expect(readingToolbar(page)).toBeHidden();
    await capture(page, "reader-reading-no-chrome");

    // M and Enter show the bars; Escape hides them and never leaves.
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

    // The scrubber moves the Reading Position by keys and by a pointer.
    const slider = controls.getByRole("slider", { name: "Position in Document" });
    await tabToEither(page, slider);
    await page.keyboard.press("End");
    await expect(pageIndicator(page)).toContainText("(12 of 12)");
    await page.keyboard.press("Home");
    await expect(pageIndicator(page)).toContainText("(1 of 12)");
    await page.keyboard.press("ArrowRight");
    await expect(pageIndicator(page)).toContainText("(2 of 12)");
    await page.keyboard.press("Home");

    // The chapter Commands jump between the outline's chapters.
    await runHostCommand(page, "Next chapter");
    await expect(pageIndicator(page)).not.toContainText("(1 of 12)");
    const chapterTwo = await pageIndicator(page).textContent();
    await runHostCommand(page, "Next chapter");
    await expect(pageIndicator(page)).not.toHaveText(chapterTwo ?? "");
    await runHostCommand(page, "Previous chapter");
    await expect(pageIndicator(page)).toHaveText(chapterTwo ?? "");

    // Hover reveal and dragging the scrubber are pointer paths: the Frame tests
    // cover them (plugins/maibuk-reader/frame.test.ts), as the keyboard contract asks.
    await focusDocument(page);
    if (await readingToolbar(page).isVisible()) await page.keyboard.press("Escape");
    await expect(readingToolbar(page)).toBeHidden();

    // The status bar switches off for every Document and stays off after a reload.
    await runHostCommand(page, "Status bar");
    await expect(status).toBeHidden();
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page);
    await focusDocument(page);
    await expect(status).toBeHidden();
    const menu = await openReadingMenu(page);
    // Status bar sits just above Document stats (#964), near the menu's end.
    await page.keyboard.press("End");
    const statusRow = menu.getByRole("menuitemcheckbox", { name: "Status bar" });
    await pressUntilFocused(page, "ArrowUp", statusRow, { max: 3 });
    await page.keyboard.press("Enter");
    await expect(status).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    // Full screen covers Maibuk's sidebar; Escape with the bars hidden leaves it.
    await focusDocument(page);
    await page.keyboard.press("f");
    await expect(pageFrameWrapper(page)).toHaveAttribute("data-fullscreen", "true");
    const viewport = page.viewportSize();
    const filled = await pageFrameWrapper(page).boundingBox();
    expect(filled?.x).toBe(0);
    // Firefox takes the browser's own full screen, wider than the viewport.
    expect(filled?.width ?? 0).toBeGreaterThanOrEqual(viewport?.width ?? Number.POSITIVE_INFINITY);
    // In full screen, Escape still closes the top layer first: the bars hide,
    // the screen stays filled, and the next Escape leaves full screen.
    await page.keyboard.press("m");
    await expect(readingToolbar(page)).toBeVisible();
    await capture(page, "reader-reading-full-screen");
    await page.keyboard.press("Escape");
    if (test.info().project.name === "firefox") {
      // Firefox keeps Escape for leaving its own full screen; a page cannot
      // claim it. The Document stays open.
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
    // A speed needs a minute of counted reading (#963), so this one reads for real.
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

    // The row's Document menu sums it up (#1001): author, format, and file
    // size, the progress bar, and the same estimate as time left in the book.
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

    // The Command opens the picker over a preview of the page's zones, with
    // focus on the checked layout.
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

    // The choice is remembered after a reload.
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

    // Font… opens the picker on the Publisher font; the arrows pick Literata.
    await runHostCommand(page, "Font…");
    await expect(picker()).toBeVisible();
    await expect(picker().getByRole("radio", { name: /Publisher font/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(picker().getByRole("radio", { name: /Literata/ })).toBeChecked();
    await capture(page, "reader-font-picker");

    // Esc goes back to Text settings, whose Font row names the pick.
    await page.keyboard.press("Escape");
    await expect(sheet().getByRole("button", { name: "Font, Literata" })).toBeFocused();
    await capture(page, "reader-font-row");
    await page.keyboard.press("Escape");
    await expect(sheet()).toBeHidden();

    // Import font file… picks a WOFF2, lists it under Your fonts, and reads in it.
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
    // The list takes focus once it draws; Enter before then reaches nothing.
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

    // Find's current match is the keyboard's selection: Shift+F10 opens the
    // menu over it with focus on the first swatch, and Enter paints it.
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

    // The palette's Add note to selection opens the note editor on that Highlight.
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
    // The host's Word Lookup fetches Wiktionary; the Frame never does.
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
    // The same Commands run from the palette.
    await runHostCommand(page, "Send Highlights to Note");
    await expect(
      page.getByRole("status").filter({ hasText: "Highlights sent to a new Note." })
    ).toBeVisible();

    // No save picker here: the web File Saver hands the file to a download.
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

    // Page 1's text layer holds its number: Find selects it, Shift+F10 opens the menu.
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

    // A zoom step and Continuous scroll redraw the pages; the Highlight comes back.
    await page.keyboard.press("Escape");
    await capture(page, "reader-pdf-highlight");
    await page.keyboard.press("=");
    await expect(marks).toHaveText(["1"]);
    await runHostCommand(page, "Continuous scroll");
    await expect(frame.locator(".pdf-page:not([hidden])")).toHaveCount(12);
    await expect(frame.locator('.pdf-page[data-page="0"] mark.reader-hl')).toHaveText(["1"]);

    // Found again, the menu's stretch is the Highlight: its note editor's Delete removes it.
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
    // The rule wins over the text settings' own important line height.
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

    // Text settings counts the rules on its Custom Style row.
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
    // Two rows share the grid's one tab stop: Home, then the arrows, reach a title.
    const openRow = async (title: string) => {
      await tabTo(page, pageFrame(page).locator('[role="gridcell"][tabindex="0"]'), { max: 60 });
      await page.keyboard.press("Home");
      await pressUntilFocused(page, "ArrowRight", shelfRow(page, title));
      await page.keyboard.press("Enter");
      return focusDocument(page);
    };

    frame = await openRow("Dune");

    // A default change: Larger text, for All Documents.
    await runHostCommand(page, "Text settings");
    await expect(sheet()).toBeVisible();
    await expect(
      sheet().getByText("Every Document without its own settings follows these.")
    ).toBeVisible();
    await tabTo(page, sheet().getByRole("button", { name: "Larger text" }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(sheet().getByText("22 px", { exact: true })).toBeVisible();
    await capture(page, "reader-text-settings-all");

    // Dune gets its own settings: Justify, for This Document only.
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

    // Another Document follows the defaults, not Dune's override.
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

    // Dune's override survives a reload, and Reset returns it to All Documents.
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

    // A Narrow Frame draws the same rows in a sheet.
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

    // The Command opens the sheet; the arrow keys walk the four Reading Themes.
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

    // The choice is remembered after a reload.
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await openFromShelf(page, "Dune");
    await focusDocument(page);
    await expect(root).toHaveAttribute("data-reading-theme", "black");

    // E-ink Mode offers Light and Black only.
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
    // Maibuk follows the system (the default), here Dark; the Reading Theme
    // stays Light. Emulate after the load: Firefox drops a scheme emulated
    // on the fixture's blank page when it navigates.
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
    // The status bar belongs to the page, so it keeps the Reading Theme.
    await expect(frame.locator(".reading-status")).toHaveCSS("background-color", readingPage);
    await capture(page, "reader-theme-light-on-maibuk-dark-menu");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  });

  test("Maibuk Dark draws the Contents, Bookmarks and Highlights panel and the search bar over a Light Reading Theme page @wf:reader-reading-themes @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    // Maibuk follows the system (the default), here Dark; the Reading Theme
    // stays Light. Emulate after the load: Firefox drops a scheme emulated
    // on the fixture's blank page when it navigates.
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
    // The host writes Maibuk Dark's tokens into the Frame after it opens; wait
    // for them so the comparison below is against Dark, not the first paint.
    await expect
      .poll(() => resolve("var(--maibuk-color-foreground)", "color"))
      .not.toBe(readingInk);
    const maibukForeground = await resolve("var(--maibuk-color-foreground)", "color");

    // The panel is Maibuk's card: its title, Contents rows, and Bookmark rows
    // draw in Maibuk's ink, never the Light page's dark ink.
    await runHostCommand(page, "Toggle contents");
    const panel = frame.locator("#contents");
    const row = frame.getByRole("treeitem").first();
    await expect(row).toBeVisible();
    await capture(page, "reader-theme-light-on-maibuk-dark-contents");
    // capture leaves the scheme Light; the checks below are against Dark.
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(row).toHaveCSS("color", maibukForeground);
    // The Narrow sheet's title inherits this ink.
    await expect(panel).toHaveCSS("color", maibukForeground);
    await focusDocument(page);
    await page.keyboard.press("Escape");
    await expect(frame.getByRole("tree")).toBeHidden();

    // The ribbon sits on the page, so it takes the Reading Theme's ink.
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

    // The search bar is Maibuk's card too.
    await page.keyboard.press("ControlOrMeta+f");
    await expect(frame.getByRole("searchbox")).toBeFocused();
    await expect(frame.locator("#search-bar")).toHaveCSS("color", maibukForeground);
    await page.keyboard.press("Escape");
  });

  test.describe("a phone @touch @wf:reader-tap-zones", () => {
    test("turns pages by tapping zones, and the picker's Sheet changes the layout", async ({
      page,
    }) => {
      // A phone has no sidebar: Reader's page opens by its route.
      await page.goto("/plugin/maibuk-reader/reader");
      await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
      await importAndOpen(page);
      const frame = await focusDocument(page);
      const viewer = frame.locator("#viewer");
      const box = await viewer.boundingBox();
      const width = box?.width ?? 400;
      const height = box?.height ?? 800;

      // Sides (the default): the right column turns forward, the left goes back.
      await viewer.tap({ position: { x: width * 0.9, y: height / 2 } });
      await expect(pageIndicator(page)).toContainText("(2 of 12)");
      await viewer.tap({ position: { x: width * 0.1, y: height / 2 } });
      await expect(pageIndicator(page)).toContainText("(1 of 12)");

      // The center opens the bars; More reading options opens the picker's Sheet.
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

      // Up/down: the bottom band turns forward, the top band goes back.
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

    // The device can no longer read the file: the next mount marks the row.
    await setFileMissing(page, PDF, true);
    await goHome(page);
    await openReader(page);
    await expect(
      shelfRow(page, "twelve-pages").getByText("Missing", { exact: true })
    ).toBeVisible();
    await capture(page, "reader-missing-document");

    // The palette's "Locate" acts on the row the author selected: the same
    // bytes match its Fingerprint and reattach the Document, Position kept.
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    await setFileMissing(page, PDF, false);
    await chooseNextFile(page, PDF);
    await runHostCommand(page, "Locate");
    await expect(pageFrame(page).getByText("Missing", { exact: true })).toHaveCount(0);
    await expect(shelfRow(page, "twelve-pages")).toContainText("p. 4 of 12");

    // The row's own Document menu locates it again, by keyboard: Shift+F10
    // offers Locate first on a Missing row, and Enter takes it.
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

    // Reopening lands on page 4, and Back returns focus to the row that opened it.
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
    // Before any Reading Session the heatmap is empty and says how stats start.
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

    // Shift+F10 opens the row's Document menu; Remove from Shelf… asks first,
    // and the confirmation states the real counts it would delete.
    await tabTo(page, shelfRow(page, "twelve-pages"), { max: 60 });
    const menu = await openRowMenu(page);
    await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeFocused();
    await capture(page, "reader-document-menu");
    // Document stats sits under Open (#964); Remove from Shelf… is next.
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

    // The palette's "Remove from Shelf…" Command removes the selected row the
    // same way, so a re-picked file goes through the confirmation again.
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
    // Two Documents on the Shelf: the PDF from the empty state, then the EPUB
    // from the toolbar's Import.
    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await chooseNextFile(page, EPUB);
    // Import reads the EPUB's own title, so the row says "Dune" from the start (#949).
    await importFromToolbar(page, "Dune");
    await openFromShelf(page, "Dune");
    await backToShelf(page);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await expect(frame.getByText("2 Documents", { exact: true })).toBeVisible();
    // Opened once, so neither Document is new any more.
    await expect(frame.getByText("New", { exact: true })).toHaveCount(0);
    await expectGridCard(page, "Dune", 128);
    await capture(page, "reader-shelf-grid-medium");

    // Cover size: one Tab stop after the view switch; the arrows walk S, M, L.
    const sizes = frame.getByRole("radiogroup", { name: "Cover size" });
    // Back from the EPUB, focus is on its row, after the toolbar: walk either way.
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

    // View: the Shelf view radio group is one Tab stop; ArrowRight picks List,
    // then Compact, and ArrowLeft comes back to List.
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

    // Sort: the Sort popover's radio list, by keyboard, to Title (A to Z).
    // Sort and Filters sit before the view switch, so Shift+Tab walks back.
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

    // Filter: the Filters popover's PDF chip leaves the PDF alone, with its chip.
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

    // Search: / focuses the field from the grid, typing filters, Escape clears
    // it and hands focus back to the row it came from.
    await tabTo(page, shelfRow(page, "Dune"), { max: 60 });
    await page.keyboard.press("/");
    const search = frame.getByRole("searchbox", { name: "Search the Shelf" });
    await expect(search).toBeFocused();
    await page.keyboard.type("twelve");
    await expect(titles).toHaveText(["twelve-pages"]);
    await capture(page, "reader-shelf-search");
    // A search nothing matches says so in place of the rows.
    await page.keyboard.type("zz");
    await expect(frame.getByRole("heading", { name: "No Documents match" })).toBeVisible();
    await capture(page, "reader-shelf-no-match");
    await page.keyboard.press("Escape");
    await expect(search).toHaveValue("");
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);
    await expect(shelfRow(page, "Dune")).toBeFocused();
    // Ctrl or Cmd+F, Find in Document's shortcut, searches the Shelf here.
    await page.keyboard.press("ControlOrMeta+f");
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(shelfRow(page, "Dune")).toBeFocused();

    // Remembered: a reload draws the same List view and Title sort.
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await expect(views.getByRole("radio", { name: "List" })).toBeChecked();
    await expect(frame.getByRole("button", { name: "Sort by: Title" })).toBeVisible();
    await expect(titles).toHaveText(["Dune", "twelve-pages"]);
  });

  test("make a Collection, file a Document from its menu, filter the Shelf to it from the rail, reload, rename it, and delete it @wf:reader-collections @sc:plugin.maibuk-reader.newCollection @sc:plugin.maibuk-reader.renameCollection @sc:plugin.maibuk-reader.deleteCollection @sandbox", async ({
    page,
  }) => {
    // The rail is drawn once the Frame is at least 960 px wide.
    await page.setViewportSize({ width: 1600, height: 900 });
    const frame = pageFrame(page);
    await page.goto("/");
    await openReader(page);
    await importAndOpen(page);
    await backToShelf(page);
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await chooseNextFile(page, EPUB);
    // Import reads the EPUB's own title, so the row says "Dune" from the start (#949).
    await importFromToolbar(page, "Dune");
    await openFromShelf(page, "Dune");
    await backToShelf(page);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    const rail = frame.getByRole("complementary", { name: "Collections" });
    await expect(rail).toBeVisible();

    // New Collection, from the palette.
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

    // File Dune from its Document menu; the check box keeps the menu open.
    await tabTo(page, shelfRow(page, "Dune"), { max: 60 });
    const menu = await openRowMenu(page);
    const box = menu.getByRole("menuitemcheckbox", { name: /^Research/ });
    await pressUntilFocused(page, "ArrowDown", box, { max: 10 });
    await page.keyboard.press("Space");
    await expect(box).toHaveAttribute("aria-checked", "true");
    await capture(page, "reader-collection-menu");
    await page.keyboard.press("Escape");
    await expect(rail.getByRole("button", { name: /^Research\s*1$/ })).toBeVisible();

    // Filter to it from the rail.
    const filed = rail.getByRole("button", { name: /^Research\s*1$/ });
    await tabTo(page, filed, { max: 60, backwards: true });
    await page.keyboard.press("Enter");
    await expect(filed).toHaveAttribute("aria-current", "true");
    await expect(frame.getByRole("heading", { level: 1, name: "Research" })).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await capture(page, "reader-collection-rail");

    // Remembered across a reload.
    await page.reload();
    await expect(frame.getByRole("heading", { level: 1, name: "Research" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(shelfRow(page, "twelve-pages")).toHaveCount(0);

    // Rename Collection acts on the filtered one.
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

    // Delete Collection too, and every Document comes back.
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

    // A drop on the reader page's Frame wrapper shelves the Document and opens
    // it inside that same Frame. Unlike "Import files", a drop still opens it.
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

    // A drop on the same open-document Frame switches to the PDF.
    await dropFiles(pageFrameWrapper(page), [droppedFixture(PDF)]);
    await expect(pageIndicator(page)).toContainText("of 12", { timeout: 30_000 });
    await capture(page, "reader-drop-pdf");

    // Back to Shelf leaves the Document for the Shelf inside the same Frame,
    // which lists both Documents.
    await backToShelf(page);
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(shelfRow(page, "Dune")).toBeVisible();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await capture(page, "reader-shelf-dropped");
  });

  test("on a phone, the Shelf draws the phone grid and a tap on More opens the Document menu as a sheet @wf:reader-remove @touch", async ({
    page,
  }) => {
    // The background Import and the open through the More menu outrun the 30s default.
    test.setTimeout(60_000);
    await page.goto("/plugin/maibuk-reader/reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await capture(page, "reader-shelf-empty-phone");
    await pageFrame(page).getByRole("button", { name: "Import files" }).tap();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible({ timeout: 30_000 });
    // Touch opens a row through its More menu's Open.
    await pageFrame(page).getByRole("button", { name: "More for twelve-pages" }).tap();
    await documentMenu(page).getByRole("menuitem", { name: "Open", exact: true }).tap();
    await expect(pageIndicator(page)).not.toBeEmpty({ timeout: 30_000 });
    await capture(page, "reader-reading-no-chrome-phone");
    // A tap in the page's center brings up the bars (#950); Back to Shelf is in the top bar.
    await pageFrame(page).locator("#viewer").tap();
    await expect(readingToolbar(page)).toBeVisible();
    await capture(page, "reader-reading-menu-phone");
    await readingToolbar(page).getByRole("button", { name: "Back to Shelf" }).tap();
    await expect(shelfRow(page, "twelve-pages")).toBeVisible();
    await capture(page, "reader-shelf-phone");

    // The phone header's View, sort and filter button opens the options sheet.
    await pageFrame(page).getByRole("button", { name: "View, sort and filter" }).tap();
    const sheet = pageFrame(page).getByRole("dialog", { name: "View and filters" });
    await expect(sheet).toBeVisible();
    await capture(page, "reader-shelf-options-phone");
    await sheet.getByRole("button", { name: "Done", exact: true }).tap();
    await expect(sheet).toBeHidden();

    // Its search button swaps the header for the search field.
    await pageFrame(page).getByRole("button", { name: "Search the Shelf" }).tap();
    const phoneSearch = pageFrame(page).getByRole("searchbox", { name: "Search the Shelf" });
    await expect(phoneSearch).toBeFocused();
    await page.keyboard.type("twelve");
    await capture(page, "reader-shelf-search-phone");
    await pageFrame(page).getByRole("button", { name: "Close search" }).tap();
    await expect(phoneSearch).toHaveCount(0);

    // Touch reaches the Document menu through the row's More button.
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

// The background Import (#948): picked files or a whole folder land on the
// Shelf while the author keeps reading, the card counts them, Cancel keeps what
// was added, and the report names every file. Every rule behind the counts
// (Fingerprint skip, relink, duplicates, the sort) is proven in Reader's Vitest
// suite (import.test.ts); these specs prove the flows in a real browser.
test.describe("Reader Import", () => {
  test("import two picked files, read the report by keyboard, and open its Details @wf:reader-import @sc:plugin.maibuk-reader.importFiles @sc:plugin.maibuk-reader.viewImportReport @sandbox", async ({
    page,
  }) => {
    await page.goto("/");
    await openReader(page);
    // The palette's "Import files…" Command runs the same pick as the empty
    // Shelf's button, which the other Reader specs press.
    await chooseNextFiles(page, [PDF, FB2]);
    await runHostCommand(page, "Import files…");

    // Both Documents land on the Shelf; neither opens.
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

    // Enter on a Details summary opens its list, as a browser's native
    // <details> does; the jsdom suite cannot press it for real.
    // Added is the first of the three Details lists.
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

    // Escape closes the report and returns focus to the card's View report.
    await page.keyboard.press("Escape");
    await expect(report).toBeHidden();
    await expect(card.getByRole("button", { name: "View report" })).toBeFocused();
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

    // The toolbar's Import opens the chooser; its Folder option imports the
    // same folder again, which finds every Document already on the Shelf.
    await tabToEither(page, pageFrame(page).getByRole("button", { name: "Import", exact: true }));
    await page.keyboard.press("Enter");
    const chooser = pageFrame(page).getByRole("dialog", { name: "Import" });
    await expect(chooser.getByRole("button", { name: /^Files/ })).toBeFocused();
    await capture(page, "reader-import-chooser");
    await importFolderWith(page, chooser.getByRole("button", { name: /^Folder/ }), folder);
    await expect(card).toContainText("0 added", { timeout: 30_000 });
    await expect(card).toContainText("2 already on Shelf");
    // The palette's "View import report" Command opens the same report.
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
    // Enough distinct Documents that the Import is still running when Cancel
    // lands: each copy differs by a trailing comment, so none is a duplicate.
    const story = readFileSync(fixturePath(FB2), "utf8");
    const files: Record<string, Uint8Array> = {};
    for (let index = 0; index < 400; index += 1) {
      // Each copy names its own title: copies sharing one would be collisions (#949).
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
    // The palette's "Cancel import" Command; the card's own Cancel button is
    // pressed by keyboard in Reader's Frame suite (frame/shelf.test.tsx).
    await runHostCommand(page, "Cancel import");
    await expect(card).toContainText("Import cancelled", { timeout: 30_000 });

    const counts = (await card.textContent()) ?? "";
    const added = Number(/(\d+) added/.exec(counts)?.[1]);
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThan(400);
    await expect(pageFrame(page).getByText(`${added} Documents`, { exact: true })).toBeVisible();

    // What Cancel kept is stored: a reload draws the same Shelf.
    await page.reload();
    await expect(shelfHeading(page)).toBeVisible({ timeout: 60_000 });
    await expect(pageFrame(page).getByText(`${added} Documents`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  });
});

// Import collisions (#949): a file with a Shelf Document's title and author but
// another Fingerprint waits in the report until the author chooses. The Keep
// both, Replace, and Skip rules are proven in Reader's Vitest suite
// (import.test.ts); this spec proves the report's keyboard flow in a browser.
test.describe("Reader Import collisions", () => {
  test("resolve a collision by keyboard: Apply waits for a choice, and Close, decide later keeps it @wf:reader-import-collisions @sc:plugin.maibuk-reader.importFolder @sc:plugin.maibuk-reader.viewImportReport @chromium-only", async ({
    page,
  }) => {
    // The same EPUB, its entries deflated: the same title and author, other bytes.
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
    // Undecided collisions keep the card: it offers View report, never Dismiss.
    await expect(card.getByRole("button", { name: "Dismiss" })).toHaveCount(0);

    const report = await openImportReport(page);
    await expect(reportTile(report, "Collisions to resolve")).toContainText("1");
    await expect(report).toContainText("dune-second-edition.epub");
    await expect(report).toContainText("0 of 1");
    const apply = report.getByRole("button", { name: "Apply choices" });
    await tabTo(page, apply, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(report).toContainText("0 of 1");

    // The row's radio group: its first option holds the tab stop; an arrow chooses.
    const row = report.getByRole("radiogroup", { name: /^Choice for / });
    await tabTo(page, row.getByRole("radio", { name: "Keep both" }), { max: 40 });
    await page.keyboard.press("ArrowRight");
    await expect(row.getByRole("radio", { name: "Replace", checked: true })).toBeVisible();
    await expect(report.getByRole("note")).toContainText("Replace drops");
    await capture(page, "reader-import-collisions");

    // Close, decide later; View report brings back the same choice.
    await tabTo(page, report.getByRole("button", { name: "Close, decide later" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(report).toBeHidden();
    const reopened = await openImportReport(page);
    await expect(
      reopened
        .getByRole("radiogroup", { name: /^Choice for / })
        .getByRole("radio", { name: "Replace", checked: true })
    ).toBeVisible();

    // Narrow draws the same report as a full-height sheet.
    const wideSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(reopened.getByRole("button", { name: "Close, decide later" })).toBeVisible();
    await capture(page, "reader-import-collisions-narrow");
    if (wideSize !== null) await page.setViewportSize(wideSize);
    await expect(reopened.getByRole("button", { name: "Close, decide later" })).toBeVisible();

    // Apply to all: Keep both, then Apply adds the second edition as its own Document.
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
