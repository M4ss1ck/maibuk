import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chooseNextFile, installFilePicker } from "../support/file-picker";
import { expect, test } from "../support/test";
import {
  armHostCommand,
  benchOut,
  documentFrame,
  focusDocument,
  goHome,
  heapAfterGc,
  openReader,
  pageIndicator,
  runHostCommand,
  timedWindow,
  timeTurnInFrame,
} from "./support";

const PDF = "large-document.pdf";
const EPUB = "large-book.epub";
const TURNS = 20;
const LEAVE_SETTLE_MS = 30_000;

const PDF_PAGES = 96;
const PDF_HITS = 4;
const EPUB_HITS = 3;

const LONG_TASK_OBSERVER = `
  if (window.top === window && !window.__readerLongTasks) {
    window.__readerLongTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__readerLongTasks.push({
          startMs: entry.startTime,
          durationMs: entry.duration,
          attribution: entry.attribution.map((item) => ({
            containerType: item.containerType,
            containerId: item.containerId,
            containerName: item.containerName,
          })),
        });
      }
    }).observe({ type: "longtask", buffered: true });
  }
`;

test.use({
  plugins: ["maibuk-reader"],
  pluginApprovals: [{ pluginId: "maibuk-reader", granted: ["files:pick", "clipboard"] }],
  builtInPlugins: [{ id: "maibuk-reader" }],
});

test.beforeEach(async ({ page }) => {
  const pdfPath = process.env.READER_BENCH_PDF;
  const epubPath = process.env.READER_BENCH_EPUB;
  if (!pdfPath || !epubPath) throw new Error("READER_BENCH_PDF and READER_BENCH_EPUB are required");
  await installFilePicker(page, [
    { name: PDF, path: pdfPath, type: "application/pdf", served: true },
    { name: EPUB, path: epubPath, type: "application/epub+zip", served: true },
  ]);
  await page.addInitScript(LONG_TASK_OBSERVER);
});

test("open, turn 20 pages, search, leave, and settle the heap: PDF and EPUB", async ({ page }) => {
  const windows: { name: string; startMs: number; endMs: number }[] = [];
  const turnMs = { pdf: [] as number[], epub: [] as number[] };
  const firstPageMs: Record<string, number> = {};
  const searchMs: Record<string, number> = {};

  await page.goto("/");
  await expect(page.getByRole("listbox", { name: "Primary navigation" })).toBeVisible({
    timeout: 60_000,
  });
  const baselineHeapBytes = await heapAfterGc(page);
  await openReader(page);

  await armHostCommand(page, "Open file…");
  const pdfOpen = await timedWindow(page, windows, "open PDF", async () => {
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await focusDocument(page);
    await expect(pageIndicator(page)).toContainText(`1 of ${PDF_PAGES}`, { timeout: 120_000 });
  });
  firstPageMs.pdf = pdfOpen.durationMs;
  const iframes = await page.evaluate(() =>
    [...document.querySelectorAll("iframe")].map((frame) => ({
      title: frame.getAttribute("title"),
      ariaHidden: frame.getAttribute("aria-hidden"),
      sandbox: frame.getAttribute("sandbox"),
    }))
  );

  await timedWindow(page, windows, "turn 20 pages, PDF", async () => {
    for (let turn = 0; turn < TURNS; turn++) {
      turnMs.pdf.push((await timeTurnInFrame(page)).settledMs);
    }
  });

  const pdfSearch = await timedWindow(page, windows, "search PDF", async () => {
    await runHostCommand(page, "Find in Document");
    const search = documentFrame(page).getByRole("searchbox");
    await expect(search).toBeVisible();
    await search.fill("wanderlust");
    await search.press("Enter");
    await expect(documentFrame(page).locator("#search-status")).toHaveText(
      new RegExp(`^1 of ${PDF_HITS}$`),
      { timeout: 120_000 }
    );
  });
  searchMs.pdf = pdfSearch.durationMs;
  await page.keyboard.press("Escape");

  await runHostCommand(page, "Back to Shelf");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await chooseNextFile(page, EPUB);
  await armHostCommand(page, "Open file…");
  const epubOpen = await timedWindow(page, windows, "open EPUB", async () => {
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await focusDocument(page);
    await expect(pageIndicator(page)).toBeVisible({ timeout: 120_000 });
  });
  firstPageMs.epub = epubOpen.durationMs;

  await timedWindow(page, windows, "turn 20 pages, EPUB", async () => {
    for (let turn = 0; turn < TURNS; turn++) {
      turnMs.epub.push((await timeTurnInFrame(page)).settledMs);
    }
  });

  const epubSearch = await timedWindow(page, windows, "search EPUB", async () => {
    await runHostCommand(page, "Find in Document");
    const search = documentFrame(page).getByRole("searchbox");
    await expect(search).toBeVisible();
    await search.fill("wanderlust");
    await search.press("Enter");
    await expect(documentFrame(page).locator("#search-status")).toHaveText(
      new RegExp(`^1 of ${EPUB_HITS}$`),
      { timeout: 120_000 }
    );
  });
  searchMs.epub = epubSearch.durationMs;
  await page.keyboard.press("Escape");

  await runHostCommand(page, "Back to Shelf");
  await goHome(page);
  await page.waitForTimeout(LEAVE_SETTLE_MS);
  const afterLeaveHeapBytes = await heapAfterGc(page);

  const longTasks = await page.evaluate(
    () => (window as unknown as { __readerLongTasks?: unknown[] }).__readerLongTasks ?? []
  );

  writeFileSync(
    resolve(benchOut(), "document.json"),
    `${JSON.stringify(
      {
        iframes,
        baselineHeapBytes,
        afterLeaveHeapBytes,
        leaveSettleMs: LEAVE_SETTLE_MS,
        actions: windows,
        longTasks,
        firstPageMs,
        turnMs,
        searchMs,
      },
      null,
      1
    )}\n`
  );
});
