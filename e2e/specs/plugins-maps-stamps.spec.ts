import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { clickPagePoint } from "../support/frame-stroke";
import { leaveFrame, pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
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

const drawnElements = (page: Page) => mapFrame(page).locator("g[data-element-id]");
const drawnPaths = (page: Page) => mapFrame(page).locator("g[data-element-id] path.map-line");
const drawnLabels = (page: Page) => mapFrame(page).locator("g[data-element-id] text.map-line");
const recolouredPaths = (page: Page) =>
  mapFrame(page).locator('g[data-element-id] path.map-line[fill="#EF4444"]');

const stampTile = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).filter({ has: page.locator("img") });
const stampPictures = (page: Page) =>
  stampTile(page, "Capital").locator("xpath=..").locator("button > img");

const placeButton = (page: Page, stamp: string) =>
  page.getByRole("button", { name: `Place ${stamp}`, exact: true });

const PAGE_CENTRE_MM: readonly [number, number] = [114.3, 76.2];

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

async function pickInsert(page: Page): Promise<void> {
  await page.keyboard.press("i");
  await expect(
    page.getByRole("button", { name: "Insert", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="insert"]')).toBeVisible();
}

async function pickStamp(page: Page, name: string): Promise<void> {
  await tabToEither(page, stampTile(page, name), { max: 90 });
  await page.keyboard.press("Enter");
  await expect(placeButton(page, name)).toBeVisible();
}

async function placeStamp(page: Page, name: string): Promise<void> {
  const place = placeButton(page, name);
  await tabTo(page, place, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, name)).toBeVisible();
}

function placedAt(transform: string): [number, number] {
  const values = (transform.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (values.length < 2) throw new Error(`unexpected Stamp transform: ${transform}`);
  return [values[0], values[1]];
}

async function stampPoint(element: Locator): Promise<[number, number]> {
  const transform = await element.locator("path.map-line").first().getAttribute("transform");
  if (transform === null) throw new Error("the drawn Stamp has no transform");
  return placedAt(transform);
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

test.describe("Maps Insert tool and Stamps @pointer @wf:plugins-maps-stamps @sc:plugin.maibuk-maps.insertTool @sc:plugin.maibuk-maps.moveRight @sc:plugin.maibuk-maps.deleteElement @sandbox", () => {
  test("the Insert tool picks a Stamp by keyboard, places it, moves it 1 mm, and deletes it", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickInsert(page);

    await expect(stampTile(page, "Capital")).toBeVisible();
    await expect(placeButton(page, "Capital")).toBeVisible();
    await expect(stampPictures(page).last()).toBeVisible();
    expect(await stampPictures(page).count()).toBeGreaterThan(10);
    for (const picture of await stampPictures(page).all()) {
      await expect(picture).toHaveAttribute("src", /^data:image\/svg\+xml,/);
      await expect(picture).toHaveJSProperty("complete", true);
    }
    await capture(page, "stamps-grid");

    await pickStamp(page, "Castle");

    await tabTo(page, placeButton(page, "Castle"), { max: 60 });
    await page.keyboard.press("Enter");
    const row = elementRow(page, "Castle");
    await expect(row).toBeVisible();
    await expect(drawnElements(page)).toHaveCount(1);
    await expect(drawnPaths(page)).not.toHaveCount(0);

    const drawn = drawnElements(page).first();
    const [x, y] = await stampPoint(drawn);
    expect(x).toBeCloseTo(PAGE_CENTRE_MM[0], 1);
    expect(y).toBeCloseTo(PAGE_CENTRE_MM[1], 1);

    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await stampPoint(drawn))[0]).toBeCloseTo(x + 1, 2);

    await page.keyboard.press("Delete");
    await expect(row).toHaveCount(0);
    await expect(drawnElements(page)).toHaveCount(0);
  });

  test("a click in the Frame with the Insert tool places the picked Stamp where the pointer landed", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickInsert(page);
    await pickStamp(page, "Lone mountain");

    const point = [95, 50] as const;
    await clickPagePoint(page, surface(page), point);

    await expect(elementRow(page, "Lone mountain")).toBeVisible();
    await expect(drawnElements(page)).toHaveCount(1);
    const [x, y] = await stampPoint(drawnElements(page).first());
    expect(x).toBeCloseTo(point[0], 0);
    expect(y).toBeCloseTo(point[1], 0);
  });

  test("the scale bar inserted from the grid draws its distance label in the Frame", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickInsert(page);
    await pickStamp(page, "Scale bar");
    await placeStamp(page, "Scale bar");
    await expect(drawnElements(page)).toHaveCount(1);

    const labels = drawnLabels(page);
    await expect(labels).toHaveCount(2);
    await expect(labels.first()).toHaveText("0");
    await expect(labels.last()).toHaveText(/^\d+ km$/);
    await capture(page, "stamps-scale-bar");
  });

  test("a one-colour Stamp takes a new colour from the Stamp color picker", async ({ page }) => {
    await openEditorWithMap(page);
    await pickInsert(page);
    await pickStamp(page, "Town");
    await placeStamp(page, "Town");

    const trigger = page.getByRole("button", { name: "Stamp color" });
    await expect(trigger).toBeVisible();
    await tabToEither(page, trigger, { max: 120 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Stamp color" });
    await expect(picker).toBeVisible();
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#EF4444");
    await page.keyboard.press("Enter");

    const row = elementRow(page, "Town");
    await expect(row).toBeVisible();
    await expect(recolouredPaths(page)).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("places a scene of Stamps and the scale bar, each where it was clicked, for the PR's picture", async ({
    page,
  }) => {
    test.slow();
    await openEditorWithMap(page);
    await pickInsert(page);

    for (const [stamp, point] of [
      ["Capital", [95, 45]],
      ["Castle", [145, 40]],
      ["Lone mountain", [135, 105]],
      ["Lone tree", [150, 95]],
      ["Compass rose", [80, 135]],
      ["Ship", [150, 60]],
      ["Scale bar", [114, 112]],
      ["Town", [90, 100]],
    ] as const) {
      await pickStamp(page, stamp);
      await clickPagePoint(page, surface(page), point);
      await expect(elementRow(page, stamp)).toBeVisible();
      await leaveFrame(page, frameElement(page));
    }

    const trigger = page.getByRole("button", { name: "Stamp color" });
    await tabToEither(page, trigger, { max: 120 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Stamp color" });
    await expect(picker).toBeVisible();
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#EF4444");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();

    await expect(drawnElements(page)).toHaveCount(8);
    await expect(recolouredPaths(page)).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+=");
    await page.keyboard.press("ControlOrMeta+=");
    await capture(page, "stamps-scene");
  });
});
