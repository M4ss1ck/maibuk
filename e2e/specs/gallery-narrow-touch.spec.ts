import type { Page } from "@playwright/test";
import { galleryCollection } from "../support/gallery-layout";
import { boxOf } from "../support/layout";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";
import { longPress } from "../support/touch";

const NARROW = { width: 390, height: 844 };
const ALL_LISTS = { books: "list", notes: "list", canvas: "list", presentations: "list" } as const;
const grid = (page: Page, name: string) => page.getByRole("grid", { name, exact: true });
const row = (page: Page, name: string, title: string) =>
  grid(page, name).getByRole("row", { name: new RegExp(`^${title}`) });

async function openNarrowList(page: Page, route: string) {
  await seedSettings(page, { galleryLayouts: ALL_LISTS });
  await page.goto(route);
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
}

test.describe("the narrow List by touch @touch @wf:gallery-narrow", () => {
  test.use({ library: "fullGalleries", viewport: NARROW });

  test("a tap on ⋯ opens the Item Menu", async ({ page }) => {
    await openNarrowList(page, "/notes");
    await page.getByRole("button", { name: "More actions for Keeper's Log", exact: true }).tap();
    await expect(page.getByRole("menu", { name: "More actions for Keeper's Log" })).toBeVisible();
  });

  test("a long press on the row opens the Item Menu and does not open the Note", async ({
    page,
  }) => {
    await openNarrowList(page, "/notes");
    await longPress(page, row(page, "Notes", "Keeper's Log"));
    await expect(page.getByRole("menu", { name: "More actions for Keeper's Log" })).toBeVisible();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("a tap on the row opens the Note", async ({ page }) => {
    await openNarrowList(page, "/notes");
    await row(page, "Notes", "Keeper's Log").getByRole("gridcell").first().tap();
    await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
  });

  test("the Books toolbar targets are at least 44px on a coarse pointer", async ({ page }) => {
    await openNarrowList(page, "/");
    const buttons = await page
      .getByRole("toolbar", { name: "Book actions" })
      .getByRole("button")
      .all();
    expect(buttons.length).toBeGreaterThanOrEqual(5);
    for (const button of buttons) {
      const box = await boxOf(button);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
  });
});
