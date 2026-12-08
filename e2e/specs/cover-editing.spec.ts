// The SVG Cover Designer's editing workflows (issue #1113): Layer visibility,
// lock and stacking, nudging, aligning, the registered Cover shortcuts, text
// properties and the page background. Ported from the two deleted Cover specs
// to the SVG designer the app now ships, over `oneBookSvgCover`. Every step is
// driven by keyboard: the Layers card, its More actions menus and Properties.

import type { Page } from "@playwright/test";
import { openCoverLayers } from "../support/cover";
import { pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { SVG_COVER_LAYERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover" });

const stage = (page: Page) => page.getByRole("application", { name: "Cover" });
const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
const properties = (page: Page) => page.getByRole("region", { name: "Properties" });
// Every row has three more buttons whose labels also contain the Layer name
// (Hide, Lock, More actions), so the row button needs its full name and kind.
const layerRow = (
  page: Page,
  name: string,
  kind: "Cover Label" | "Cover Picture" | "Line" | "Fill"
) => layers(page).getByRole("button", { name: `${name} ${kind}`, exact: true });
const spin = (page: Page, name: string) =>
  properties(page).getByRole("spinbutton", { name, exact: true });
const rows = (page: Page) => page.getByTestId("cover-svg-layers").getByRole("listitem");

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
  await openCoverLayers(page);
  await expect(page.getByText(SVG_COVER_LAYERS.picture).first()).toBeVisible();
}

/** A reload drops the chrome's open cards, so Layers is shown again. */
async function reloadCover(page: Page): Promise<void> {
  await page.reload();
  await openCoverLayers(page);
}

async function selectTitle(page: Page): Promise<void> {
  await tabToEither(page, layerRow(page, SVG_COVER_LAYERS.title, "Cover Label"), { max: 60 });
  await page.keyboard.press("Enter");
}

async function openProperties(page: Page, name: string): Promise<void> {
  const trigger = layers(page).getByRole("button", { name: `More actions for ${name}` });
  await tabToEither(page, trigger, { max: 60 });
  await page.keyboard.press("Enter");
  const propertiesItem = page.getByRole("menuitem", { name: "Properties", exact: true });
  await pressUntilFocused(page, "ArrowDown", propertiesItem, { max: 10 });
  await page.keyboard.press("Enter");
  await expect(properties(page)).toBeVisible();
  // React Aria returns focus to the menu trigger the re-render replaced; Tab
  // into the stage so the next shortcut lands on the page, not a stale button.
  await tabTo(page, stage(page), { max: 60 });
}

async function saveCover(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
}

test.describe("Cover Layers", () => {
  test("hide and lock a Layer, move it up and down through More actions, and clear the selection @wf:cover-select-layer @sc:coverDesigner.bringForward @sc:coverDesigner.sendBackward @sc:coverDesigner.clearSelection", async ({
    page,
  }) => {
    await openSvgCover(page);
    const title = SVG_COVER_LAYERS.title;
    // The toggles rename themselves: Hide becomes Show, Lock becomes Unlock.
    const hide = page.getByRole("button", { name: `Hide ${title}`, exact: true });
    const lock = page.getByRole("button", { name: `Lock ${title}`, exact: true });
    const show = page.getByRole("button", { name: `Show ${title}`, exact: true });
    const unlock = page.getByRole("button", { name: `Unlock ${title}`, exact: true });

    const titleRow = layerRow(page, title, "Cover Label");
    const authorRow = layerRow(page, SVG_COVER_LAYERS.author, "Cover Label");
    const titleAboveAuthor = async () =>
      ((await titleRow.boundingBox())?.y ?? 0) < ((await authorRow.boundingBox())?.y ?? 0);
    // The card reads top-to-bottom: the author sits above the title.
    expect(await titleAboveAuthor()).toBe(false);

    const menu = (name: string) =>
      layers(page).getByRole("button", { name: `More actions for ${name}` });
    const move = async (item: string) => {
      await tabTo(page, menu(title), { max: 8 });
      await page.keyboard.press("Enter");
      // The item's name ends with its shortcut key ("Move up]"), so match the start.
      const menuitem = page.getByRole("menuitem", { name: new RegExp(`^${item}`) });
      await pressUntilFocused(page, "ArrowDown", menuitem, { max: 8 });
      await page.keyboard.press("Enter");
    };

    // A hidden Layer cannot be selected, so select and restack before hiding it.
    await selectTitle(page);
    await expect(titleRow).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("]");
    await expect.poll(titleAboveAuthor).toBe(true);
    await page.keyboard.press("[");
    await expect.poll(titleAboveAuthor).toBe(false);
    await page.keyboard.press("Escape");
    await expect(titleRow).not.toHaveAttribute("aria-current", "true");

    await tabToEither(page, hide, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(show).toHaveAttribute("aria-pressed", "true");
    await expect(lock).toHaveAttribute("aria-pressed", "false");
    await tabTo(page, lock, { max: 2 });
    await page.keyboard.press("Enter");
    await expect(unlock).toHaveAttribute("aria-pressed", "true");

    await move("Move up");
    await expect.poll(titleAboveAuthor).toBe(true);
    await move("Move down");
    await expect.poll(titleAboveAuthor).toBe(false);

    await saveCover(page);
    await reloadCover(page);
    await expect(show).toHaveAttribute("aria-pressed", "true");
    await expect(unlock).toHaveAttribute("aria-pressed", "true");
    await expect.poll(titleAboveAuthor).toBe(false);
  });
});

test.describe("Cover editing", () => {
  test("arrow nudges move X and Y by 1 px, by 10 px with Shift, and persist @wf:cover-nudge-position @sc:coverDesigner.nudgeUp @sc:coverDesigner.nudgeDown @sc:coverDesigner.nudgeLeft @sc:coverDesigner.nudgeRight @sc:coverDesigner.nudgeUpFar @sc:coverDesigner.nudgeDownFar @sc:coverDesigner.nudgeLeftFar @sc:coverDesigner.nudgeRightFar", async ({
    page,
  }) => {
    await openSvgCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);

    const x = spin(page, "X");
    const y = spin(page, "Y");
    const x0 = Number(await x.inputValue());
    const y0 = Number(await y.inputValue());

    for (const [key, field, from, delta] of [
      ["ArrowRight", x, x0, 1],
      ["ArrowLeft", x, x0, 0],
      ["ArrowDown", y, y0, 1],
      ["ArrowUp", y, y0, 0],
      ["Shift+ArrowRight", x, x0, 10],
      ["Shift+ArrowLeft", x, x0, 0],
      ["Shift+ArrowDown", y, y0, 10],
      ["Shift+ArrowUp", y, y0, 0],
    ] as const) {
      await page.keyboard.press(key);
      await expect(field).toHaveValue(String(from + delta));
    }

    await saveCover(page);
    await reloadCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);
    await expect(spin(page, "X")).toHaveValue(String(x0));
    await expect(spin(page, "Y")).toHaveValue(String(y0));
  });

  test("the six Align buttons place the title Label on each edge and the last one persists @wf:cover-align @sc:coverDesigner.alignLeft @sc:coverDesigner.alignHCenter @sc:coverDesigner.alignRight @sc:coverDesigner.alignTop @sc:coverDesigner.alignVCenter @sc:coverDesigner.alignBottom", async ({
    page,
  }) => {
    await openSvgCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);

    const x = spin(page, "X");
    const y = spin(page, "Y");
    const width = Number(await spin(page, "Width").inputValue());
    const height = Number(await spin(page, "Height").inputValue());
    const align = (name: string) => page.getByRole("button", { name, exact: true });
    const press = async (name: string, max = 4) => {
      await tabTo(page, align(name), { max });
      await page.keyboard.press("Enter");
    };

    await press("Align left", 90);
    await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(0, 0);
    await press("Center horizontally");
    await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo((1800 - width) / 2, 0);
    await press("Align right");
    await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(1800 - width, 0);
    await press("Align top");
    await expect.poll(async () => Number(await y.inputValue())).toBeCloseTo(0, 0);
    await press("Center vertically");
    await expect.poll(async () => Number(await y.inputValue())).toBeCloseTo((2700 - height) / 2, 0);
    await press("Align bottom");
    await expect.poll(async () => Number(await y.inputValue())).toBeCloseTo(2700 - height, 0);

    await saveCover(page);
    await reloadCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);
    await expect
      .poll(async () => Number(await spin(page, "X").inputValue()))
      .toBeCloseTo(1800 - width, 0);
    await expect
      .poll(async () => Number(await spin(page, "Y").inputValue()))
      .toBeCloseTo(2700 - height, 0);
  });

  test("Mod+D duplicates, Delete removes, Mod+Z and Mod+Shift+Z step the Layer count, and Mod+S saves @wf:cover-shortcuts @sc:common.save @sc:common.delete @sc:common.undo @sc:common.redo @sc:coverDesigner.duplicate", async ({
    page,
  }) => {
    await openSvgCover(page);
    await selectTitle(page);
    await expect(rows(page)).toHaveCount(3);

    await page.keyboard.press("ControlOrMeta+d");
    await expect(rows(page)).toHaveCount(4);
    await page.keyboard.press("Delete");
    await expect(rows(page)).toHaveCount(3);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows(page)).toHaveCount(4);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(rows(page)).toHaveCount(3);

    await saveCover(page);
    await reloadCover(page);
    await expect(rows(page)).toHaveCount(3);
  });

  test("Rotation and Opacity change and survive a save and reload @wf:cover-properties", async ({
    page,
  }) => {
    await openSvgCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);

    const rotation = spin(page, "Rotation");
    const opacity = spin(page, "Opacity (%)");
    await tabTo(page, rotation, { max: 60 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("30");
    await page.keyboard.press("Enter");
    await expect(rotation).toHaveValue("30");
    await tabTo(page, opacity, { max: 6 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("80");
    await page.keyboard.press("Enter");
    await expect(opacity).toHaveValue("80");

    await saveCover(page);
    await reloadCover(page);
    await selectTitle(page);
    await openProperties(page, SVG_COVER_LAYERS.title);
    await expect(spin(page, "Rotation")).toHaveValue("30");
    await expect(spin(page, "Opacity (%)")).toHaveValue("80");
  });

  test("a Background color set with no Layer selected survives a save and reload @wf:cover-background", async ({
    page,
  }) => {
    await openSvgCover(page);
    await openProperties(page, SVG_COVER_LAYERS.title);
    await page.keyboard.press("Escape");
    await expect(properties(page).getByRole("heading", { name: "Page" })).toBeVisible();

    const color = page.getByRole("button", { name: "Background color", exact: true });
    await tabTo(page, color, { max: 60 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Background color" });
    await expect(picker).toBeVisible();
    const hex = picker.getByRole("textbox", { name: "Hex color", exact: true });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#E94560");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(color.locator("span")).toHaveAttribute("style", /233, 69, 96|#E94560/i);

    await saveCover(page);
    await reloadCover(page);
    await openProperties(page, SVG_COVER_LAYERS.title);
    await page.keyboard.press("Escape");
    await expect(color.locator("span")).toHaveAttribute("style", /233, 69, 96|#E94560/i);
  });
});
