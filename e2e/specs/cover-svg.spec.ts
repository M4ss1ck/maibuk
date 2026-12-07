// The SVG Cover Designer (issue #1110), reached only with the ADR 0044
// developer switch. The seed holds a v1 Cover with two Cover Labels and a Cover
// Picture; every step is driven by keyboard, and the outcomes are the Layers
// and Properties cards and the zoom percent beside the zoom buttons.

import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { SVG_COVER_LAYERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover", svgCoverDesigner: true });

const stage = (page: Page) => page.getByRole("application", { name: "Cover" });
const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
// Every row has three more buttons whose labels also contain the Layer name
// (Hide, Lock, More actions), so the row button needs its full name and kind.
const layerRow = (page: Page, name: string, kind: "Cover Label" | "Cover Picture") =>
  layers(page).getByRole("button", { name: `${name} ${kind}`, exact: true });
// The percent is a dynamic span with no role or accessible name; the zoom
// buttons beside it are the only labelled controls in that toolbar.
const zoomPercent = (page: Page) => page.getByText(/^\d+%$/);
// The page is drawn inside an aria-hidden svg, so it can have no accessible name.
const pageShadow = (page: Page) => page.getByTestId("cover-page-shadow");

async function openSvgCover(page: Page): Promise<void> {
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+$/);
  // Escape hands focus to the Chapter list pane, above which the title bar sits.
  await page.keyboard.press("Escape");
  await tabTo(page, page.getByRole("button", { name: "Design Cover", exact: true }), {
    max: 40,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
  // Both designers list the seeded Picture by name once the Cover is drawn, so
  // the capture below shows the same Cover in Fabric (base) and SVG (branch).
  await expect(page.getByText(SVG_COVER_LAYERS.picture).first()).toBeVisible();
  await capture(page, "cover-svg-designer");
  await expect(layers(page)).toBeVisible();
}

async function openProperties(page: Page, name: string): Promise<void> {
  const trigger = layers(page).getByRole("button", { name: `More actions for ${name}` });
  await tabTo(page, trigger, { max: 12 });
  await page.keyboard.press("Enter");
  const propertiesItem = page.getByRole("menuitem", { name: "Properties" });
  await pressUntilFocused(page, "ArrowDown", propertiesItem, { max: 10 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Properties" })).toBeVisible();
  // React Aria returns focus to the menu trigger the re-render replaced; Tab
  // into the stage so the next shortcut lands on the page, not a stale button.
  await tabTo(page, stage(page), { max: 60 });
}

test.describe("SVG Cover Designer @wf:cover-svg-designer", () => {
  test("the developer switch opens the SVG page and the Layers card lists Cover Labels and a Cover Picture", async ({
    page,
  }) => {
    await openSvgCover(page);
    // Unlike the Fabric designer, this page has no "Cover Designer" h1.
    await expect(page.getByRole("heading", { name: "Cover Designer", level: 1 })).toHaveCount(0);
    await expect(layers(page).getByRole("heading", { name: "Layers" })).toBeVisible();
    for (const name of [SVG_COVER_LAYERS.title, SVG_COVER_LAYERS.author]) {
      await expect(layerRow(page, name, "Cover Label")).toContainText("Cover Label");
    }
    await expect(layerRow(page, SVG_COVER_LAYERS.picture, "Cover Picture")).toContainText(
      "Cover Picture"
    );
  });

  test("Enter on a Layers card row selects the Layer and opens its Properties", async ({
    page,
  }) => {
    await openSvgCover(page);
    const row = layerRow(page, SVG_COVER_LAYERS.picture, "Cover Picture");
    await tabTo(page, row, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(row).toHaveAttribute("aria-current", "true");
    await openProperties(page, SVG_COVER_LAYERS.picture);
    await expect(page.getByRole("spinbutton", { name: "Rotation" })).toHaveValue("0");
  });

  test("period and comma turn the selected Layer and the Rotation field follows @sc:coverDesigner.turnRight @sc:coverDesigner.turnLeft", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, layerRow(page, SVG_COVER_LAYERS.title, "Cover Label"), { max: 60 });
    await page.keyboard.press("Enter");
    await openProperties(page, SVG_COVER_LAYERS.title);
    const rotation = page.getByRole("spinbutton", { name: "Rotation" });
    await expect(rotation).toHaveValue("0");
    await page.keyboard.press(".");
    await expect(rotation).toHaveValue("15");
    await page.keyboard.press(",");
    await expect(rotation).toHaveValue("0");
  });

  test("v and h switch tools and flip aria-pressed on Select tool and Hand tool @sc:coverDesigner.toolHand @sc:coverDesigner.toolSelect", async ({
    page,
  }) => {
    await openSvgCover(page);
    const select = page.getByRole("button", { name: "Select tool", exact: true });
    const hand = page.getByRole("button", { name: "Hand tool", exact: true });
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(hand).toHaveAttribute("aria-pressed", "false");
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("h");
    await expect(hand).toHaveAttribute("aria-pressed", "true");
    await expect(select).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("v");
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(hand).toHaveAttribute("aria-pressed", "false");
  });

  test("Mod+= zooms to 125% and Mod+0 fits back to 100% @sc:coverDesigner.zoomFit", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("ControlOrMeta+0");
    await expect(zoomPercent(page)).toHaveText("100%");
    await page.keyboard.press("ControlOrMeta+=");
    await expect(zoomPercent(page)).toHaveText("125%");
    await page.keyboard.press("ControlOrMeta+0");
    await expect(zoomPercent(page)).toHaveText("100%");
  });

  test("Alt+Arrows move the page on screen by one pan step each way @sc:coverDesigner.panLeft @sc:coverDesigner.panRight @sc:coverDesigner.panUp @sc:coverDesigner.panDown", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    const box = async () => {
      const rect = await pageShadow(page).boundingBox();
      if (rect === null) throw new Error("the Cover page is not on screen");
      return { x: Math.round(rect.x), y: Math.round(rect.y) };
    };
    const start = await box();
    // PAN_STEP_PX (stage-view.ts): the view moves, so the page moves the other way.
    for (const [key, dx, dy] of [
      ["Alt+ArrowLeft", 80, 0],
      ["Alt+ArrowRight", 0, 0],
      ["Alt+ArrowUp", 0, 80],
      ["Alt+ArrowDown", 0, 0],
    ] as const) {
      await page.keyboard.press(key);
      await expect.poll(box).toEqual({ x: start.x + dx, y: start.y + dy });
    }
    await expect(zoomPercent(page)).toHaveText("100%");
  });
});
