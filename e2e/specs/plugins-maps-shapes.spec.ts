import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { dragShape } from "../support/frame-stroke";
import { pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { expect, test } from "../support/test";
import { openLayers } from "../support/maps-layers";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const mapNames = (page: Page) => page.getByRole("list").getByRole("img");

const mapFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("svg");

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });

const drawnLine = (page: Page) => mapFrame(page).locator("g[data-element-id] path.map-line");

const numberField = (page: Page, name: string) => page.getByRole("textbox", { name });

async function openMaps(page: Page): Promise<void> {
  await expect(navOption(page, "Maps")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Maps"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

async function createMap(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole("button", { name: "New Map" });
  await tabTo(page, trigger, { max: 60 });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New Map" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(name);
  await tabTo(page, dialog.getByRole("button", { name: "Create" }), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(mapNames(page).first()).toHaveAccessibleName(name);
}

async function openMap(page: Page, name: string): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: new RegExp(`^${name}\\b`) }), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/map$/);
  await expect(mapFrame(page).locator("svg")).toBeVisible();
  await openLayers(page);
}

async function openEditorWithMap(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await openMap(page, "Coastline");
}

async function pickShapeTool(page: Page, key: string, tool: string): Promise<void> {
  await page.keyboard.press(key);
  await expect(page.getByRole("button", { name: tool, exact: true, pressed: true })).toBeVisible();
  await expect(mapFrame(page).locator(`svg[data-tool="${tool.toLowerCase()}"]`)).toBeVisible();
}

async function placeShape(page: Page, tool: string): Promise<void> {
  const place = page.getByRole("button", { name: `Place ${tool.toLowerCase()}` });
  await tabTo(page, place, { max: 120 });
  await page.keyboard.press("Enter");
}

async function pathData(line: Locator): Promise<string> {
  const d = await line.getAttribute("d");
  if (d === null) throw new Error("the Element's line has no path");
  return d;
}

function pathBounds(d: string): [number, number, number, number] {
  const values = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (values.length < 4 || values.length % 2 !== 0) {
    throw new Error(`unexpected Map Line path: ${d}`);
  }
  const xs = values.filter((_value, index) => index % 2 === 0);
  const ys = values.filter((_value, index) => index % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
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

test.describe("Maps Shape tools, Place buttons, and Shape number fields @pointer @wf:plugins-maps-shapes @sc:plugin.maibuk-maps.ellipseTool @sc:plugin.maibuk-maps.rectangleTool @sc:plugin.maibuk-maps.polygonTool @sc:plugin.maibuk-maps.roughen @sandbox", () => {
  test("a Shift+drag of the Ellipse draws a circle whose Width and Height are equal", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickShapeTool(page, "o", "Ellipse");

    await dragShape(page, surface(page), {
      constrain: true,
      during: () => capture(page, "shapes-drag-preview"),
    });

    const rows = elementsList(page).getByRole("button", { name: /^More actions for / });
    await expect(rows).toHaveCount(1);
    await expect(elementRow(page, "Ellipse 1")).toBeVisible();
    const width = numberField(page, "Width (mm)");
    const height = numberField(page, "Height (mm)");
    await expect(width).toBeVisible();
    const side = await width.inputValue();
    expect(Number(side)).toBeGreaterThan(1);
    await expect(height).toHaveValue(side);
  });

  test("each Shape tool answers its key, and a placed Rectangle takes a new Width", async ({
    page,
  }) => {
    await openEditorWithMap(page);

    for (const [key, tool] of [
      ["o", "Ellipse"],
      ["r", "Rectangle"],
      ["s", "Polygon"],
    ] as const) {
      await pickShapeTool(page, key, tool);
      await expect(page.getByRole("button", { name: `Place ${tool.toLowerCase()}` })).toBeVisible();
    }

    await pickShapeTool(page, "r", "Rectangle");
    await placeShape(page, "Rectangle");
    await expect(elementRow(page, "Rectangle 1")).toBeVisible();
    const width = numberField(page, "Width (mm)");
    const height = numberField(page, "Height (mm)");
    await expect(width).toHaveValue("40");
    await expect(height).toHaveValue("40");
    await capture(page, "shapes-number-fields", {
      around: [
        numberField(page, "Center X (mm)"),
        numberField(page, "Width (mm)"),
        numberField(page, "Corner radius (mm)"),
      ],
    });

    await tabToEither(page, width, { max: 120 });
    await page.keyboard.press("Control+a");
    await page.keyboard.type("60");
    await page.keyboard.press("Enter");
    await expect(width).toHaveValue("60");
    await expect(height).toHaveValue("40");
    await expect(numberField(page, "Corner radius (mm)")).toBeVisible();
    await expect(numberField(page, "Sides")).toHaveCount(0);

    const [left, top, right, bottom] = pathBounds(await pathData(drawnLine(page).first()));
    expect(right - left).toBeGreaterThan(59.5);
    expect(right - left).toBeLessThan(60.5);
    expect(bottom - top).toBeGreaterThan(39.5);
    expect(bottom - top).toBeLessThan(40.5);
  });

  test("Roughen converts the Shape and says what it was, and Mod+Z brings the number fields back", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickShapeTool(page, "o", "Ellipse");
    await placeShape(page, "Ellipse");

    const width = numberField(page, "Width (mm)");
    await expect(width).toBeVisible();

    await page.keyboard.press("ControlOrMeta+Shift+r");
    const converted = page.getByText("Converted from an ellipse to a point-by-point line");
    await expect(converted).toBeVisible();
    await capture(page, "shapes-converted", {
      around: [page.getByRole("textbox", { name: "Name" }), converted],
    });
    await expect(width).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(width).toBeVisible();
    await expect(converted).toHaveCount(0);
  });
});
