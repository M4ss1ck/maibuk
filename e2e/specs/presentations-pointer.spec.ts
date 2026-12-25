import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { tabTo } from "../support/keyboard";
import { dragOnto, rightClick } from "../support/pointer";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const slides = (page: Page) => page.getByRole("grid", { name: "Slides" }).getByRole("row");

test.describe("Slide menus and drag by mouse", () => {
  test("right-click a layer and the background, and drag a Slide @pointer @wf:presentations-menus", async ({
    page,
    mod,
  }) => {
    await page.goto("/presentations");
    await tabTo(page, page.getByRole("button", { name: "New Presentation" }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "New Presentation" })).toBeVisible();
    await page.keyboard.type("Pointer");
    await page.keyboard.press("Enter");
    await expect(slides(page)).toHaveCount(1);
    await page.keyboard.press(`${mod}+m`);
    await page.keyboard.press(`${mod}+m`);
    await expect(slides(page)).toHaveCount(3);

    const stage = page.getByRole("application", { name: "Slide" });
    const label = stage.locator("[data-layer-id]").first();
    await rightClick(page, label);
    const layerMenu = page.getByRole("menu", { name: /^More actions for/ });
    await expect(layerMenu).toBeVisible();
    await expect(layerMenu).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("menuitem", { name: "vibrant red", exact: true })).toBeVisible();
    await capture(page, "presentations-layer-menu");
    await page.keyboard.type("vibrant red");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(stage.locator('[fill="#ef4444" i]').first()).toBeAttached();

    await rightClick(page, stage, { x: 0.5, y: 0.9 });
    await expect(page.getByRole("menu", { name: "Actions for this Slide" })).toBeVisible();
    await capture(page, "presentations-background-menu");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await expect(slides(page).nth(2)).toHaveAttribute("aria-selected", "true");
    await dragOnto(page, slides(page).nth(2), slides(page).nth(0));
    await expect(slides(page).nth(0)).toHaveAttribute("aria-selected", "true");
  });
});
