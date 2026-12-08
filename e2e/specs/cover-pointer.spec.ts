// The Cover Designer by mouse (#1113): every gesture the maintainer found
// broken in real use, each asserted on what the browser laid out and painted.
// The keyboard specs (cover-editing, cover-lifecycle, cover-svg) prove the same
// actions by keys; this spec proves the stage itself: hit testing, pointer
// capture, the drawn outline against the ink, and the tool after use. Its
// reference is the Maps editor, which the Cover ports (ADR 0044).
//
// The spec enters the Cover by keyboard and picks tools with their keys; only
// the stage gestures go through `support/pointer.ts`.

import type { Page } from "@playwright/test";
import { WIDE_PNG, IMAGE_FIXTURE_DIR } from "../support/fixtures/images";
import { openCoverLayers } from "../support/cover";
import { tabTo } from "../support/keyboard";
import {
  clickBox,
  clickStage,
  coverHandle,
  coverStage,
  dblclickBox,
  dragBoxBy,
  dragHandle,
  dragStage,
  imagesAddedDuring,
  labelInkBox,
  pageFill,
  pictureBox,
  selectionBox,
  tooltipFor,
  type ScreenBox,
} from "../support/pointer";
import { SVG_COVER_LAYERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover" });

/** How far apart, in CSS pixels, two edges may sit and still be the same edge. */
const EDGE_PX = 2;
/** The share of a text box's height a browser may pad below the glyphs (see the outline test). */
const FONT_BOX_SLACK = 0.2;

/** The belt's tool button, by the tool's name. */
const toolButton = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}( tool)?$`) });

const layers = (page: Page) => page.getByRole("region", { name: "Layers" });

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
  await expect(coverStage(page)).toBeVisible();
  await openCoverLayers(page);
}

/** Picks a tool with its key and waits for its belt button to show pressed. */
async function pickTool(page: Page, key: string, name: string): Promise<void> {
  await page.keyboard.press(key);
  await expect(toolButton(page, name)).toHaveAttribute("aria-pressed", "true");
}

/** Two boxes are the same box: each edge within EDGE_PX. */
function expectSameBox(actual: ScreenBox, expected: ScreenBox, what: string): void {
  const edges = (box: ScreenBox) => [box.x, box.y, box.x + box.width, box.y + box.height];
  const a = edges(actual);
  const e = edges(expected);
  for (const [index, side] of ["left", "top", "right", "bottom"].entries()) {
    expect(Math.abs(a[index] - e[index]), `${what}: ${side} edge`).toBeLessThanOrEqual(EDGE_PX);
  }
}

/** Inserts the wide picture through the Insert tool's file chooser. */
async function insertWidePicture(page: Page): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("i");
  await (await chooser).setFiles(`${IMAGE_FIXTURE_DIR}/${WIDE_PNG}`);
  await expect(
    layers(page)
      .getByRole("button", { name: /Cover Picture/ })
      .first()
  ).toBeVisible();
  await expect.poll(async () => (await pictureBox(page)).width).toBeGreaterThan(50);
  // The page hands Insert's upload back to Select, and the stage redraws the
  // transform box a frame later: wait for its grips before reading the outline.
  await expect(coverHandle(page, "se")).toBeVisible();
}

/**
 * The seeded title and author both sit centred on the middle of the page, and
 * the author is drawn on top, so the title's centre is the author's too. A
 * point a tenth of the way into the title's ink is the title's alone: the
 * author's line is less than half as wide.
 */
function titleClearOfAuthor(ink: ScreenBox): ScreenBox {
  return { ...ink, width: ink.width / 5 };
}

test.describe("Cover Designer by mouse @pointer @wf:cover-pointer", () => {
  test("a Label's selection outline sits on its drawn text", async ({ page }) => {
    await openCover(page);
    const ink = await labelInkBox(page, SVG_COVER_LAYERS.title);
    await clickBox(page, titleClearOfAuthor(ink));
    await expect(
      layers(page).getByRole("button", { name: new RegExp(`^${SVG_COVER_LAYERS.title}`) })
    ).toHaveAttribute("aria-current", "true");
    const outline = await selectionBox(page);
    // The outline is the Label's layout box: as wide as its text, and holding
    // every line of it.
    expect(Math.abs(outline.x - ink.x)).toBeLessThanOrEqual(EDGE_PX);
    expect(Math.abs(outline.width - ink.width)).toBeLessThanOrEqual(2 * EDGE_PX);
    expect(outline.y).toBeLessThanOrEqual(ink.y + EDGE_PX);
    // WebKit sizes an SVG <text> box from the font's whole line metrics, not
    // its glyph ink, so with a fallback font (Noto Serif for Georgia) its box
    // reaches past the descenders by a fraction of the line: allow that much.
    expect(outline.y + outline.height).toBeGreaterThanOrEqual(
      ink.y + ink.height - Math.max(EDGE_PX, FONT_BOX_SLACK * ink.height)
    );
  });

  test("the Text tool places a Label where the mouse clicks, takes the typing, and stays picked", async ({
    page,
  }) => {
    await openCover(page);
    await pickTool(page, "t", "Text");
    await clickStage(page, [0.5, 0.75]);
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await expect(field).toBeFocused();
    await page.keyboard.type("Hello Cover");
    await page.keyboard.press("Escape");
    await expect(layers(page).getByRole("button", { name: /^Hello Cover/ })).toBeVisible();
    const ink = await labelInkBox(page, "Hello Cover");
    // Typed letters wrote the Label; none of them picked a tool.
    await expect(toolButton(page, "Text")).toHaveAttribute("aria-pressed", "true");
    expect(ink.width).toBeGreaterThan(20);
  });

  test("a double click on a Label opens its text box", async ({ page }) => {
    await openCover(page);
    await dblclickBox(page, titleClearOfAuthor(await labelInkBox(page, SVG_COVER_LAYERS.title)));
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(SVG_COVER_LAYERS.title);
  });

  test("a Picture's outline sits on the picture, a drag moves it with the pointer, and a corner grip resizes it", async ({
    page,
  }) => {
    await openCover(page);
    await insertWidePicture(page);
    const drawn = await pictureBox(page);
    expectSameBox(await selectionBox(page), drawn, "outline on the inserted picture");

    // A press in the middle of the picture moves it by the pointer's travel,
    // and it keeps its size.
    await dragBoxBy(page, drawn, 60, 40);
    const moved = await pictureBox(page);
    expectSameBox(
      moved,
      { ...drawn, x: drawn.x + 60, y: drawn.y + 40 },
      "picture after a 60,40 drag"
    );
    expectSameBox(await selectionBox(page), moved, "outline after the drag");

    // The bottom-right grip grows it from the top-left corner, keeping its shape.
    await dragHandle(page, "se", 50, 50);
    const grown = await pictureBox(page);
    expect(Math.abs(grown.x - moved.x)).toBeLessThanOrEqual(EDGE_PX);
    expect(Math.abs(grown.y - moved.y)).toBeLessThanOrEqual(EDGE_PX);
    expect(grown.width).toBeGreaterThan(moved.width + 20);
    expect(grown.width / grown.height).toBeCloseTo(moved.width / moved.height, 1);
    expectSameBox(await selectionBox(page), grown, "outline after the resize");
  });

  test("moving a Picture never re-creates its image, so it does not blink", async ({ page }) => {
    await openCover(page);
    await insertWidePicture(page);
    const drawn = await pictureBox(page);
    let midDrag: ScreenBox | null = null;
    const added = await imagesAddedDuring(page, () =>
      dragBoxBy(page, drawn, 80, 30, async () => {
        midDrag = await pictureBox(page);
      })
    );
    expect(added).toBe(0);
    // The live preview follows the pointer while the button is still down.
    expect(midDrag).not.toBeNull();
    expectSameBox(
      midDrag as unknown as ScreenBox,
      { ...drawn, x: drawn.x + 80, y: drawn.y + 30 },
      "mid-drag"
    );
  });

  test("a Label resized by a corner grip keeps the anchored corner where the drag previews it", async ({
    page,
  }) => {
    await openCover(page);
    const before = await labelInkBox(page, SVG_COVER_LAYERS.title);
    await clickBox(page, titleClearOfAuthor(before));
    const grip = await coverHandle(page, "se").boundingBox();
    expect(grip).not.toBeNull();
    let during: ScreenBox | null = null;
    await dragBoxBy(page, grip as ScreenBox, 50, 40, async () => {
      during = await labelInkBox(page, SVG_COVER_LAYERS.title);
    });
    const after = await labelInkBox(page, SVG_COVER_LAYERS.title);
    const boxes = `before ${JSON.stringify(before)} during ${JSON.stringify(during)} after ${JSON.stringify(after)}`;
    // The nw corner is the anchor of a se drag: it must not move on release.
    expect(Math.abs(after.x - (during as unknown as ScreenBox).x), boxes).toBeLessThanOrEqual(
      EDGE_PX
    );
    expect(Math.abs(after.y - (during as unknown as ScreenBox).y), boxes).toBeLessThanOrEqual(
      EDGE_PX
    );
    // The text really grew.
    expect(after.height, boxes).toBeGreaterThan(before.height * 1.2);
  });

  test("the text box a Label is written in stays one row for a two word Label", async ({
    page,
  }) => {
    await openCover(page);
    await pickTool(page, "t", "Text");
    await clickStage(page, [0.5, 0.75]);
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await expect(field).toBeFocused();
    await page.keyboard.type("Two");
    const oneWord = await field.boundingBox();
    expect(oneWord).not.toBeNull();
    await page.keyboard.type(" Words");
    const twoWords = await field.boundingBox();
    expect(twoWords).not.toBeNull();
    const boxes = `one ${JSON.stringify(oneWord)} two ${JSON.stringify(twoWords)}`;
    expect(
      Math.abs((twoWords as ScreenBox).height - (oneWord as ScreenBox).height),
      boxes
    ).toBeLessThanOrEqual(EDGE_PX);
  });

  test("a drawing tool stays picked after it draws", async ({ page }) => {
    await openCover(page);
    await pickTool(page, "r", "Rectangle");
    await dragStage(page, [0.2, 0.6], [0.45, 0.75]);
    await expect(
      layers(page)
        .getByRole("button", { name: /^Rectangle/ })
        .first()
    ).toBeVisible();
    await expect(toolButton(page, "Rectangle")).toHaveAttribute("aria-pressed", "true");
    await dragStage(page, [0.55, 0.6], [0.8, 0.75]);
    await expect(toolButton(page, "Rectangle")).toHaveAttribute("aria-pressed", "true");
  });

  test("the Bucket pours into the background off any closed shape", async ({ page }) => {
    await openCover(page);
    const before = await pageFill(page);
    await pickTool(page, "b", "Bucket");
    await clickStage(page, [0.9, 0.05]);
    await expect.poll(() => pageFill(page)).not.toBe(before);
    await expect(toolButton(page, "Bucket")).toHaveAttribute("aria-pressed", "true");
  });

  test("every tool on the belt names itself in a tooltip", async ({ page }) => {
    await openCover(page);
    const belt = page.getByRole("button", {
      name: /^(Select|Hand|Text|Pencil|Pen|Ellipse|Rectangle|Polygon|Eraser|Bucket)( tool)?$/,
    });
    const count = await belt.count();
    expect(count).toBeGreaterThanOrEqual(10);
    for (let index = 0; index < count; index++) {
      const button = belt.nth(index);
      const name = (await button.getAttribute("aria-label")) ?? "";
      expect(await tooltipFor(page, button), name).toBe(name);
    }
  });
});
