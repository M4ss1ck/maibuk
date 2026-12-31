import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

interface SmallGallery {
  name: string;
  route: string;
  card: string;
  item: RegExp;
  control: string;
  menu: "dialog" | "menu";
}

const GALLERIES: SmallGallery[] = [
  {
    name: "Books",
    route: "/",
    card: "The Complete and Unabridged",
    item: /\/book\/[\w-]+$/,
    control: "Change status of The Complete and Unabridged",
    menu: "dialog",
  },
  {
    name: "Notes",
    route: "/notes",
    card: "Keeper's Log",
    item: /\/notes\/[\w-]+$/,
    control: "More actions for Keeper's Log",
    menu: "menu",
  },
  {
    name: "Canvas",
    route: "/canvas",
    card: "Map",
    item: /\/canvas\/[\w-]+$/,
    control: "More actions for Map",
    menu: "menu",
  },
  {
    name: "Presentations",
    route: "/presentations",
    card: "Harbor Deck",
    item: /\/presentations\/[\w-]+$/,
    control: "More actions for Harbor Deck",
    menu: "menu",
  },
];

const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const cardRow = (page: Page, title: string) =>
  page.getByRole("grid").getByRole("row", { name: title });

async function reachLayout(page: Page, route: string, name: string) {
  if (route === "/") {
    await tabTo(page, page.getByRole("button", { name: /^Filter by status/ }), { max: 60 });
    await pressUntilFocused(page, "ArrowRight", layoutButton(page, name), { max: 10 });
  } else {
    await tabTo(page, layoutButton(page, name), { max: 60 });
  }
  await page.keyboard.press("Enter");
}

async function openGallery(page: Page, route: string, layout: "cards" | "small") {
  await seedSettings(page, {
    galleryLayouts: { books: layout, notes: layout, canvas: layout, presentations: layout },
  });
  await page.goto(route);
  await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", layout);
}

for (const gallery of GALLERIES) {
  test.describe(`${gallery.name} small cards @wf:gallery-small-cards @sc:common.zoomOut`, () => {
    test.use({ library: "fullGalleries" });

    test(`${gallery.name}: Cards keeps the same card focused in Small cards, and Enter opens it`, async ({
      page,
    }) => {
      await openGallery(page, gallery.route, "cards");
      await reachLayout(page, gallery.route, "Cards");
      await tabTo(page, cardRow(page, gallery.card), { max: 10 });

      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
      await expect(page.locator(":focus")).toContainText(gallery.card);

      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(gallery.item);
    });

    test(`${gallery.name}: the card's ${gallery.menu === "dialog" ? "Status" : "⋯"} opens by keyboard in Small cards`, async ({
      page,
    }) => {
      await openGallery(page, gallery.route, "small");
      await reachLayout(page, gallery.route, "Small cards");
      await tabTo(page, cardRow(page, gallery.card), { max: 10 });
      const control = page.getByRole("button", { name: new RegExp(gallery.control) }).first();
      await tabTo(page, control, { max: 10 });

      await page.keyboard.press("Enter");
      const menu = page.getByRole(gallery.menu, { name: new RegExp(gallery.control) });
      await expect(menu).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expectFocusWithin(cardRow(page, gallery.card));
    });

    test(`${gallery.name}: the small cards pass axe and are captured`, async ({ page }) => {
      await openGallery(page, gallery.route, "cards");
      await reachLayout(page, gallery.route, "Small cards");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
      await expectNoAxeViolations(page.mainFrame(), [], "[data-gallery-layout]");
      await capture(page, `gallery-small-cards-${gallery.name.toLowerCase()}`);
    });
  });
}

test.describe("Notes small cards: Shift+F10 @wf:gallery-small-cards", () => {
  test.use({ library: "fullGalleries" });

  test("Shift+F10 opens the Item Menu on a Small card, also after opening a Note and going back", async ({
    page,
  }) => {
    const notes = GALLERIES[1];
    await openGallery(page, notes.route, "small");
    await reachLayout(page, notes.route, "Small cards");
    await tabTo(page, cardRow(page, notes.card), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(notes.item);
    await page.keyboard.press("Escape");
    await expect(page.locator(":focus")).toHaveCount(0);
    await page.keyboard.press("Backspace");
    await expect(page).toHaveURL(/\/notes$/);
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
    await tabTo(page, cardRow(page, notes.card), { max: 60 });

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: notes.control });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expectFocusWithin(cardRow(page, notes.card));
  });
});

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`the default Cards at ${width}px @wf:gallery-small-cards`, () => {
    test.use({ library: "fullGalleries", viewport: { width, height } });

    for (const gallery of GALLERIES) {
      test(`${gallery.name} opens in Cards at ${width}px`, async ({ page }) => {
        await page.goto(gallery.route);
        await expect(page.getByText(gallery.card).first()).toBeVisible();
        await capture(page, `gallery-cards-${gallery.name.toLowerCase()}-${width}`);
        await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      });
    }
  });
}
