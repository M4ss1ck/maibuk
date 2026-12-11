import type { FrameLocator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { clickPagePoint } from "../support/frame-stroke";
import { leaveFrame, pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";
import { openLayers } from "../support/maps-layers";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const mapNames = (page: Page) => page.getByRole("list").getByRole("img");

const mapFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
const frameElement = (page: Page) => page.locator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("svg");

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });

const filledPaths = (page: Page) =>
  mapFrame(page).locator('g[data-element-id] path.map-line:not([fill="none"])');

const fillColor = (page: Page) => page.getByText("Fill color", { exact: true });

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

async function pickBucket(page: Page): Promise<void> {
  await page.keyboard.press("b");
  await expect(
    page.getByRole("button", { name: "Bucket", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="bucket"]')).toBeVisible();
}

function pathCentre(d: string): [number, number] {
  const values = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (values.length < 4 || values.length % 2 !== 0) {
    throw new Error(`unexpected Map Line path: ${d}`);
  }
  const xs = values.filter((_value, index) => index % 2 === 0);
  const ys = values.filter((_value, index) => index % 2 === 1);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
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

test.describe("Maps Bucket and Fills @pointer @wf:plugins-maps-fills @sc:plugin.maibuk-maps.bucketTool @sandbox", () => {
  test("the Bucket pours a Fill into a placed Rectangle, which the Elements list lists and the Frame draws filled", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);
    await pickBucket(page);
    await expect(fillColor(page)).toBeVisible();

    const rect = mapFrame(page).locator("g[data-element-id] path.map-line").first();
    const d = await rect.getAttribute("d");
    if (d === null) throw new Error("the Rectangle has no path");
    await clickPagePoint(page, surface(page), pathCentre(d));

    const fill = elementRow(page, "Fill 1");
    await expect(fill).toBeVisible();
    await expect(fill).toContainText("Fill");
    await expect(filledPaths(page)).toHaveCount(1);
    await capture(page, "fills-poured");
  });

  test("the Bucket's key and Enter pour at the Frame's crosshair, and Mod+Z removes the Fill", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);
    await pickBucket(page);

    await tabTo(page, frameElement(page), { max: 60 });
    await expect(frameElement(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(elementRow(page, "Fill 1")).toBeVisible();
    await expect(filledPaths(page)).toHaveCount(1);
    await capture(page, "fills-keyboard");

    await page.keyboard.press("ControlOrMeta+z");
    await expect(elementRow(page, "Fill 1")).toHaveCount(0);
    await expect(filledPaths(page)).toHaveCount(0);
  });

  test("a poured Fill is still drawn and listed after a reload and reopening the Map", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await placeRectangle(page);
    await pickBucket(page);
    await tabTo(page, frameElement(page), { max: 60 });
    await expect(frameElement(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(elementRow(page, "Fill 1")).toBeVisible();

    await leaveFrame(page, frameElement(page));
    await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
      max: 60,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: /^Coastline\b/ }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(surface(page)).toBeVisible();
    await openLayers(page);
    await expect(elementRow(page, "Fill 1")).toBeVisible();
    await expect(filledPaths(page)).toHaveCount(1);
  });
});
