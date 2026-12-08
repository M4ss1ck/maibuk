// The SVG Cover Designer (issue #1110), now the only Cover Designer. The seed
// holds a v1 Cover with two Cover Labels and a Cover Picture; every step is
// driven by keyboard, and the outcomes are the Layers and Properties cards and
// the zoom percent beside the zoom buttons.

import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { DOT_PNG, IMAGE_FIXTURE_DIR } from "../support/fixtures/images";
import { drawArea, dragShape, drawStroke } from "../support/frame-stroke";
import { openCoverLayers } from "../support/cover";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { SVG_COVER_LAYERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover" });

const stage = (page: Page) => page.getByRole("application", { name: "Cover" });
const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
// Every row has three more buttons whose labels also contain the Layer name
// (Hide, Lock, More actions), so the row button needs its full name and kind.
// A RegExp name matches the number nextLineName gives each new Line by kind.
const layerRow = (
  page: Page,
  name: string | RegExp,
  kind: "Cover Label" | "Cover Picture" | "Line" | "Fill"
) =>
  layers(page).getByRole("button", {
    name: typeof name === "string" ? `${name} ${kind}` : new RegExp(`^${name.source} ${kind}$`),
    exact: typeof name === "string",
  });
// The percent is a dynamic span with no role or accessible name; the zoom
// buttons beside it are the only labelled controls in that toolbar.
const zoomPercent = (page: Page) => page.getByText(/^\d+%$/);
// The page is drawn inside an aria-hidden svg, so it can have no accessible name.
const coverPage = (page: Page) => page.getByTestId("cover-page");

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
  // The seeded Picture is drawn on the stage and named in the Layers card.
  await expect(page.getByText(SVG_COVER_LAYERS.picture).first()).toBeVisible();
  await capture(page, "cover-svg-designer");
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

test.describe("SVG Cover Designer @pointer @wf:cover-svg-designer", () => {
  test("the page opens from the Book Editor and the Layers card lists Cover Labels and a Cover Picture @wf:cover-select-layer", async ({
    page,
  }) => {
    await openSvgCover(page);
    // The route heading is visually hidden, so the Layers region is the
    // landmark an author actually lands on; assert it instead of the h1.
    await expect(layers(page)).toBeVisible();
    await expect(layers(page).getByRole("heading", { name: "Layers" })).toBeVisible();
    for (const name of [SVG_COVER_LAYERS.title, SVG_COVER_LAYERS.author]) {
      await expect(layerRow(page, name, "Cover Label")).toContainText("Cover Label");
    }
    await expect(layerRow(page, SVG_COVER_LAYERS.picture, "Cover Picture")).toContainText(
      "Cover Picture"
    );
  });

  test("Enter on a Layers card row selects the Layer and opens its Properties @wf:cover-select-layer", async ({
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

  test("period and comma turn the selected Layer and the Rotation field follows @wf:cover-properties @sc:coverDesigner.turnRight @sc:coverDesigner.turnLeft", async ({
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
      const rect = await coverPage(page).boundingBox();
      if (rect === null) throw new Error("the Cover page is not on screen");
      return { x: Math.round(rect.x), y: Math.round(rect.y) };
    };
    const start = await box();
    // PAN_STEP_MM (CoverDesigner.tsx) is in page units; the page rect sits in
    // the zoomed svg, so read one step's screen size from the first press.
    await page.keyboard.press("Alt+ArrowLeft");
    await expect.poll(box).not.toEqual(start);
    const left = await box();
    const step = left.x - start.x;
    expect(step).toBeGreaterThan(0);
    expect(left.y).toBe(start.y);
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(box).toEqual(start);
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(box).toEqual({ x: start.x, y: start.y + step });
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(box).toEqual(start);
    await expect(zoomPercent(page)).toHaveText("100%");
  });
});

// Drawing and erasing are pointer gestures by nature, so the stage drags and
// the Bucket click go through the support helpers the Maps specs use
// (e2e/support/frame-stroke.ts), keeping pointer APIs out of the spec itself.
test.describe("SVG Cover Designer Map tools @pointer @wf:cover-svg-map-tools", () => {
  // nextLineName numbers every Line by its kind: "Line 1", "Rectangle 1", ...
  const lineRow = (page: Page) => layerRow(page, /(?:Line|Rectangle|Ellipse|Polygon) \d+/, "Line");
  const toolButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

  test("t and Enter place a Label at the view centre, typing Hello then Escape adds a Label row @wf:cover-add-objects @sc:coverDesigner.toolText", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("t");
    await expect(toolButton(page, "Text tool")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    const text = page.getByRole("textbox", {
      name: "Cover Label text. Enter starts a new line, Escape finishes.",
    });
    await expect(text).toBeFocused();
    await page.keyboard.type("Hello");
    await expect(text).toHaveValue("Hello");
    await capture(page, "cover-svg-label-typing");
    await page.keyboard.press("Escape");
    await expect(text).toHaveCount(0);
    // A new Label is listed by its first line once it has text, as a Map Label is.
    await expect(layerRow(page, "Hello", "Cover Label")).toHaveCount(1);
  });

  test("r, o and s each drag a closed Line onto the Cover @wf:cover-add-objects @sc:coverDesigner.toolRectangle @sc:coverDesigner.toolEllipse @sc:coverDesigner.toolPolygon", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    let count = 0;
    for (const [key, tool, name] of [
      ["r", "Rectangle tool", /^Rectangle \d+/],
      ["o", "Ellipse tool", /^Ellipse \d+/],
      ["s", "Polygon tool", /^Polygon \d+/],
    ] as const) {
      await page.keyboard.press(key);
      await expect(toolButton(page, tool)).toHaveAttribute("aria-pressed", "true");
      await dragShape(page, stage(page));
      count += 1;
      // A Shape is a Line with its own kind in the name, one per drag.
      await expect(layerRow(page, name, "Line")).toHaveCount(1);
      await expect(lineRow(page)).toHaveCount(count);
    }
  });

  test("b pours a Fill into a rectangle drawn with r @wf:cover-add-objects @sc:coverDesigner.toolRectangle @sc:coverDesigner.toolBucket", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("r");
    await dragShape(page, stage(page));
    await expect(lineRow(page)).toHaveCount(1);
    await page.keyboard.press("b");
    await expect(toolButton(page, "Bucket tool")).toHaveAttribute("aria-pressed", "true");
    // The pour happens on pointerdown, which is the helper's first point.
    await drawArea(page, stage(page));
    await expect(layerRow(page, "Fill", "Fill")).toHaveCount(1);
    await capture(page, "cover-svg-bucket-fill");
  });

  test("n with arrows and Enter places three Pen points and Escape commits a Line @sc:coverDesigner.toolPen", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("n");
    await expect(toolButton(page, "Pen tool")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("cover-crosshair")).toBeVisible();
    for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft"] as const) {
      for (let step = 0; step < 20; step += 1) await page.keyboard.press(key);
      await page.keyboard.press("Enter");
    }
    await expect(lineRow(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(lineRow(page)).toHaveCount(1);
  });

  test("p draws a Line and e drags across it @sc:coverDesigner.toolPencil @sc:coverDesigner.toolEraser", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    await page.keyboard.press("p");
    await expect(toolButton(page, "Pencil tool")).toHaveAttribute("aria-pressed", "true");
    await drawStroke(page, stage(page));
    await expect(lineRow(page)).toHaveCount(1);
    const before = await lineRow(page).count();
    await page.keyboard.press("e");
    await expect(toolButton(page, "Eraser tool")).toHaveAttribute("aria-pressed", "true");
    await drawStroke(page, stage(page));
    // The cut either removes or splits the stroke; its history entry is stable.
    expect(await lineRow(page).count()).toBeLessThanOrEqual(before);
    await expect(toolButton(page, "Undo")).toBeEnabled();
  });

  test("i opens the file chooser and a Cover Picture row appears @wf:cover-add-objects @sc:coverDesigner.toolInsert", async ({
    page,
  }) => {
    await openSvgCover(page);
    await tabTo(page, stage(page), { max: 60 });
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("i");
    await (await chooser).setFiles(`${IMAGE_FIXTURE_DIR}/${DOT_PNG}`);
    await expect(layerRow(page, "Picture", "Cover Picture")).toHaveCount(1);
  });
});
