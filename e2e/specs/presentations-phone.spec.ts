import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { expect, test } from "../support/test";
import { longPress } from "../support/touch";

test.use({ library: "oneBookThreeChapters" });

const slides = (page: Page) => page.getByRole("grid", { name: "Slides" }).getByRole("row");
const createDialog = (page: Page) => page.getByRole("dialog", { name: "New Presentation" });
const position = (page: Page, number: number, count: number) =>
  page.getByText(`Slide ${number} of ${count}`, { exact: true });

test.describe("Presentations on a phone @touch @wf:presentations-touch", () => {
  test("create, reorder and present by touch @touch", async ({ page }) => {
    await page.goto("/presentations");
    await page.getByRole("button", { name: "New Presentation" }).tap();
    await createDialog(page).getByRole("button", { name: "Create", exact: true }).tap();
    await expect(slides(page)).toHaveCount(1);

    await page.getByRole("button", { name: "Duplicate Slide" }).tap();
    await expect(slides(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Move Slide up" }).tap();
    await expect(slides(page).nth(0)).toHaveAttribute("aria-selected", "true");

    await longPress(page, slides(page).nth(1).locator("img"));
    await expect(page.getByRole("menu", { name: "Actions for Slide 2" })).toBeVisible();
    await capture(page, "presentations-phone-slide-menu");
    await page.getByRole("menuitem", { name: "Move Slide up" }).tap();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(slides(page).nth(0)).toHaveAttribute("aria-selected", "true");
    await longPress(
      page,
      page.getByRole("application", { name: "Slide" }).locator("[data-layer-id]").first()
    );
    await expect(page.getByRole("menu", { name: /^More actions for/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await page.getByRole("button", { name: /^More/ }).tap();
    await page.getByRole("button", { name: "Present", exact: true }).tap();
    await expect(position(page, 1, 2)).toBeAttached();
    const stage = page.getByTestId("audience");
    const box = await stage.boundingBox();
    if (!box) throw new Error("no stage");
    await stage.tap({ position: { x: box.width * 0.8, y: box.height / 2 } });
    await expect(position(page, 2, 2)).toBeAttached();
    await page.getByRole("button", { name: "Show Speaker notes" }).tap();
    await expect(page.getByRole("timer")).toBeVisible();
    await capture(page, "presentations-phone-present");
    await page.getByRole("button", { name: "Stop presenting" }).tap();
    await expect(page).toHaveURL(/\/presentations\/[\w-]+$/);
  });
});
