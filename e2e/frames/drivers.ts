import {
  type FrameLocator,
  type FramePage,
  boundingBox,
  isFocused,
  isFocusWithin,
  isVisible,
  pressUntilFocused,
  tabTo,
  waitAttribute,
  waitCount,
  waitFocusWithin,
  waitFocused,
  waitHidden,
  waitUntil,
  waitVisible,
} from "./frame-page";
import {
  PERF_BOOK,
  PERF_CANVAS,
  PERF_MANY_CHAPTERS_BOOK,
  PERF_TAGGED_NOTES,
  PERF_WIDGET_CANVAS,
} from "../support/seed/names";

export interface FrameDriverContext {
  page: FramePage;
  open(path: string): Promise<void>;
}

export interface FrameDriver {
  prepare(ctx: FrameDriverContext): Promise<void>;
  arrange?(ctx: FrameDriverContext): Promise<void>;
  measure(ctx: FrameDriverContext): Promise<void>;
  handlerSamples?(ctx: FrameDriverContext): Promise<number[]>;
}

export async function nextFrame(page: FramePage): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MOUSE_EVENT_MS = 8;

async function viewportPoint(
  page: FramePage,
  fx: number,
  fy: number
): Promise<{ x: number; y: number }> {
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  return { x: size.width * fx, y: size.height * fy };
}

async function center(target: FrameLocator): Promise<{ x: number; y: number }> {
  const box = await boundingBox(target);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragBy(
  page: FramePage,
  from: { x: number; y: number },
  dx: number,
  dy: number,
  steps: number
) {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps);
    await sleep(MOUSE_EVENT_MS);
  }
}

const editorText = (page: FramePage) =>
  page.getByRole("textbox", { name: `Text of ${PERF_BOOK.longChapter}` });

const TYPING_BURST =
  " Rain struck the glass in long grey sheets while the lamp turned and the keeper wrote on.";
const TYPING_TEXT = (TYPING_BURST + TYPING_BURST).slice(0, 120);
const TYPING_WARMUP = " The keeper wrote by lamplight.";

async function openBookInGallery(
  { page }: FrameDriverContext,
  title: string,
  text: FrameLocator
): Promise<void> {
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row", { name: title });
  await waitVisible(card);
  await page.keyboard.press("1");
  await waitFocused(card);
  await page.keyboard.press("Enter");
  await waitFocused(text, 30_000);
}

async function openBook(ctx: FrameDriverContext, title: string, text: FrameLocator): Promise<void> {
  await ctx.open("/");
  await openBookInGallery(ctx, title, text);
}

const openPerfBook = (ctx: FrameDriverContext) =>
  openBook(ctx, PERF_BOOK.title, editorText(ctx.page));

const TYPING_SAVE_SETTLE_TIMEOUT_MS = 30_000;

interface EditorSaveSignal {
  state: string | null;
  lastInputAt: number | null;
  lastSettledAt: number | null;
  probeInstalled: boolean;
}

async function trackEditorSaveSettled(page: FramePage): Promise<void> {
  await page.evaluate(() => {
    window.__maibukFrameProbe?.trackSaveSettled();
  });
}

export async function waitForEditorSaveToSettle(
  page: FramePage,
  timeoutMs = TYPING_SAVE_SETTLE_TIMEOUT_MS
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const signal: EditorSaveSignal = await page.evaluate(() => {
      const probe = window.__maibukFrameProbe;
      return {
        state: document.querySelector("[data-save-state]")?.getAttribute("data-save-state") ?? null,
        lastInputAt: probe?.lastInputAt() ?? null,
        lastSettledAt: probe?.lastSettledAt() ?? null,
        probeInstalled: probe !== undefined,
      };
    });
    if (signal.state === "error") {
      throw new Error("the editor save failed before typing was measured (data-save-state=error)");
    }
    const settledState = signal.state === "idle" || signal.state === "saved";
    const settledAfterInput =
      signal.lastInputAt === null ||
      (signal.lastSettledAt !== null && signal.lastSettledAt > signal.lastInputAt);
    if (settledState && signal.probeInstalled && settledAfterInput) return;
    if (Date.now() > deadline) {
      throw new Error(
        `timed out after ${timeoutMs} ms: the editor to finish saving before typing is measured ` +
          `(data-save-state=${signal.state}, last input at ${signal.lastInputAt}, ` +
          `last settled at ${signal.lastSettledAt}, probe installed ${signal.probeInstalled})`
      );
    }
    await sleep(50);
  }
}

const typing: FrameDriver = {
  async prepare(ctx) {
    await openPerfBook(ctx);
    const { page } = ctx;
    await trackEditorSaveSettled(page);
    await page.keyboard.press("ControlOrMeta+End");
    for (let i = 0; i < 12; i++) await page.keyboard.press("PageUp");
    await page.keyboard.press("End");
    await page.keyboard.type(TYPING_WARMUP, { delay: 60 });
    await waitForEditorSaveToSettle(page);
  },
  async arrange({ page }) {
    await waitForEditorSaveToSettle(page);
    await trackEditorSaveSettled(page);
  },
  async measure({ page }) {
    await page.keyboard.type(TYPING_TEXT, { delay: 1000 / 12 });
    await sleep(300);
  },
};

async function wheelTicks(page: FramePage, dx: number, dy: number, ticks: number): Promise<void> {
  for (let i = 0; i < ticks; i++) {
    await page.mouse.wheel(dx, dy);
    await nextFrame(page);
  }
}

const scroll: FrameDriver = {
  async prepare(ctx) {
    await openPerfBook(ctx);
    const { page } = ctx;
    await page.keyboard.press("ControlOrMeta+Home");
    const at = await viewportPoint(page, 0.5, 0.5);
    await page.mouse.move(at.x, at.y);
    await wheelTicks(page, 0, 100, 5);
    await wheelTicks(page, 0, -100, 5);
    await sleep(300);
  },
  async measure({ page }) {
    await wheelTicks(page, 0, 100, 40);
    await wheelTicks(page, 0, -100, 40);
    await sleep(200);
  },
};

const canvasPane = (page: FramePage) => page.locator(".react-flow__pane");
const widgetFrames = (page: FramePage) =>
  page.locator('iframe[title="Calculator"], iframe[title="Dice"]');

async function openCanvas(
  page: FramePage,
  open: (path: string) => Promise<void>,
  title: string
): Promise<void> {
  await open("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name: new RegExp(title) });
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  await waitVisible(page.getByRole("toolbar", { name: "Tools" }), 30_000);
}

async function panCanvas(page: FramePage): Promise<void> {
  const box = await boundingBox(canvasPane(page));
  const from = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.5 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await dragBy(page, from, -300, -150, 60);
  await dragBy(page, { x: from.x - 300, y: from.y - 150 }, 300, 150, 60);
  await page.mouse.up();
}

const canvas: FrameDriver = {
  async prepare(ctx) {
    const { page, open } = ctx;
    await openCanvas(page, open, PERF_CANVAS.title);
    await waitVisible(page.getByText(`${PERF_CANVAS.nodePrefix} 1`, { exact: true }));
    await sleep(500);
  },
  async measure({ page }) {
    await panCanvas(page);
    await wheelTicks(page, 0, 100, 15);
    await wheelTicks(page, 0, -100, 15);
    await sleep(200);
  },
};

const canvasWidgets: FrameDriver = {
  async prepare(ctx) {
    const { page, open } = ctx;
    await openCanvas(page, open, PERF_WIDGET_CANVAS.title);
    await waitCount(widgetFrames(page), 20, 30_000);
  },
  async measure({ page }) {
    await panCanvas(page);
    await sleep(200);
  },
};

const outlineTree = (page: FramePage) =>
  page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
const outlineEntry = (page: FramePage, name: string) =>
  outlineTree(page).getByRole("row", { name: new RegExp(`^${name}(, current)?$`) });

const SETTINGS_TICKS = 120;

const settingsOutline: FrameDriver = {
  async prepare({ page, open }) {
    await open("/settings");
    await waitVisible(page.getByRole("heading", { name: "Settings", level: 1 }));
    await waitAttribute(outlineEntry(page, "Appearance"), "aria-label", "Appearance, current");
    await tabTo(page, outlineEntry(page, "Appearance"), { backwards: true, max: 4 });
    await pressUntilFocused(page, "ArrowDown", outlineEntry(page, "General"), { max: 30 });
    await page.keyboard.press("Enter");
    await waitFocused(page.getByRole("heading", { name: "General", level: 2 }));
    await sleep(500);
  },
  async arrange({ page }) {
    const at = await viewportPoint(page, 0.35, 0.5);
    await page.mouse.move(at.x, at.y);
    const appearance = outlineEntry(page, "Appearance");
    for (let i = 0; i < 40; i++) {
      await wheelTicks(page, 0, -400, 1);
      if (
        (await appearance.evaluate((el) => el.getAttribute("aria-label")).catch(() => null)) ===
        "Appearance, current"
      ) {
        break;
      }
    }
    await waitAttribute(appearance, "aria-label", "Appearance, current");
    await sleep(400);
  },
  async measure({ page }) {
    await wheelTicks(page, 0, 100, SETTINGS_TICKS);
    await wheelTicks(page, 0, -100, SETTINGS_TICKS);
    await sleep(400);
  },
};

const sidebarEdge = (page: FramePage) => page.locator('[data-tutorial~="books.remember"]');

const sidebarResize: FrameDriver = {
  async prepare({ page, open }) {
    await open("/");
    await waitVisible(page.getByRole("grid", { name: "Books" }).getByRole("row").first());
    const at = await center(sidebarEdge(page));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await dragBy(page, at, 40, 0, 10);
    await dragBy(page, { x: at.x + 40, y: at.y }, -40, 0, 10);
    await page.mouse.up();
    await sleep(300);
  },
  async measure({ page }) {
    const at = await center(sidebarEdge(page));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await dragBy(page, at, 240, 0, 120);
    await dragBy(page, { x: at.x + 240, y: at.y }, -240, 0, 120);
    await page.mouse.up();
    await sleep(200);
  },
};

const chapterListEdge = (page: FramePage) =>
  page.getByRole("separator", { name: "Resize chapter list" });

const chapterListResize: FrameDriver = {
  async prepare(ctx) {
    await openPerfBook(ctx);
    const { page } = ctx;
    const at = await center(chapterListEdge(page));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await dragBy(page, at, 40, 0, 10);
    await dragBy(page, { x: at.x + 40, y: at.y }, -40, 0, 10);
    await page.mouse.up();
    await sleep(300);
  },
  async measure({ page }) {
    const at = await center(chapterListEdge(page));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await dragBy(page, at, 200, 0, 100);
    await dragBy(page, { x: at.x + 200, y: at.y }, -200, 0, 100);
    await page.mouse.up();
    await sleep(200);
  },
};

const chapterPane = (page: FramePage) => page.locator('[data-focus-pane="chapter-list"]').visible();
const chapterGrid = (page: FramePage) => chapterPane(page).getByRole("grid", { name: "Chapters" });
const chapterRow = (page: FramePage, title: string) =>
  chapterGrid(page).getByRole("row", { name: new RegExp(`^${title}\\b`) });

async function focusFirstReorder(page: FramePage): Promise<FrameLocator> {
  if (await isVisible(chapterPane(page))) {
    await cycleTo(page, "Shift+F6", chapterPane(page));
  } else {
    await page.keyboard.press("Escape");
    await waitVisible(chapterPane(page));
    await page.keyboard.press("ArrowDown");
    await waitFocusWithin(chapterPane(page));
  }
  await page.keyboard.press("Control+Home");
  await waitFocused(chapterRow(page, "Log 1"));
  const handle = chapterRow(page, "Log 1").getByRole("button", { name: "Reorder" });
  await pressUntilFocused(page, "ArrowRight", handle, { max: 6 });
  return handle;
}

const chapterReorder: FrameDriver = {
  async prepare(ctx) {
    await openPerfBook(ctx);
    const { page } = ctx;
    await focusFirstReorder(page);
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await sleep(300);
  },
  async arrange({ page }) {
    const handle = chapterRow(page, "Log 1").getByRole("button", { name: "Reorder" });
    if (!(await isFocused(handle))) {
      await focusFirstReorder(page);
    }
    await sleep(300);
  },
  async measure({ page }) {
    const handle = chapterRow(page, "Log 1").getByRole("button", { name: "Reorder" });
    await waitFocused(handle);
    await page.keyboard.press("Enter");
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("ArrowDown");
      await sleep(120);
    }
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("ArrowUp");
      await sleep(120);
    }
    await page.keyboard.press("Escape");
    await waitFocused(handle);
    await sleep(200);
  },
};

const paletteInput = (page: FramePage) =>
  page.getByRole("dialog").getByRole("searchbox", { name: "Find by name" });

const palette: FrameDriver = {
  async prepare(ctx) {
    await openPerfBook(ctx);
    const { page } = ctx;
    await page.keyboard.press("F1");
    await waitVisible(page.getByRole("dialog"));
    await page.keyboard.press("Escape");
    await waitHidden(page.getByRole("dialog"));
    await sleep(300);
  },
  async measure({ page }) {
    await page.keyboard.press("F1");
    await waitVisible(page.getByRole("dialog"));
    await waitFocused(paletteInput(page));
    const query = "long night log";
    await page.keyboard.type(query, { delay: 120 });
    await sleep(300);
    for (let i = 0; i < query.length; i++) {
      await page.keyboard.press("Backspace");
      await sleep(80);
    }
    await page.keyboard.press("Escape");
    await waitHidden(page.getByRole("dialog"));
    await sleep(200);
  },
};

async function cycleTo(page: FramePage, key: string, pane: FrameLocator): Promise<void> {
  for (let i = 0; i < 6 && !(await isFocusWithin(pane)); i++) {
    await page.keyboard.press(key);
  }
  await waitFocusWithin(pane);
}

const ARROW_LEAVES = 20;

declare global {
  interface Window {
    __maibukArrowLeaveMs?: number[];
  }
}

function arrowLeave(
  reach: (ctx: FrameDriverContext) => Promise<void>,
  list: (page: FramePage) => FrameLocator,
  text: (page: FramePage) => FrameLocator
): FrameDriver {
  async function round(page: FramePage) {
    await cycleTo(page, "Shift+F6", list(page));
    await sleep(150);
    await pressUntilFocused(page, "ArrowRight", text(page), { max: 8 });
    await sleep(150);
  }
  return {
    async prepare(ctx) {
      await reach(ctx);
      await round(ctx.page);
      await sleep(300);
    },
    async arrange({ page }) {
      await waitFocused(text(page));
      await page.evaluate(() => {
        window.__maibukArrowLeaveMs = [];
      });
      await sleep(300);
    },
    async measure({ page }) {
      for (let i = 0; i < ARROW_LEAVES; i++) await round(page);
    },
    async handlerSamples({ page }) {
      return page.evaluate(() => window.__maibukArrowLeaveMs ?? []);
    },
  };
}

const notesGallery = (page: FramePage) => page.getByRole("grid", { name: "Notes" });
const noteText = (page: FramePage) => page.locator('.ProseMirror[aria-label="Text"]');

async function openFirstNote({ page, open }: FrameDriverContext): Promise<void> {
  await open("/notes");
  const first = notesGallery(page).getByRole("row").first();
  await waitVisible(first, 30_000);
  await tabTo(page, first, { max: 40 });
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await waitVisible(noteText(page), 30_000);
}

async function openFirstNoteInTree(ctx: FrameDriverContext): Promise<void> {
  await openFirstNote(ctx);
  const { page } = ctx;
  await cycleTo(page, "F6", page.locator('[data-focus-pane="notes-sidebar"]'));
  await tabTo(page, page.getByRole("button", { name: "Tree", exact: true }), {
    backwards: true,
    max: 12,
  });
  await page.keyboard.press("Enter");
  await waitVisible(page.locator('[data-testid^="book-group-"]').first(), 10_000);
  await cycleTo(page, "F6", noteText(page));
}

async function enterNotesGallery(page: FramePage): Promise<void> {
  const grid = page.locator('[role="grid"][data-focus-pane-entry]');
  await cycleTo(page, "F6", grid);
  await page.keyboard.press("Home");
  await sleep(150);
}

const GALLERY_ARROW_SEQUENCE = [
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowRight",
  "ArrowLeft",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowRight",
  "ArrowLeft",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowDown",
  "ArrowRight",
] as const;

const notesGalleryArrows: FrameDriver = {
  async prepare({ page, open }) {
    await open("/notes");
    await waitVisible(page.getByRole("grid", { name: "Notes" }).getByRole("row").first(), 30_000);
    await enterNotesGallery(page);
    await sleep(300);
  },
  async arrange({ page }) {
    await enterNotesGallery(page);
    await sleep(300);
  },
  async measure({ page }) {
    for (let i = 0; i < ARROW_LEAVES; i++) {
      await page.keyboard.press(GALLERY_ARROW_SEQUENCE[i % GALLERY_ARROW_SEQUENCE.length]);
      await sleep(60);
    }
    await sleep(200);
  },
};

const FILTER_TAG = PERF_TAGGED_NOTES.tags[0];

const FILTER_TOGGLES = 20;

const notesFilterButton = (page: FramePage) =>
  page.getByRole("button", { name: "Filters", exact: true });
const notesFilterDialog = (page: FramePage) => page.getByRole("dialog", { name: "Filters" });
const excludeTagCheckbox = (page: FramePage) =>
  page.locator(
    `[role="dialog"] > div:first-child > div:nth-child(2) input[type="checkbox"][aria-label="${FILTER_TAG}"]`
  );

const isChecked = (target: FrameLocator) =>
  target.evaluate((el) => (el as HTMLInputElement).checked === true).catch(() => false);

const notesFilterToggle: FrameDriver = {
  async prepare(ctx) {
    const { page } = ctx;
    await openFirstNote(ctx);
    await tabTo(page, notesFilterButton(page), { max: 60 });
    await page.keyboard.press("Enter");
    await waitVisible(notesFilterDialog(page));
    await waitFocused(page.locator('input[placeholder="Any tag"]'));
    await tabTo(page, excludeTagCheckbox(page), { max: 40 });
    await sleep(300);
  },
  async arrange({ page }) {
    const checkbox = excludeTagCheckbox(page);
    await waitVisible(checkbox);
    if (!(await isFocused(checkbox))) await tabTo(page, checkbox, { max: 40 });
    if (await isChecked(checkbox)) await page.keyboard.press("Space");
    await sleep(300);
  },
  async measure({ page }) {
    for (let i = 0; i < FILTER_TOGGLES; i++) {
      await page.keyboard.press("Space");
      await sleep(120);
    }
    await sleep(200);
  },
};

const manyChaptersText = (page: FramePage) => page.locator('.ProseMirror[aria-label^="Text of "]');
const openManyChaptersBook = (ctx: FrameDriverContext) =>
  openBook(ctx, PERF_MANY_CHAPTERS_BOOK.title, manyChaptersText(ctx.page));

const PANE_STEPS = 24;
const PANE_STEP_MS = 250;

const paneSlide: FrameDriver = {
  async prepare(ctx) {
    await openManyChaptersBook(ctx);
    for (let i = 0; i < 6; i++) {
      await ctx.page.keyboard.press("F6");
      await sleep(PANE_STEP_MS);
    }
    await sleep(300);
  },
  async measure({ page }) {
    for (let i = 0; i < PANE_STEPS; i++) {
      await page.keyboard.press("F6");
      await sleep(PANE_STEP_MS);
    }
    await sleep(200);
  },
};

const BENCH_ECHO_PATH = "/plugin/fixture-bench/echo";
const echoInput = (page: FramePage) => page.getByRole("textbox", { name: "Echo input" });
const benchTableRowCount = (page: FramePage) =>
  page.getByRole("table", { name: "Bench rows" }).locator("tbody tr");
const pluginHighlight = (page: FramePage) => page.locator(".plugin-highlight");

const navOption = (page: FramePage, name: string) =>
  page
    .getByRole("listbox", { name: "Primary navigation" })
    .getByRole("option", { name: new RegExp(`^${name}`) });

async function openBenchEcho(page: FramePage): Promise<void> {
  await page.goto(BENCH_ECHO_PATH);
  await waitVisible(echoInput(page), 30_000);
  await waitCount(benchTableRowCount(page), 1000, 30_000);
}

async function tableWheelTicks(page: FramePage): Promise<number> {
  const distance = await page.evaluate(() => {
    let node: HTMLElement | null = document.querySelector("table");
    while (node !== null) {
      const scrollable = node.scrollHeight - node.clientHeight;
      if (scrollable > 8) return scrollable;
      node = node.parentElement;
    }
    return 0;
  });
  return Math.max(1, Math.ceil(distance / 100));
}

async function leaveBenchEcho(page: FramePage): Promise<void> {
  await tabTo(page, navOption(page, "Books"));
  await page.keyboard.press("Enter");
}

async function openBenchEchoFromSidebar(page: FramePage): Promise<void> {
  await tabTo(
    page,
    page
      .getByRole("listbox", { name: "Primary navigation" })
      .getByRole("option", { name: /^Books/ })
  );
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Bench echo"));
  await page.keyboard.press("Enter");
  await waitVisible(echoInput(page), 30_000);
  await waitCount(benchTableRowCount(page), 1000, 30_000);
}

const pluginRemoteUi: FrameDriver = {
  async prepare({ page }) {
    await openBenchEcho(page);
    await leaveBenchEcho(page);
    await sleep(300);
  },
  async arrange({ page }) {
    await leaveBenchEcho(page);
    await sleep(200);
  },
  async measure({ page }) {
    await openBenchEchoFromSidebar(page);
    const at = await viewportPoint(page, 0.5, 0.5);
    await page.mouse.move(at.x, at.y);
    const ticks = await tableWheelTicks(page);
    await wheelTicks(page, 0, 100, ticks);
    await wheelTicks(page, 0, -100, ticks);
    await sleep(300);
  },
};

const typingWithHighlights: FrameDriver = {
  async prepare(ctx) {
    const { page } = ctx;
    await openBenchEcho(page);
    await tabTo(page, navOption(page, "Books"));
    await page.keyboard.press("Enter");
    await openBookInGallery(ctx, PERF_BOOK.title, editorText(page));
    await waitVisible(pluginHighlight(page).first(), 15_000);
    await page.keyboard.press("ControlOrMeta+End");
    for (let i = 0; i < 12; i++) await page.keyboard.press("PageUp");
    await page.keyboard.press("End");
    await page.keyboard.type(TYPING_WARMUP, { delay: 60 });
    await sleep(500);
  },
  async measure({ page }) {
    await page.keyboard.type(TYPING_TEXT, { delay: 1000 / 12 });
    await sleep(300);
  },
};

const ECHOES_COMMAND_READY_TIMEOUT_MS = 60_000;
const ECHOES_COMMAND_ROW_SETTLE_MS = 1_000;

export async function waitForToggleEchoHighlightsRunnable(
  page: FramePage,
  editor: FrameLocator,
  timeoutMs: number = ECHOES_COMMAND_READY_TIMEOUT_MS
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    await page.keyboard.press("F1");
    const dialog = page.getByRole("dialog");
    await waitVisible(dialog, 10_000);
    await waitFocused(paletteInput(page), 10_000);
    await page.keyboard.type("Toggle echo highlights");
    const row = dialog.getByRole("option", { name: "Toggle echo highlights", exact: true });
    const settleMs = Math.min(ECHOES_COMMAND_ROW_SETTLE_MS, Math.max(0, deadline - Date.now()));
    const runnable = await waitUntil(
      async () =>
        (await row.count().catch(() => 0)) > 0 &&
        !(await row
          .evaluate((el) => el.getAttribute("aria-disabled") === "true")
          .catch(() => true)),
      "the Toggle echo highlights row runnable",
      settleMs
    )
      .then(() => true)
      .catch(() => false);
    await page.keyboard.press("Escape");
    await waitHidden(dialog, 10_000);
    await waitFocused(editor, 10_000);
    if (runnable) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `Echoes' Toggle echo highlights command never became runnable within ${timeoutMs} ms: ` +
          `the Echoes Worker did not become ready and register its commands in time`
      );
    }
    await sleep(250);
  }
}

const ECHOES_HIGHLIGHTS_TIMEOUT_MS = 15_000;

export async function waitForEchoesHighlights(
  page: FramePage,
  timeoutMs: number = ECHOES_HIGHLIGHTS_TIMEOUT_MS
): Promise<void> {
  try {
    await waitVisible(pluginHighlight(page).first(), timeoutMs);
  } catch {
    throw new Error("Echoes' highlights never turned on after its toggle command became runnable");
  }
}

const typingWithEchoes: FrameDriver = {
  async prepare(ctx) {
    const { page } = ctx;
    await ctx.open("/");
    await waitVisible(navOption(page, "Echoes"), 60_000);
    await openBookInGallery(ctx, PERF_BOOK.title, editorText(page));
    await waitForToggleEchoHighlightsRunnable(page, editorText(page));
    await page.keyboard.press("Alt+F7");
    await waitForEchoesHighlights(page);
    await page.keyboard.press("ControlOrMeta+End");
    for (let i = 0; i < 12; i++) await page.keyboard.press("PageUp");
    await page.keyboard.press("End");
    await page.keyboard.type(TYPING_WARMUP, { delay: 60 });
    await sleep(500);
  },
  async measure({ page }) {
    await page.keyboard.type(TYPING_TEXT, { delay: 1000 / 12 });
    await sleep(300);
  },
};

export const FRAME_DRIVERS: Record<string, FrameDriver> = {
  typing,
  scroll,
  canvas,
  "canvas-widgets": canvasWidgets,
  "settings-outline": settingsOutline,
  "sidebar-resize": sidebarResize,
  "chapter-list-resize": chapterListResize,
  "chapter-reorder": chapterReorder,
  palette,
  "arrow-leave-notes": arrowLeave(
    openFirstNote,
    (page) => page.locator('[data-focus-pane="notes-sidebar"]'),
    noteText
  ),
  "arrow-leave-chapters": arrowLeave(openManyChaptersBook, chapterPane, manyChaptersText),
  "arrow-leave-notes-tree": arrowLeave(
    openFirstNoteInTree,
    (page) => page.locator('[data-focus-pane="notes-sidebar"]'),
    noteText
  ),
  "notes-gallery-arrows": notesGalleryArrows,
  "notes-filter-toggle": notesFilterToggle,
  "pane-slide": paneSlide,
  "plugin-remote-ui": pluginRemoteUi,
  "typing-with-highlights": typingWithHighlights,
  "typing-with-echoes": typingWithEchoes,
};
