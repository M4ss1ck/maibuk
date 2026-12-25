import type { Locator, Page } from "@playwright/test";
import {
  expectFocusWithin,
  expectTabContained,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { capture } from "../support/capture";
import { expectFocusRingUnclipped } from "../support/layout";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
}

async function openSeedBook(page: Page) {
  await openHome(page);
  const card = page.getByRole("row", { name: SEED_BOOK.title });
  await expect(card).toBeVisible();
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
  await expect(lastChapterText(page)).toBeFocused();
}

const lastChapterText = (page: Page) =>
  page.getByRole("textbox", { name: `Text of ${SEED_CHAPTERS[2].title}` });

async function leaveChapterText(page: Page) {
  await page.keyboard.press("Escape");
  await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
}

async function openHelp(page: Page) {
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function groupsOnThisScreen(page: Page): Promise<string[]> {
  const dialog = await openHelp(page);
  const names = await dialog
    .getByRole("region", { name: "On this screen" })
    .getByRole("heading", { level: 4 })
    .allTextContents();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  return names;
}

async function newNoteByKeyboard(page: Page) {
  await page.keyboard.press("g");
  await page.keyboard.press("n");
  await expect(page.getByRole("heading", { name: "Notes", level: 1 })).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: "New note" }).first());
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
  await expect(page.getByRole("toolbar", { name: "Toolbar" })).toBeVisible();
}

const navSidebar = (page: Page) => page.getByRole("complementary", { name: "Navigation sidebar" });
const navOption = (page: Page, name: string) =>
  navSidebar(page).getByRole("option", { name: new RegExp(`^${name}`) });
const navScroller = (page: Page) => navSidebar(page).getByRole("group").first();

test.describe("primary navigation @wf:shell-nav-sidebar", () => {
  test("Tab into the navigation, arrows move, Enter goes there and announces it", async ({
    page,
  }) => {
    await openHome(page);
    const announcer = page.getByRole("status").first();
    await expect(announcer).toHaveText("My Books");

    await tabTo(page, navOption(page, "Books"));
    await capture(page, "sidebar-focus-ring-top", { around: [navSidebar(page)] });
    await expectFocusRingUnclipped(navOption(page, "Books"), "Books");
    for (const name of ["Notes", "Canvas", "Ephemeral", "Metrics", "Settings"]) {
      await page.keyboard.press("ArrowDown");
      await expect(navOption(page, name)).toBeFocused();
      if (name === "Ephemeral") {
        await capture(page, "sidebar-focus-ring-bottom", { around: [navSidebar(page)] });
      }
      await expectFocusRingUnclipped(navOption(page, name), name);
    }

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(announcer).toHaveText("Settings");

    await page.keyboard.press("Home");
    await expect(navOption(page, "Books")).toBeFocused();
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Notes"));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes$/);
    await expect(announcer).toHaveText("Notes");
  });

  test.describe("with a Plugin sidebar entry", () => {
    test.use({
      plugins: ["maibuk-echoes"],
      pluginApprovals: [
        {
          pluginId: "maibuk-echoes",
          granted: ["library:read", "editor:read", "editor:decorate"],
        },
      ],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("orders core, Plugin, Metrics, Settings and keeps arrow order matching", async ({
      page,
    }) => {
      await openHome(page);
      await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
      await capture(page, "sidebar-with-echoes", { around: [navSidebar(page)] });

      await tabTo(page, navOption(page, "Books"));
      for (const name of ["Notes", "Canvas", "Ephemeral", "Echoes", "Metrics", "Settings"]) {
        await page.keyboard.press("ArrowDown");
        await expect(navOption(page, name)).toBeFocused();
      }
      await page.keyboard.press("End");
      await expect(navOption(page, "Settings")).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(navOption(page, "Metrics")).toBeFocused();
      await page.keyboard.press("Home");
      await expect(navOption(page, "Books")).toBeFocused();
    });
  });

  test.describe("with a Plugin sidebar entry at a short viewport", () => {
    test.use({
      viewport: { width: 1280, height: 400 },
      plugins: ["maibuk-echoes"],
      pluginApprovals: [
        {
          pluginId: "maibuk-echoes",
          granted: ["library:read", "editor:read", "editor:decorate"],
        },
      ],
      builtInPlugins: [{ id: "maibuk-echoes" }],
    });

    test("keeps Metrics and Settings pinned while the list scrolls", async ({ page }) => {
      await openHome(page);
      await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
      await capture(page, "sidebar-short-viewport", { around: [navSidebar(page)] });

      await expect(navOption(page, "Metrics")).toBeInViewport();
      await expect(navOption(page, "Settings")).toBeInViewport();
      await expect(navSidebar(page).getByRole("button", { name: "Light" })).toBeInViewport();

      const scroller = await navScroller(page).boundingBox();
      const lastScrollRow = await navOption(page, "Echoes").boundingBox();
      expect(scroller).not.toBeNull();
      expect(lastScrollRow).not.toBeNull();
      expect(lastScrollRow!.y + lastScrollRow!.height).toBeGreaterThan(
        scroller!.y + scroller!.height - 4
      );

      const nav = await page.getByRole("navigation", { name: "Primary navigation" }).boundingBox();
      const metrics = await navOption(page, "Metrics").boundingBox();
      const settings = await navOption(page, "Settings").boundingBox();
      expect(nav).not.toBeNull();
      expect(metrics).not.toBeNull();
      expect(settings).not.toBeNull();
      expect(settings!.y + settings!.height).toBeGreaterThan(nav!.y + nav!.height - 24);
      expect(metrics!.y + metrics!.height).toBeLessThanOrEqual(settings!.y + 2);

      await tabTo(page, navOption(page, "Books"));
      for (const name of ["Notes", "Canvas", "Ephemeral", "Echoes", "Metrics", "Settings"]) {
        await page.keyboard.press("ArrowDown");
        await expect(navOption(page, name)).toBeFocused();
        if (name === "Echoes") {
          await capture(page, "sidebar-focus-ring-scrolled", { around: [navSidebar(page)] });
        }
        await expectFocusRingUnclipped(navOption(page, name), name);
        await expect(navOption(page, name)).toBeInViewport({ ratio: 1 });
      }
      await expect(navSidebar(page).getByRole("button", { name: "Light" })).toBeInViewport();
    });
  });
});

test.describe("main sidebar keyboard resize @wf:shell-nav-sidebar-resize", () => {
  const sidebar = (page: Page) => page.getByRole("complementary", { name: "Navigation sidebar" });
  const handle = (page: Page) => sidebar(page).getByRole("separator", { name: "Resize sidebar" });
  const sidebarWidth = async (page: Page) => (await sidebar(page).boundingBox())?.width;

  async function expectWidth(page: Page, width: number) {
    await expect(handle(page)).toHaveAttribute("aria-valuenow", String(width));
    await expect(handle(page)).toHaveAttribute("aria-valuetext", `${width} pixels`);
    await expect.poll(() => sidebarWidth(page)).toBe(width);
  }

  async function press(page: Page, key: string, times: number) {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  }

  test("arrows resize the sidebar from its separator within the limits, Escape leaves it, and the width persists", async ({
    page,
  }) => {
    await openHome(page);
    await capture(page, "main-sidebar-resize", { around: [sidebar(page)] });

    await tabTo(page, handle(page));
    await expect(handle(page)).toBeFocused();
    await capture(page, "main-sidebar-resize-focused", { around: [sidebar(page)] });
    await expectWidth(page, 280);

    await page.keyboard.press("Tab");
    await expect(handle(page)).not.toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(handle(page)).toBeFocused();
    await expectWidth(page, 280);

    await page.keyboard.press("ArrowRight");
    await expectWidth(page, 296);
    await press(page, "ArrowLeft", 2);
    await expectWidth(page, 264);

    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    await expectWidth(page, 264);
    await expect(handle(page)).toBeFocused();

    await press(page, "ArrowRight", 16);
    await expectWidth(page, 480);
    await press(page, "ArrowLeft", 20);
    await expectWidth(page, 200);
    await expect(handle(page)).toBeFocused();

    await press(page, "ArrowRight", 3);
    await expectWidth(page, 248);

    const palette = sidebar(page).getByRole("button", { name: "Open command palette" });
    await page.keyboard.press("Shift+Tab");
    await expect(palette).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(handle(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(palette).toBeFocused();
    await expectWidth(page, 248);

    await page.reload();
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
    await expectWidth(page, 248);
  });

  test.describe("narrow viewport", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("the hidden sidebar's separator is not a Tab stop", async ({ page }) => {
      await openHome(page);
      await capture(page, "main-sidebar-resize-narrow");
      const hiddenHandle = page.getByRole("separator", {
        name: "Resize sidebar",
        includeHidden: true,
      });
      await expect(hiddenHandle).toHaveCount(1);
      await expect(hiddenHandle).toBeHidden();

      const menu = page.getByRole("button", { name: "Open navigation menu" });
      await tabTo(page, menu);
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press("Tab");
        await expect(hiddenHandle).not.toBeFocused();
        if (await isFocusWithin(menu)) break;
      }

      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Close navigation menu" })).toBeFocused();
      await expect(page.getByRole("dialog").getByRole("separator")).toHaveCount(0);
    });
  });
});

test.describe("main sidebar display modes @wf:shell-nav-sidebar-modes", () => {
  const sidebar = (page: Page) => page.getByRole("complementary", { name: "Navigation sidebar" });
  const restoreButton = (page: Page) => page.getByRole("button", { name: "Show sidebar" });
  const displayMenu = (page: Page, mode: "Full" | "Compact" | "Hidden") =>
    sidebar(page).getByRole("button", { name: `Sidebar display: ${mode}` });

  async function chooseDisplayMode(page: Page, mode: "Compact" | "Hidden") {
    const trigger = page.getByRole("button", { name: /^Sidebar display:/ });
    await tabTo(page, trigger, { max: 30 });
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await page.keyboard.press(mode === "Hidden" ? "End" : "ArrowDown");
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
  }

  async function openPalette(page: Page) {
    await page.keyboard.press("F1");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    const searchbox = dialog.getByRole("searchbox", { name: "Find by name" });
    await expect(searchbox).toBeFocused();
    return { dialog, searchbox };
  }

  async function runPaletteCommand(page: Page, label: string) {
    const { dialog, searchbox } = await openPalette(page);
    await page.keyboard.press("End");
    await page.keyboard.type(label);
    const row = dialog.getByRole("option", { name: label, exact: true });
    await expect(row).toBeVisible();
    const id = await row.getAttribute("id");
    expect(id).not.toBeNull();
    await expect
      .poll(async () => {
        if ((await searchbox.getAttribute("aria-activedescendant")) === id) return id;
        await page.keyboard.press("ArrowDown");
        return searchbox.getAttribute("aria-activedescendant");
      })
      .toBe(id);
    await page.keyboard.press("Enter");
  }

  const width = async (locator: Locator) => (await locator.boundingBox())?.width;

  test("switches Full, Compact, and Hidden from the menu, shows Hidden temporarily, and remembers it @sc:global.toggleMainSidebar", async ({
    page,
  }) => {
    await openHome(page);
    await tabTo(page, displayMenu(page, "Full"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Full" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(displayMenu(page, "Compact")).toBeVisible();
    await expect(displayMenu(page, "Compact")).toBeFocused();
    await expect.poll(() => width(sidebar(page))).toBe(64);
    await expect(sidebar(page).getByRole("separator", { name: "Resize sidebar" })).toHaveCount(0);
    const compactTrigger = displayMenu(page, "Compact");
    const triggerBox = await compactTrigger.boundingBox();
    const iconBox = await compactTrigger.locator("svg").boundingBox();
    expect(
      Math.abs(
        (triggerBox?.x ?? 0) +
          (triggerBox?.width ?? 0) / 2 -
          ((iconBox?.x ?? 0) + (iconBox?.width ?? 0) / 2)
      )
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        (triggerBox?.y ?? 0) +
          (triggerBox?.height ?? 0) / 2 -
          ((iconBox?.y ?? 0) + (iconBox?.height ?? 0) / 2)
      )
    ).toBeLessThanOrEqual(1);
    await capture(page, "sidebar-compact", { around: [sidebar(page)] });

    const notes = sidebar(page).getByRole("option", { name: /^Notes/ });
    await tabTo(page, sidebar(page).getByRole("option", { name: /^Books/ }), {
      max: 20,
      backwards: true,
    });
    await page.keyboard.press("ArrowDown");
    await expect(notes).toBeFocused();
    const tooltip = page.getByRole("tooltip", { name: /^Notes/ });
    await expect(tooltip).toContainText("Notes");
    await expect(tooltip).toContainText("G");
    await expect(sidebar(page).getByRole("option", { name: /^Metrics/ })).toBeVisible();
    await expect(sidebar(page).getByRole("option", { name: /^Settings/ })).toBeVisible();

    await chooseDisplayMode(page, "Hidden");
    await expect(sidebar(page)).toHaveCount(0);
    const restore = restoreButton(page);
    const main = page.getByRole("main", { name: "Main content" });
    await expect(restore).toBeVisible();
    await expect(restore).not.toBeFocused();
    await expect(main).toBeFocused();
    await expect(main).toHaveCSS("padding-left", "0px");
    await capture(page, "sidebar-hidden");

    await page.keyboard.press("ControlOrMeta+Shift+Backslash");
    const drawer = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(drawer).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
    await expect(drawer.getByRole("button", { name: "Sidebar display: Hidden" })).toBeVisible();
    await expect(drawer.getByRole("option", { name: /^Books/ })).toBeFocused();
    await capture(page, "sidebar-hidden-peek");

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(restore).not.toBeFocused();
    await expect(main).toBeFocused();
    await expect(sidebar(page)).toHaveCount(0);

    await page.reload();
    await expect(sidebar(page)).toHaveCount(0);
    await expect(restoreButton(page)).toBeVisible();
    await expect(restoreButton(page)).not.toBeFocused();
    await tabTo(page, restoreButton(page));
    await page.keyboard.press("Enter");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Sidebar display: Hidden" })).toBeVisible();
    await expect(drawer.getByRole("option", { name: /^Books/ })).toBeFocused();
    await tabTo(page, drawer.getByRole("button", { name: "Close navigation menu" }), {
      backwards: true,
      max: 10,
    });
    await page.keyboard.press("Enter");
    await expect(drawer).toHaveCount(0);
    await expect(restoreButton(page)).not.toBeFocused();
    await expect(main).toBeFocused();
  });

  test("keeps the saved Full width across Compact and Hidden", async ({ page }) => {
    await openHome(page);
    const handle = sidebar(page).getByRole("separator", { name: "Resize sidebar" });
    await tabTo(page, handle);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => width(sidebar(page))).toBe(312);

    await runPaletteCommand(page, "Sidebar: Compact");
    await expect.poll(() => width(sidebar(page))).toBe(64);
    await runPaletteCommand(page, "Sidebar: Hidden");
    await expect(sidebar(page)).toHaveCount(0);
    await runPaletteCommand(page, "Sidebar: Full");
    await expect.poll(() => width(sidebar(page))).toBe(312);
  });

  test("runs Sidebar: Full, Compact, and Hidden from the Command Palette @sc:global.setMainSidebarFull @sc:global.setMainSidebarCompact @sc:global.setMainSidebarHidden", async ({
    page,
  }) => {
    await openHome(page);

    await runPaletteCommand(page, "Sidebar: Compact");
    await expect.poll(() => width(sidebar(page))).toBe(64);

    await runPaletteCommand(page, "Sidebar: Hidden");
    await expect(sidebar(page)).toHaveCount(0);
    await expect(restoreButton(page)).toBeVisible();

    await runPaletteCommand(page, "Sidebar: Full");
    await expect.poll(() => width(sidebar(page))).toBe(280);
    await expect(displayMenu(page, "Full")).toBeVisible();
  });

  test("keeps Compact keyboard navigation and keeps the stored mode across the mobile breakpoint", async ({
    page,
  }) => {
    await openHome(page);
    await runPaletteCommand(page, "Sidebar: Compact");
    await expect.poll(() => width(sidebar(page))).toBe(64);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sidebar(page)).toBeHidden();
    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuButton).toBeVisible();
    await tabTo(page, menuButton);
    await page.keyboard.press("Enter");
    const drawer = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("option", { name: /^Books/ })).toContainText("Books");
    await expect(drawer.getByRole("option", { name: /^Notes/ })).toContainText("Notes");
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => width(sidebar(page))).toBe(64);
    await expect(displayMenu(page, "Compact")).toBeVisible();
  });
});

test.describe("g sequences @wf:shell-goto-sequences", () => {
  test("g b, g n, g c, g e, g m, g s go to each screen @sc:global.gotoProjects @sc:global.gotoNotes @sc:global.gotoCanvas @sc:global.gotoEphemeral @sc:global.gotoMetrics @sc:global.gotoSettings @palette-entry", async ({
    page,
  }) => {
    await openHome(page);
    const screens: [string, RegExp, string][] = [
      ["n", /\/notes$/, "Notes"],
      ["c", /\/canvas$/, "Canvas"],
      ["e", /\/ephemeral$/, "Ephemeral"],
      ["m", /\/metrics$/, "Metrics"],
      ["s", /\/settings$/, "Settings"],
      ["b", /\/$/, "My Books"],
    ];
    for (const [key, url, heading] of screens) {
      await page.keyboard.press("g");
      await page.keyboard.press(key);
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    }
    await capture(page, "palette-entry-sidebar-footer");
  });

  test("g n typed in a text field is text, not navigation", async ({ page }) => {
    await openHome(page);
    await page.keyboard.press("Alt+n");
    const title = page.getByRole("textbox", { name: "Book Title" });
    await expect(title).toBeFocused();

    await page.keyboard.type("gn");

    await expect(title).toHaveValue("gn");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("F6 regions @wf:shell-cycle-panes @sc:global.cyclePanesForward @sc:global.cyclePanesBackward", () => {
  test.use({ library: "oneBookThreeChapters" });

  test("on Home, F6 and Shift+F6 cycle the navigation sidebar and main content", async ({
    page,
  }) => {
    await openHome(page);
    const sidebar = page.getByRole("complementary", { name: "Navigation sidebar" });
    const main = page.getByRole("main", { name: "Main content" });

    await page.keyboard.press("F6");
    await expectFocusWithin(sidebar);
    await page.keyboard.press("F6");
    await expectFocusWithin(main);
    await page.keyboard.press("F6");
    await expectFocusWithin(sidebar);
    await page.keyboard.press("Shift+F6");
    await expectFocusWithin(main);
    await page.keyboard.press("Shift+F6");
    await expectFocusWithin(sidebar);
  });

  test("in the Book Editor, F6 cycles the title bar, the chapter list, and the editor and wraps", async ({
    page,
  }) => {
    await openSeedBook(page);
    const titleBar = page.getByRole("banner", { name: "Book title bar" });
    const chapters = page.getByRole("complementary", { name: "Chapter list" });
    const editor = page.getByRole("main", { name: "Editor" });
    const where = async () =>
      (await isFocusWithin(titleBar))
        ? "titleBar"
        : (await isFocusWithin(chapters))
          ? "chapters"
          : (await isFocusWithin(editor))
            ? "editor"
            : "elsewhere";

    const visited: string[] = [];
    for (let i = 0; i < 6; i++) {
      const before = await where();
      await page.keyboard.press("F6");
      await expect.poll(where).not.toBe(before);
      visited.push(await where());
    }
    expect(visited).toEqual(["titleBar", "chapters", "editor", "titleBar", "chapters", "editor"]);

    await page.keyboard.press("Shift+F6");
    await expect.poll(where).toBe("chapters");
  });
});

test.describe("theme @wf:shell-toggle-theme @sc:global.toggleTheme", () => {
  test("g t switches dark and light, the Settings control agrees, and a reload keeps it", async ({
    page,
  }) => {
    await openHome(page);
    const sidebarTheme = (name: string) =>
      page
        .getByRole("complementary", { name: "Navigation sidebar" })
        .getByRole("button", { name, exact: true });

    await expect(sidebarTheme("System")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(sidebarTheme("Dark")).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const settings = page.getByRole("main");
    await expect(settings.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(settings.getByRole("button", { name: "Light", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.reload();
    await expect(sidebarTheme("Light")).toHaveAttribute("aria-pressed", "true");
    await expect(settings.getByRole("button", { name: "Light", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

test.describe("shortcut hints @wf:shell-shortcut-hints @sc:global.toggleShortcutHints", () => {
  test("g h hides and shows the hints, and a reload keeps the choice", async ({ page }) => {
    await openHome(page);
    const nav = page.getByRole("listbox", { name: "Primary navigation" });
    const withHint = nav.getByRole("option", { name: "Books G B", exact: true });
    const withoutHint = nav.getByRole("option", { name: "Books", exact: true });
    await expect(withHint).toBeVisible();

    await page.keyboard.press("g");
    await page.keyboard.press("h");
    await expect(withoutHint).toBeVisible();

    await page.reload();
    await expect(withoutHint).toBeVisible();

    await page.keyboard.press("g");
    await page.keyboard.press("h");
    await expect(withHint).toBeVisible();
  });
});

test.describe("shortcuts help @wf:shell-help-dialog @sc:global.showHelp", () => {
  test.use({ library: "oneBookThreeChapters" });

  test("? opens help with focus inside, Tab contained, Esc returns focus", async ({ page }) => {
    await openHome(page);
    const row = page.getByRole("row", { name: SEED_BOOK.title });
    await expect(row).toBeVisible();
    await page.keyboard.press("1");
    await expect(row).toBeFocused();

    const dialog = await openHelp(page);
    await expectFocusWithin(dialog);
    await expect(dialog.getByRole("region", { name: "On this screen" })).toBeVisible();
    await expect(dialog.getByRole("region", { name: "On other screens" })).toBeVisible();
    await expectTabContained(page, dialog);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(row).toBeFocused();
  });

  test("? typed in the Chapter text is a question mark, not help", async ({ page }) => {
    await openSeedBook(page);
    const text = lastChapterText(page);

    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" Why?");

    await expect(text).toContainText(`${SEED_CHAPTERS[2].text} Why?`);
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
  });

  test("Mod labels read ⌘ and ⌥ on a Mac @mac-platform", async ({ page, mod }) => {
    await openHome(page);
    const dialog = await openHelp(page);
    const item = (text: string) => dialog.getByRole("listitem").filter({ hasText: text }).first();

    if (mod === "Meta") {
      await expect(item("Sync now")).toContainText("⌘");
      await expect(item("Sync now")).not.toContainText("Ctrl");
      await expect(item("Save version")).toContainText("⌥");
    } else {
      await expect(item("Sync now")).toContainText("Ctrl");
      await expect(item("Save version")).toContainText("Alt");
    }
  });
});

test.describe("help lists this screen's shortcuts @wf:shell-help-bound-per-screen", () => {
  test.use({ library: "oneBookThreeChapters" });

  test("Home lists Books; the Book Editor lists Editor", async ({ page }) => {
    await openHome(page);
    const home = await groupsOnThisScreen(page);
    expect(home).toContain("Books");
    expect(home).not.toContain("Editor");

    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(lastChapterText(page)).toBeFocused();
    await leaveChapterText(page);
    const editor = await groupsOnThisScreen(page);
    expect(editor).toContain("Editor");
    expect(editor).not.toContain("Books");
  });

  test("the Canvas gallery lists no Canvas tools; a Canvas does", async ({ page }) => {
    await openHome(page);
    await page.keyboard.press("g");
    await page.keyboard.press("c");
    await expect(page.getByRole("heading", { name: "Canvas", level: 1 })).toBeVisible();
    expect(await groupsOnThisScreen(page)).not.toContain("Canvas");

    await tabTo(page, page.getByRole("button", { name: "New canvas" }).first());
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    const canvas = await groupsOnThisScreen(page);
    expect(canvas).toContain("Canvas");
    expect(canvas).not.toContain("Books");
  });

  test("the Cover Designer lists Cover Designer shortcuts", async ({ page }) => {
    await openSeedBook(page);
    await page.keyboard.press("F6");
    await expectFocusWithin(page.getByRole("banner", { name: "Book title bar" }));
    await tabTo(page, page.getByRole("button", { name: "Design Cover" }), { max: 80 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/cover$/);
    await expect(page.getByRole("dialog", { name: "Templates" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Templates" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Cover Designer", level: 1 })).toBeVisible();

    const cover = await groupsOnThisScreen(page);
    expect(cover).toContain("Cover Designer");
    expect(cover).not.toContain("Books");
  });

  test("a Note lists Editor shortcuts, not Books", async ({ page }) => {
    await openHome(page);
    await newNoteByKeyboard(page);
    const note = await groupsOnThisScreen(page);
    expect(note).toContain("Editor");
    expect(note).not.toContain("Books");
  });
});

test.describe("Tutorial from help @wf:shell-help-start-tutorial", () => {
  test("Tutorial for this screen starts it with focus on the card's Next", async ({ page }) => {
    await openHome(page);
    const dialog = await openHelp(page);
    await tabTo(page, dialog.getByRole("button", { name: "Tutorial for this screen" }));
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    const card = page.getByRole("dialog", { name: "Your Books" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: "Next" })).toBeFocused();
  });
});

test.describe("last visited path @wf:shell-restore-last-path", () => {
  test("reopening the app at / lands back on the Note last open", async ({ page }) => {
    await openHome(page);
    await newNoteByKeyboard(page);
    const notePath = new URL(page.url()).pathname;

    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`${notePath}$`));
    await expect(page.getByRole("heading", { name: "Untitled note", level: 1 })).toBeVisible();
  });
});
