import type { FrameLocator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  leaveFrame,
  pressUntilFocused,
  tabTo,
  tabToEither,
} from "../support/keyboard";
import { expect, test } from "../support/test";
import { openLayers } from "../support/maps-layers";

const STYLE_COLORS = {
  atlas: { water: "#d7e6ec", ink: "#1f2933" },
  parchment: { water: "#e9ddc4", ink: "#4a3b2a" },
  ink: { water: "#ffffff", ink: "#000000" },
  night: { water: "#14202b", ink: "#e8edf2" },
} as const;

const OVERRIDE = "#EF4444";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const mapNames = (page: Page) => page.getByRole("list").getByRole("img");

const mapFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
const frameElement = (page: Page) => page.locator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("svg");

const pageBackground = (page: Page) => mapFrame(page).locator("svg > rect").first();
const drawnLine = (page: Page) => mapFrame(page).locator("g[data-element-id] path.map-line");

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });

const mapStyleTrigger = (page: Page) => page.getByRole("button", { name: /Map Style$/ });
const lineColorTrigger = (page: Page) => page.getByRole("button", { name: "Map Line color" });
const useMapStyleColor = (page: Page) => page.getByRole("button", { name: "Use Map Style color" });

function hex(color: string): RegExp {
  return new RegExp(`^${color}$`, "i");
}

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

async function openEditorWithMap(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await tabTo(page, page.getByRole("button", { name: /^Coastline\b/ }), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/map$/);
  await expect(surface(page)).toBeVisible();
  await openLayers(page);
}

async function placeRectangle(page: Page): Promise<void> {
  await page.keyboard.press("r");
  await expect(
    page.getByRole("button", { name: "Rectangle", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="rectangle"]')).toBeVisible();
  const place = page.getByRole("button", { name: "Place rectangle" });
  await tabTo(page, place, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, "Rectangle 1")).toBeVisible();
}

async function pickMapStyle(page: Page, style: string): Promise<void> {
  const trigger = mapStyleTrigger(page);
  await leaveFrame(page, frameElement(page));
  await tabToEither(page, trigger, { max: 80 });
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  const group = page.getByRole("radiogroup", { name: "Map Style" });
  await expect(group).toBeVisible();
  const current = group.getByRole("radio", { checked: true });
  await tabTo(page, current, { max: 5 });
  await expect(current).toBeFocused();
  const item = group.getByRole("radio", { name: style, exact: true });
  await pressUntilFocused(page, "ArrowDown", item, { max: 8 });
  await expect(item).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(group).toBeHidden();
  await expect(trigger).toBeFocused();
}

async function pickLineColor(page: Page, value: string): Promise<void> {
  const trigger = lineColorTrigger(page);
  await tabToEither(page, trigger, { max: 80 });
  await page.keyboard.press("Enter");
  const picker = page.getByRole("dialog", { name: "Map Line color" });
  await expect(picker).toBeVisible();
  await expectFocusWithin(picker);
  const field = picker.getByRole("textbox", { name: "Hex color" });
  await tabTo(page, field, { max: 25 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
}

async function backToMaps(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 80,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
}

async function reopenMap(page: Page): Promise<void> {
  await page.reload();
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: /^Coastline\b/ }), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(surface(page)).toBeVisible();
  await openLayers(page);
  await expect(elementRow(page, "Rectangle 1")).toBeVisible();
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

test.describe("Maps Map Styles @wf:plugins-maps-styles @sc:plugin.maibuk-maps.rectangleTool @sc:plugin.maibuk-maps.nextMapStyle @sandbox", () => {
  test("picking a Map Style from the header recolours the page and the Map Line that follows it", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);

    await expect(pageBackground(page)).toHaveAttribute("fill", hex(STYLE_COLORS.atlas.water));
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(STYLE_COLORS.atlas.ink));
    await capture(page, "styles-atlas");

    await pickMapStyle(page, "Night");

    await expect(pageBackground(page)).toHaveAttribute("fill", hex(STYLE_COLORS.night.water));
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(STYLE_COLORS.night.ink));
    await capture(page, "styles-night");
  });

  test("a Map Line's own colour stays an override across a Map Style switch", async ({ page }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);

    await pickLineColor(page, OVERRIDE);
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(OVERRIDE));

    await pickMapStyle(page, "Parchment");

    await expect(pageBackground(page)).toHaveAttribute("fill", hex(STYLE_COLORS.parchment.water));
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(OVERRIDE));
  });

  test("Use Map Style color hands the line back to the Style, which then recolours it", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);
    await pickLineColor(page, OVERRIDE);
    await pickMapStyle(page, "Night");
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(OVERRIDE));

    const clear = useMapStyleColor(page);
    await tabToEither(page, clear, { max: 80 });
    await expect(clear).toBeEnabled();
    await page.keyboard.press("Enter");

    await expect(clear).toBeDisabled();
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(STYLE_COLORS.night.ink));

    await pickMapStyle(page, "Ink");
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(STYLE_COLORS.ink.ink));
  });

  test("the Map Style and the override survive a reload and reopening the Map", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);
    await pickMapStyle(page, "Night");
    await pickLineColor(page, OVERRIDE);
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(OVERRIDE));

    await backToMaps(page);
    await reopenMap(page);

    await expect(mapStyleTrigger(page)).toHaveAccessibleName("Map Style");
    await tabToEither(page, mapStyleTrigger(page), { max: 80 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("radio", { name: "Night", exact: true })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radio", { name: "Night", exact: true })).toBeHidden();
    await expect(pageBackground(page)).toHaveAttribute("fill", hex(STYLE_COLORS.night.water));
    await expect(drawnLine(page)).toHaveAttribute("stroke", hex(OVERRIDE));
  });
});
