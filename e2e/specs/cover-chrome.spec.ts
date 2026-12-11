import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { tabTo, tabToEither } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover" });

const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
const properties = (page: Page) => page.getByRole("region", { name: "Properties" });
const stage = (page: Page) => page.getByRole("application", { name: "Cover" });
const belt = (page: Page) => page.getByRole("group", { name: "Cover tools" });
const layersToggle = (page: Page) => page.getByRole("button", { name: "Layers", exact: true });
const overflow = (page: Page) => page.getByRole("dialog", { name: "More controls" });
const toolButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openCover(page: Page): Promise<void> {
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+$/);
  await page.keyboard.press("Escape");
  await tabTo(page, page.getByRole("button", { name: "Design Cover", exact: true }), {
    max: 40,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
  await expect(stage(page)).toBeVisible();
}

function boxOf(locator: ReturnType<Page["locator"]>) {
  return locator.boundingBox();
}

test.describe("Cover chrome @wf:cover-chrome-layout", () => {
  test("the eight slots hold the Maps layout: pills, belt, cards and zoom", async ({ page }) => {
    await openCover(page);
    const viewport = page.viewportSize() ?? { width: 1280, height: 800 };

    const back = await boxOf(page.getByRole("button", { name: "Back", exact: true }));
    const beltBox = await boxOf(belt(page));
    const zoom = await boxOf(page.getByTestId("cover-svg-zoom-percent").locator(".."));
    const pill = await boxOf(page.getByRole("button", { name: "Templates", exact: true }));
    expect(back).not.toBeNull();
    expect(beltBox).not.toBeNull();
    expect(zoom).not.toBeNull();
    expect(pill).not.toBeNull();
    expect(back!.x).toBeLessThan(viewport.width / 3);
    expect(back!.y).toBeLessThan(viewport.height / 4);
    expect(beltBox!.x).toBeLessThan(viewport.width / 3);
    expect(beltBox!.y).toBeGreaterThan(viewport.height / 4);
    expect(zoom!.x).toBeGreaterThan(viewport.width / 2);
    expect(zoom!.y).toBeGreaterThan(viewport.height / 2);
    expect(pill!.x).toBeGreaterThan(viewport.width / 2);
    expect(pill!.y).toBeLessThan(viewport.height / 4);
    const stageBox = await boxOf(stage(page));
    expect(stageBox!.width).toBeGreaterThan(viewport.width * 0.9);
    expect(stageBox!.height).toBeGreaterThan(viewport.height * 0.9);

    for (const name of [
      "Select tool",
      "Hand tool",
      "Text tool",
      "Pencil tool",
      "Pen tool",
      "Bucket tool",
      "Ellipse tool",
      "Rectangle tool",
      "Polygon tool",
      "Eraser tool",
      "Insert image",
    ]) {
      await expect(toolButton(page, name)).toBeVisible();
    }
    await expect(layersToggle(page)).toBeVisible();

    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("i");
    await expect(toolButton(page, "Insert image")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Upload picture", exact: true })).toBeVisible();
    await page.keyboard.press("v");
    await expect(page.getByRole("button", { name: "Upload picture", exact: true })).toHaveCount(0);

    await capture(page, "cover-chrome-designer");
  });

  test("a phone folds the top-right pill into one overflow popover @touch", async ({ page }) => {
    await page.goto("/");
    const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
    await expect(card).toHaveCount(1);
    await page.keyboard.press("1");
    await expect(card).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Design Cover", exact: true }).tap();
    await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);

    const viewport = page.viewportSize() ?? { width: 412, height: 839 };
    const beltBox = (await boxOf(belt(page)))!;
    expect(beltBox.y).toBeGreaterThan(viewport.height / 2);

    await expect(
      page.getByRole("button", { name: "Open command palette", exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "More controls", exact: true }).tap();
    for (const name of ["Templates", "Export", "Saved"]) {
      await expect(overflow(page).getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(overflow(page).getByRole("button", { name: /Cover Size Preset$/ })).toBeVisible();
    await capture(page, "cover-chrome-phone");
  });

  test("the page size control keeps its value and arrow on one line", async ({ page }) => {
    await openCover(page);
    const size = page.getByRole("button", { name: /Cover Size Preset$/ });
    await expect(size).toBeVisible();
    const value = await boxOf(size.locator("span").first());
    const arrow = await boxOf(size.locator("svg").first());
    const control = await boxOf(size);
    expect(value).not.toBeNull();
    expect(arrow).not.toBeNull();
    expect(control).not.toBeNull();
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(middle(value!) - middle(arrow!))).toBeLessThanOrEqual(2);
    expect(control!.height).toBeLessThan(16);
  });

  test("the collapsed Properties button explains itself in a tooltip", async ({ page }) => {
    await openCover(page);
    const minimise = page.getByRole("button", { name: "Minimise Properties", exact: true });
    await tabTo(page, minimise, { max: 80 });
    await page.keyboard.press("Enter");
    const restore = page.getByRole("button", { name: "Restore Properties", exact: true });
    await expect(restore).toBeVisible();
    await tabTo(page, restore, { max: 80 });
    await expect(page.getByRole("tooltip").filter({ hasText: "Restore Properties" })).toBeVisible();
  });
});

test.describe("Cover Layers toggle @wf:cover-layers-toggle", () => {
  test("Layers is shut until the belt toggle opens it, and its own buttons shut it", async ({
    page,
  }) => {
    await openCover(page);
    await expect(layers(page)).toHaveCount(0);
    await expect(layersToggle(page)).toHaveAttribute("aria-pressed", "false");

    await tabToEither(page, layersToggle(page), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(layers(page)).toBeVisible();
    await expect(layersToggle(page)).toHaveAttribute("aria-pressed", "true");

    await expect(layers(page).locator("[data-cover-expand]")).toBeHidden();

    const close = layers(page).getByRole("button", { name: "Close Layers", exact: true });
    await tabTo(page, close, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(layers(page)).toHaveCount(0);
    await expect(layersToggle(page)).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("Cover Properties defaults @wf:cover-properties-defaults", () => {
  test("with no selection the card follows the tool: defaults while drawing, the Page under Select", async ({
    page,
  }) => {
    await openCover(page);
    await expect(properties(page).getByRole("heading", { name: "Page" })).toBeVisible();
    await expect(
      properties(page).getByRole("button", { name: "Background color", exact: true })
    ).toBeVisible();

    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("p");
    await expect(properties(page).getByRole("heading", { name: "Tool defaults" })).toBeVisible();
    const width = properties(page).getByRole("spinbutton", { name: "Stroke width" });
    await expect(width).toHaveValue("4");
    await expect(width).toBeEnabled();
    await tabTo(page, width, { max: 60 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("7.5");
    await page.keyboard.press("Enter");
    await expect(width).toHaveValue("7.5");
    await tabToEither(page, stage(page), { max: 60 });
    await expect(
      properties(page).getByRole("button", { name: "Stroke color", exact: true })
    ).toBeVisible();
    await expect(properties(page).getByRole("button", { name: "Fill", exact: true })).toHaveCount(
      0
    );
    await page.keyboard.press("b");
    await expect(properties(page).getByRole("button", { name: "Fill", exact: true })).toBeVisible();

    await page.keyboard.press("v");
    await expect(properties(page).getByRole("heading", { name: "Page" })).toBeVisible();
  });
});
