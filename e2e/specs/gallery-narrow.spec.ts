import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { boxOf, isCutShort } from "../support/layout";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const NARROW = { width: 390, height: 844 };
const ALL_LISTS = { books: "list", notes: "list", canvas: "list", presentations: "list" } as const;

const GALLERIES = [
  { name: "Books", grid: "Books", route: "/", title: "Winter Light", second: "Draft · 45 words" },
  {
    name: "Notes",
    grid: "Notes",
    route: "/notes",
    title: "Keeper's Log",
    second: "The lamp holds through the gale.",
  },
  { name: "Canvas", grid: "Canvases", route: "/canvas", title: "Map", second: "4 nodes" },
  {
    name: "Presentations",
    grid: "Presentations",
    route: "/presentations",
    title: "Harbor Deck",
    second: "6 Slides",
  },
] as const;

const grid = (page: Page, name: string) => page.getByRole("grid", { name, exact: true });
const row = (page: Page, name: string, title: string) =>
  grid(page, name).getByRole("row", { name: new RegExp(`^${title}`) });

async function openNarrowList(page: Page, route: string, language?: "es") {
  await seedSettings(page, { galleryLayouts: ALL_LISTS, ...(language ? { language } : {}) });
  await page.goto(route);
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
}

test.describe("the narrow Lists @wf:gallery-narrow", () => {
  test.use({ library: "fullGalleries", viewport: NARROW });

  for (const gallery of GALLERIES) {
    test(`${gallery.name} at 390px: no header row, a second line, and a capture`, async ({
      page,
    }) => {
      await openNarrowList(page, gallery.route);
      const header = grid(page, gallery.grid).getByRole("row").first();
      expect((await boxOf(header)).height).toBeLessThanOrEqual(1);
      await expect(row(page, gallery.grid, gallery.title)).toContainText(gallery.second);
      await capture(page, `gallery-narrow-${gallery.name.toLowerCase()}`);
    });
  }

  test("the Books toolbar buttons sit on one row inside the 390px width in Spanish", async ({
    page,
  }) => {
    await openNarrowList(page, "/", "es");
    const toolbar = page.getByRole("toolbar", { name: /Acciones|libro/i });
    const buttons = toolbar.getByRole("button").filter({ hasNotText: /descar|download/i });
    const centres: number[] = [];
    for (const button of await buttons.all()) {
      const box = await boxOf(button);
      centres.push(box.y + box.height / 2);
      expect(box.x + box.width).toBeLessThanOrEqual(NARROW.width);
    }
    expect(centres.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(8);
  });
});

for (const { language, inProgress } of [
  { language: "en", inProgress: "In Progress" },
  { language: "es", inProgress: "En Progreso" },
] as const) {
  test.describe(`Books in the default desktop window, ${language} @wf:gallery-narrow`, () => {
    test.use({ library: "fullGalleries", viewport: { width: 1200, height: 800 } });

    test(`${language}: the toolbar is one row and the Status control is not cut`, async ({
      page,
    }) => {
      await seedSettings(page, {
        galleryLayouts: ALL_LISTS,
        ...(language === "es" ? { language } : {}),
      });
      await page.goto("/");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
      const centres: number[] = [];
      for (const button of await page.getByRole("toolbar").first().getByRole("button").all()) {
        const box = await boxOf(button);
        centres.push(box.y + box.height / 2);
      }
      expect(centres.length).toBeGreaterThanOrEqual(5);
      expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(8);

      const cell = page.getByRole("gridcell").filter({ hasText: inProgress }).last();
      const cellBox = await boxOf(cell);
      const controlBox = await boxOf(cell.getByRole("button"));
      expect(controlBox.x + controlBox.width).toBeLessThanOrEqual(cellBox.x + cellBox.width);
    });
  });
}

test.describe("Long names in the default desktop window @wf:gallery-narrow", () => {
  test.use({ library: "fullGalleries", viewport: { width: 1200, height: 800 } });

  test("the Book control and the Tags stay inside their cells", async ({ page }) => {
    await seedSettings(page, { galleryLayouts: ALL_LISTS });
    await page.goto("/presentations");
    const presentation = page.getByRole("row", { name: /Harbor Deck/ });
    const control = presentation.getByRole("button", { name: /Lighthouse Keeper/ });
    const chevron = await boxOf(control.locator("svg"));
    const controlBox = await boxOf(control);
    const bookCell = await boxOf(
      presentation.getByRole("gridcell").filter({ hasText: "The Lighthouse Keeper" })
    );
    expect(controlBox.x + controlBox.width).toBeLessThanOrEqual(bookCell.x + bookCell.width);
    expect(chevron.x + chevron.width).toBeLessThanOrEqual(controlBox.x + controlBox.width);

    for (const short of ["Workshop", "Reading Tour", "Fundraiser"]) {
      const row = page.getByRole("row", { name: new RegExp(short) });
      expect(await isCutShort(row.getByRole("button", { name: `Book of ${short}` }))).toBe(false);
    }

    await page.goto("/notes");
    const tagsCell = page
      .getByRole("row", { name: /Storm watch/ })
      .getByRole("gridcell")
      .filter({ hasText: "research" });
    const tagsBox = await boxOf(tagsCell);
    const firstTag = tagsCell.getByText("research", { exact: true }).first();
    expect(await isCutShort(firstTag)).toBe(false);
    const more = await boxOf(tagsCell.getByText(/^\+[1-5]$/));
    expect(more.x + more.width).toBeLessThanOrEqual(tagsBox.x + tagsBox.width);
  });
});
