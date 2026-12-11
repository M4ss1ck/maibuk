import type { Page } from "@playwright/test";
import { WIDE_PNG, IMAGE_FIXTURE_DIR } from "../support/fixtures/images";
import { coverTextBoxMetrics, openCoverLayers } from "../support/cover";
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
import { SVG_COVER_LAYERS, TIGHT_FIXED_COVER } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookSvgCover" });

const EDGE_PX = 2;
const FONT_BOX_SLACK = 0.2;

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

async function pickTool(page: Page, key: string, name: string): Promise<void> {
  await page.keyboard.press(key);
  await expect(toolButton(page, name)).toHaveAttribute("aria-pressed", "true");
}

function expectSameBox(actual: ScreenBox, expected: ScreenBox, what: string): void {
  const edges = (box: ScreenBox) => [box.x, box.y, box.x + box.width, box.y + box.height];
  const a = edges(actual);
  const e = edges(expected);
  for (const [index, side] of ["left", "top", "right", "bottom"].entries()) {
    expect(Math.abs(a[index] - e[index]), `${what}: ${side} edge`).toBeLessThanOrEqual(EDGE_PX);
  }
}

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
  await expect(coverHandle(page, "se")).toBeVisible();
}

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
    expect(Math.abs(outline.x - ink.x)).toBeLessThanOrEqual(EDGE_PX);
    expect(Math.abs(outline.width - ink.width)).toBeLessThanOrEqual(2 * EDGE_PX);
    expect(outline.y).toBeLessThanOrEqual(ink.y + EDGE_PX);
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

  test("closing the text box and double clicking the Label opens it again", async ({ page }) => {
    await openCover(page);
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await dblclickBox(page, titleClearOfAuthor(await labelInkBox(page, SVG_COVER_LAYERS.title)));
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await dblclickBox(page, titleClearOfAuthor(await labelInkBox(page, SVG_COVER_LAYERS.title)));
    await expect(field).toBeFocused();
  });

  test("closing the text box and nudging the Layer opens no text box", async ({ page }) => {
    await openCover(page);
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await dblclickBox(page, titleClearOfAuthor(await labelInkBox(page, SVG_COVER_LAYERS.title)));
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await tabTo(page, coverStage(page), { max: 80 });
    await page.keyboard.press("ArrowRight");
    await expect(field).toHaveCount(0);
  });

  test("a Picture's outline sits on the picture, a drag moves it with the pointer, and a corner grip resizes it", async ({
    page,
  }) => {
    await openCover(page);
    await insertWidePicture(page);
    const drawn = await pictureBox(page);
    expectSameBox(await selectionBox(page), drawn, "outline on the inserted picture");

    await dragBoxBy(page, drawn, 60, 40, undefined, { alt: true });
    const moved = await pictureBox(page);
    expectSameBox(
      moved,
      { ...drawn, x: drawn.x + 60, y: drawn.y + 40 },
      "picture after a 60,40 drag"
    );
    expectSameBox(await selectionBox(page), moved, "outline after the drag");

    await dragHandle(page, "se", 50, 50);
    const grown = await pictureBox(page);
    expect(Math.abs(grown.x - moved.x)).toBeLessThanOrEqual(EDGE_PX);
    expect(Math.abs(grown.y - moved.y)).toBeLessThanOrEqual(EDGE_PX);
    expect(grown.width).toBeGreaterThan(moved.width + 20);
    expect(grown.width / grown.height).toBeCloseTo(moved.width / moved.height, 1);
    expectSameBox(await selectionBox(page), grown, "outline after the resize");
  });

  test("a drag near the page's centre snaps onto it and draws the guide lines", async ({
    page,
  }) => {
    await openCover(page);
    await insertWidePicture(page);
    await dragBoxBy(page, await pictureBox(page), 70, 50, undefined, { alt: true });
    await expect(coverStage(page).locator("svg > g > g[data-layer-id][transform]")).toHaveCount(0);

    const drawn = await pictureBox(page);
    const pageBox = await coverStage(page).getByTestId("cover-page").boundingBox();
    expect(pageBox).not.toBeNull();
    const centre = {
      x: (pageBox as ScreenBox).x + (pageBox as ScreenBox).width / 2,
      y: (pageBox as ScreenBox).y + (pageBox as ScreenBox).height / 2,
    };
    const dx = centre.x - (drawn.x + drawn.width / 2) + 3;
    const dy = centre.y - (drawn.y + drawn.height / 2) + 3;

    let guides = 0;
    await dragBoxBy(page, drawn, dx, dy, async () => {
      guides = await coverStage(page).getByTestId("cover-snap-guide").count();
    });

    expect(guides).toBe(2);
    await expect(coverStage(page).getByTestId("cover-snap-guide")).toHaveCount(0);
    const moved = await pictureBox(page);
    expect(Math.abs(moved.x + moved.width / 2 - centre.x)).toBeLessThanOrEqual(EDGE_PX);
    expect(Math.abs(moved.y + moved.height / 2 - centre.y)).toBeLessThanOrEqual(EDGE_PX);
  });

  test("moving a Picture never re-creates its image, so it does not blink", async ({ page }) => {
    await openCover(page);
    await insertWidePicture(page);
    const drawn = await pictureBox(page);
    let midDrag: ScreenBox | null = null;
    const added = await imagesAddedDuring(page, () =>
      dragBoxBy(
        page,
        drawn,
        80,
        30,
        async () => {
          midDrag = await pictureBox(page);
        },
        { alt: true }
      )
    );
    expect(added).toBe(0);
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
    expect(Math.abs(after.x - (during as unknown as ScreenBox).x), boxes).toBeLessThanOrEqual(
      EDGE_PX
    );
    expect(Math.abs(after.y - (during as unknown as ScreenBox).y), boxes).toBeLessThanOrEqual(
      EDGE_PX
    );
    expect(after.height, boxes).toBeGreaterThan(before.height * 1.2);
  });

  test("moving a Label hides its box and bend handle until release", async ({ page }) => {
    await openCover(page);
    const before = await labelInkBox(page, SVG_COVER_LAYERS.title);
    const press = titleClearOfAuthor(before);
    await clickBox(page, press);
    await expect(coverHandle(page, "bend")).toBeVisible();
    await expect(coverStage(page).getByTestId("cover-selection")).toBeVisible();

    let during: { selection: number; bend: number } | null = null;
    await dragBoxBy(page, press, 60, 40, async () => {
      during = {
        selection: await coverStage(page).getByTestId("cover-selection").count(),
        bend: await coverHandle(page, "bend").count(),
      };
    });

    const boxes = `mid-drag ${JSON.stringify(during)} before ${JSON.stringify(before)}`;
    expect(during, boxes).toEqual({ selection: 0, bend: 0 });
    expect((await labelInkBox(page, SVG_COVER_LAYERS.title)).x, boxes).toBeGreaterThan(
      before.x + 20
    );
    await expect(coverStage(page).getByTestId("cover-selection")).toBeVisible();
    await expect(coverHandle(page, "bend")).toBeVisible();
  });

  test("the Properties fields line up on their labels and the shadow colour sits beside its switch @wf:cover-properties", async ({
    page,
  }) => {
    await openCover(page);
    await clickBox(page, titleClearOfAuthor(await labelInkBox(page, SVG_COVER_LAYERS.title)));
    const properties = page.getByRole("region", { name: "Properties" });
    await expect(properties).toBeVisible();
    const top = async (locator: ReturnType<Page["locator"]>) => {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      return box!.y;
    };

    const font = properties.getByRole("button", { name: /Font$/ });
    const size = properties.getByRole("spinbutton", { name: "Size", exact: true });
    expect(Math.abs((await top(font)) - (await top(size)))).toBeLessThanOrEqual(2);
    const fill = properties.getByRole("button", { name: "Fill", exact: true });
    const spacing = properties.getByRole("spinbutton", { name: "Spacing", exact: true });
    expect(Math.abs((await top(fill)) - (await top(spacing)))).toBeLessThanOrEqual(2);

    const shadowSwitch = properties.getByRole("switch", { name: "Shadow", exact: true });
    await tabTo(page, shadowSwitch, { max: 80 });
    await page.keyboard.press("Space");
    const shadowColor = properties.getByRole("button", { name: "Shadow color", exact: true });
    await expect(shadowColor).toBeVisible();
    await expect(properties.getByText("Shadow color")).toHaveCount(0);
    const switchBox = await shadowSwitch.locator("xpath=../..").boundingBox();
    const colorBox = await shadowColor.boundingBox();
    expect(switchBox).not.toBeNull();
    expect(colorBox).not.toBeNull();
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(middle(switchBox!) - middle(colorBox!))).toBeLessThanOrEqual(2);
  });

  test("moving a figure carries its box and handles with it", async ({ page }) => {
    await openCover(page);
    await pickTool(page, "r", "Rectangle");
    await dragStage(page, [0.25, 0.55], [0.5, 0.75]);
    await pickTool(page, "v", "Select");
    await expect(coverHandle(page, "se")).toBeVisible();
    const drawn = await selectionBox(page);

    const edge = { x: drawn.x + drawn.width / 4 - 2, y: drawn.y - 2, width: 4, height: 4 };
    await dragBoxBy(page, edge, 60, 40, undefined, { alt: true });

    const moved = await selectionBox(page);
    expectSameBox(moved, { ...drawn, x: drawn.x + 60, y: drawn.y + 40 }, "figure and its box");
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
    expect((oneWord as ScreenBox).width, boxes).toBeLessThan(1000);
    expect((twoWords as ScreenBox).width, boxes).toBeGreaterThan((oneWord as ScreenBox).width);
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

test.describe("Cover Designer, a Label sized to its text: a hairline kerning difference wraps the last word onto a second row (#800) @pointer @wf:cover-pointer", () => {
  test.use({ library: "tightFixedCover" });

  test("a fixed Label exactly as wide as its text stays one row in its text box", async ({
    page,
  }) => {
    await openCover(page);
    const ink = await labelInkBox(page, TIGHT_FIXED_COVER.layer);
    await dblclickBox(page, ink);
    const field = page.getByRole("textbox", { name: /Label text|Cover Label/ });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(TIGHT_FIXED_COVER.layer);
    const metrics = await coverTextBoxMetrics(field);
    const report = `text box ${JSON.stringify(metrics)} ink ${JSON.stringify(ink)}`;
    expect(metrics.scrollHeight, report).toBeLessThanOrEqual(metrics.lineHeight * 1.5);
    expect(metrics.boxHeight, report).toBeLessThanOrEqual(metrics.lineHeight * 1.5);
    expect(ink.height, report).toBeLessThan(metrics.lineHeight * 1.5);
  });
});
