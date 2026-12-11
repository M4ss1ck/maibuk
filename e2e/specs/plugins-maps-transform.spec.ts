import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { dragTransformHandle } from "../support/frame-stroke";
import { leaveFrame, tabTo, tabToEither } from "../support/keyboard";
import { createMap, openLayers, openMap, openMaps } from "../support/maps-layers";
import { expect, test } from "../support/test";

const mapFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
const frameElement = (page: Page) => page.locator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("svg");

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });

const widthField = (page: Page) => page.getByRole("textbox", { name: "Width (mm)", exact: true });
const heightField = (page: Page) => page.getByRole("textbox", { name: "Height (mm)", exact: true });
const sizeField = (page: Page) => page.getByRole("textbox", { name: "Size (mm)", exact: true });
const rotationField = (page: Page) =>
  page.getByRole("textbox", { name: "Rotation (degrees)", exact: true });

const transformHandle = (page: Page, id: string) =>
  mapFrame(page).locator(`[data-transform-handle-hit="${id}"]`);

const drawnHandles = (page: Page) => mapFrame(page).locator("[data-transform-handle]");

const stampTile = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).filter({ has: page.locator("img") });

const PAGE_CENTRE_MM: readonly [number, number] = [114.3, 76.2];

async function fieldValue(field: Locator): Promise<number> {
  const text = await field.inputValue();
  const value = Number(text.replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`the field reads "${text}"`);
  return value;
}

async function openEditorWithMap(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await openMap(page, "Coastline");
  await openLayers(page);
}

async function pickInsert(page: Page): Promise<void> {
  await page.keyboard.press("i");
  await expect(
    page.getByRole("button", { name: "Insert", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="insert"]')).toBeVisible();
}

async function placeStamp(page: Page, name: string): Promise<void> {
  await tabToEither(page, stampTile(page, name), { max: 90 });
  await page.keyboard.press("Enter");
  const place = page.getByRole("button", { name: `Place ${name}`, exact: true });
  await tabTo(page, place, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, name)).toBeVisible();
}

async function focusBack(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 60,
    backwards: true,
  });
}

async function pickRectangle(page: Page): Promise<void> {
  await page.keyboard.press("r");
  await expect(
    page.getByRole("button", { name: "Rectangle", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="rectangle"]')).toBeVisible();
}

async function placeRectangle(page: Page): Promise<void> {
  const place = page.getByRole("button", { name: "Place rectangle", exact: true });
  await tabTo(page, place, { max: 120 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, "Rectangle 1")).toBeVisible();
}

async function pickText(page: Page): Promise<void> {
  await page.keyboard.press("t");
  await expect(
    page.getByRole("button", { name: "Text", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="text"]')).toBeVisible();
}

async function placeLabel(page: Page): Promise<void> {
  const place = page.getByRole("button", { name: "Place Map Label", exact: true });
  await tabTo(page, place, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, "Map Label 1")).toBeVisible();
}

async function pickSelect(page: Page): Promise<void> {
  await focusBack(page);
  await page.keyboard.press("v");
  await expect(
    page.getByRole("button", { name: "Select", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="select"]')).toBeVisible();
}

async function setSize(page: Page, size: number): Promise<void> {
  const field = sizeField(page);
  await tabToEither(page, field, { max: 120 });
  await page.keyboard.press("Control+a");
  await page.keyboard.type(String(size));
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(String(size));
}

async function placeSizedStamp(page: Page, size: number): Promise<void> {
  await openEditorWithMap(page);
  await pickInsert(page);
  await placeStamp(page, "Castle");
  await setSize(page, size);
  await pickSelect(page);
  await expect(drawnHandles(page)).toHaveCount(5);
}

test.use({
  library: "bookShelf",
  plugins: ["maibuk-maps"],
  pluginApprovals: [
    {
      pluginId: "maibuk-maps",
      granted: ["library:read", "editor:write", "files:pick", "files:save"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-maps" }],
});

test.describe("Maps transform handles and scale and turn Commands @pointer @wf:plugins-maps-transform @sc:plugin.maibuk-maps.insertTool @sc:plugin.maibuk-maps.selectTool @sc:plugin.maibuk-maps.scaleUp @sc:plugin.maibuk-maps.scaleDown @sc:plugin.maibuk-maps.scaleUpFine @sc:plugin.maibuk-maps.scaleDownFine @sc:plugin.maibuk-maps.rotateClockwise @sc:plugin.maibuk-maps.rotateCounterClockwise @sc:plugin.maibuk-maps.rotateClockwiseFine @sc:plugin.maibuk-maps.rotateCounterClockwiseFine @sc:plugin.maibuk-maps.undo @sandbox", () => {
  test("a corner drag resizes the Stamp, the panel follows, and Mod+Z puts it back", async ({
    page,
  }) => {
    await placeSizedStamp(page, 40);

    await expect(transformHandle(page, "se")).toBeVisible();
    await dragTransformHandle(page, surface(page), transformHandle(page, "se"), [150, 110]);

    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(55.7, 0);
    await expect(rotationField(page)).toHaveValue("0");
    await capture(page, "maps-transform-resize", {
      around: [frameElement(page), sizeField(page), rotationField(page)],
    });

    await focusBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => fieldValue(sizeField(page))).toBe(40);
  });

  test("the turn handle turns the Stamp, the panel follows, and Mod+Z puts it back", async ({
    page,
  }) => {
    await placeSizedStamp(page, 40);

    await expect(transformHandle(page, "rotate")).toBeVisible();
    const at = (degrees: number): [number, number] => [
      PAGE_CENTRE_MM[0] + 20 * Math.cos((degrees * Math.PI) / 180),
      PAGE_CENTRE_MM[1] + 20 * Math.sin((degrees * Math.PI) / 180),
    ];
    await dragTransformHandle(page, surface(page), transformHandle(page, "rotate"), at(-45));

    await expect.poll(async () => fieldValue(rotationField(page))).toBeCloseTo(45, 0);
    await expect(sizeField(page)).toHaveValue("40");
    await capture(page, "maps-transform-rotate", {
      around: [frameElement(page), sizeField(page), rotationField(page)],
    });

    await focusBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(0);
  });

  test("the scale and turn Commands change the selection in steps, each press one undo step", async ({
    page,
  }) => {
    await placeSizedStamp(page, 40);

    await focusBack(page);

    await page.keyboard.press("]");
    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(44, 1);
    await page.keyboard.press("Shift+]");
    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(44.44, 1);
    await page.keyboard.press("[");
    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(39.996, 1);
    await page.keyboard.press("Shift+[");
    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(39.596, 1);

    await page.keyboard.press(".");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(15);
    await page.keyboard.press("Shift+.");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(16);
    await page.keyboard.press(",");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(1);
    await page.keyboard.press("Shift+,");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(0);

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => fieldValue(rotationField(page))).toBe(1);
  });

  test("a side drag stretches the Shape's width, the panel follows, and Mod+Z puts it back", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickRectangle(page);
    await placeRectangle(page);
    await pickSelect(page);

    await expect(drawnHandles(page)).toHaveCount(9);

    await expect(transformHandle(page, "e")).toBeVisible();
    await dragTransformHandle(page, surface(page), transformHandle(page, "e"), [
      150,
      PAGE_CENTRE_MM[1],
    ]);

    await expect.poll(async () => fieldValue(widthField(page))).toBeCloseTo(55.7, 0);
    await expect(heightField(page)).toHaveValue("40");
    await capture(page, "maps-transform-shape-side", {
      around: [frameElement(page), widthField(page), heightField(page)],
    });

    await focusBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => fieldValue(widthField(page))).toBe(40);
    await expect(heightField(page)).toHaveValue("40");
  });

  test("a corner drag scales the Map Label's cap size and width, and Mod+Z puts both back", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);
    await pickSelect(page);

    await expect(drawnHandles(page)).toHaveCount(7);

    await expect(transformHandle(page, "se")).toBeVisible();
    const width = await fieldValue(widthField(page));
    await dragTransformHandle(page, surface(page), transformHandle(page, "se"), [
      114.3 + width / 2 + 10.2,
      77,
    ]);

    const scale = (width + 10.2) / width;
    await expect.poll(async () => fieldValue(widthField(page))).toBeCloseTo(width + 10.2, 0);
    await expect.poll(async () => fieldValue(sizeField(page))).toBeCloseTo(6 * scale, 0);
    await capture(page, "maps-transform-label-corner", {
      around: [frameElement(page), sizeField(page), widthField(page)],
    });

    await focusBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => fieldValue(widthField(page))).toBe(width);
    await expect.poll(async () => fieldValue(sizeField(page))).toBe(6);
  });
});
