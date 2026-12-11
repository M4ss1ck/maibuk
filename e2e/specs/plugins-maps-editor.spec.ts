import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { drawStroke, strokeBetween } from "../support/frame-stroke";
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

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });
const rowMenuTrigger = (page: Page, name: string) =>
  page.getByRole("button", { name: `More actions for ${name}`, exact: true });

const drawnElements = (page: Page) => mapFrame(page).locator("[data-element-id]");
const drawnLine = (page: Page) => mapFrame(page).locator("g[data-element-id] path.map-line");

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

async function pickPencil(page: Page): Promise<void> {
  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Pencil", pressed: true })).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="pencil"]')).toBeVisible();
}

async function backToMaps(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 60,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

function firstPoint(d: string): [number, number] {
  const match = /^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/.exec(d);
  if (match === null) throw new Error(`unexpected Map Line path: ${d}`);
  return [Number(match[1]), Number(match[2])];
}

async function pathData(line: Locator): Promise<string> {
  const d = await line.getAttribute("d");
  if (d === null) throw new Error("the Element's line has no path");
  return d;
}

async function selectElement(page: Page, name: string): Promise<Locator> {
  const row = elementRow(page, name);
  await focusBack(page);
  await tabTo(page, row, { max: 200 });
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(new RegExp(`^${name}`));
  return row;
}

async function runRowMenu(page: Page, name: string, label: string): Promise<void> {
  await selectElement(page, name);
  await tabTo(page, rowMenuTrigger(page, name), { max: 5 });
  await page.keyboard.press("Enter");
  const dialog = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("button", { name: label, exact: true }) });
  const item = dialog.getByRole("button", { name: label, exact: true });
  await tabTo(page, item, { max: 15 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

async function elementNames(page: Page): Promise<string[]> {
  return elementsList(page)
    .locator("li > div > button:first-child > p:first-child")
    .allTextContents();
}

async function pathList(page: Page): Promise<string[]> {
  const lines = await drawnLine(page).all();
  return Promise.all(lines.map(async (line) => (await line.getAttribute("d")) ?? ""));
}

async function viewBox(page: Page): Promise<number[]> {
  const value = await mapFrame(page).locator("svg").getAttribute("viewBox");
  if (value === null) throw new Error("the Frame drew no viewBox");
  return value.split(" ").map(Number);
}

async function focusBack(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 60,
    backwards: true,
  });
}

test.use({
  library: "empty",
  plugins: ["maibuk-maps"],
  pluginApprovals: [
    {
      pluginId: "maibuk-maps",
      granted: ["library:read", "editor:write", "files:pick", "files:save"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-maps" }],
});

test.describe("Maps editor @pointer @wf:plugins-maps-editor @sc:plugin.maibuk-maps.openMap @sc:plugin.maibuk-maps.undo @sc:plugin.maibuk-maps.redo @sc:plugin.maibuk-maps.zoomIn @sc:plugin.maibuk-maps.zoomOut @sc:plugin.maibuk-maps.zoomReset @sc:plugin.maibuk-maps.panLeft @sc:plugin.maibuk-maps.panRight @sc:plugin.maibuk-maps.panUp @sc:plugin.maibuk-maps.panDown @sc:plugin.maibuk-maps.moveLeft @sc:plugin.maibuk-maps.moveRight @sc:plugin.maibuk-maps.moveUp @sc:plugin.maibuk-maps.moveDown @sc:plugin.maibuk-maps.moveLeftFar @sc:plugin.maibuk-maps.moveRightFar @sc:plugin.maibuk-maps.moveUpFar @sc:plugin.maibuk-maps.moveDownFar @sc:plugin.maibuk-maps.selectTool @sc:plugin.maibuk-maps.pencilTool @sc:plugin.maibuk-maps.deleteElement @sandbox", () => {
  test("opens a Map from the list by keyboard and shows the editor", async ({ page }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline");
    await openMap(page, "Coastline");

    await expect(page.getByRole("button", { name: "Pencil", pressed: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Close Layers" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to Maps" })).toBeVisible();
  });

  test("a Pencil stroke becomes a Map Line the Maps list previews and the reopened Map keeps", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline");
    await openMap(page, "Coastline");
    await pickPencil(page);
    await drawStroke(page, mapFrame(page).locator("svg"));

    const line = elementRow(page, "Map Line 1");
    await leaveFrame(page, frameElement(page));
    await tabToEither(page, line, { max: 60 });
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(/^Map Line 1/);
    await expect(drawnElements(page)).toHaveCount(1);
    const drawn = await pathData(drawnLine(page));
    expect(drawn).toMatch(/^M -?\d/);
    await capture(page, "editor");

    await backToMaps(page);
    await expect(mapNames(page).first()).toHaveAccessibleName("Coastline");
    await expect(mapNames(page).first()).toHaveAttribute("src", /%3Cpath%20d%3D%22M%20/);
    await capture(page, "list");

    await openMap(page, "Coastline");
    await expect(elementRow(page, "Map Line 1")).toBeVisible();
    await expect(drawnElements(page)).toHaveCount(1);
    await expect(drawnLine(page)).toHaveAttribute("d", /^M -?\d/);
  });

  test("moves, undoes, redoes, and deletes a Map Line by keyboard, and the reopened Map is empty", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline");
    await openMap(page, "Coastline");
    await pickPencil(page);
    await drawStroke(page, mapFrame(page).locator("svg"));

    await selectElement(page, "Map Line 1");
    await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
      max: 60,
      backwards: true,
    });

    const start = firstPoint(await pathData(drawnLine(page)));

    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[0])
      .toBeCloseTo(start[0] + 1, 2);
    const moved = await pathData(drawnLine(page));

    await page.keyboard.press("Shift+ArrowDown");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[1])
      .toBeCloseTo(start[1] + 10, 2);
    const movedFar = await pathData(drawnLine(page));

    await page.keyboard.press("ControlOrMeta+z");
    await expect(drawnLine(page)).toHaveAttribute("d", moved);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(drawnLine(page)).toHaveAttribute("d", movedFar);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(drawnLine(page)).toHaveAttribute("d", moved);

    await runRowMenu(page, "Map Line 1", "Delete");
    await expect(elementRow(page, "Map Line 1")).toHaveCount(0);
    await expect(drawnElements(page)).toHaveCount(0);

    await backToMaps(page);
    await openMap(page, "Coastline");
    await expect(page.getByText("No Elements yet")).toBeVisible();
    await expect(elementRow(page, "Map Line 1")).toHaveCount(0);
    await expect(drawnElements(page)).toHaveCount(0);
  });

  test("renames, reorders, hides, and locks a Map Line through the Elements list", async ({
    page,
  }) => {
    test.slow();
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline Map");
    await openMap(page, "Coastline Map");
    await pickPencil(page);
    await drawStroke(page, mapFrame(page).locator("svg"));
    await drawStroke(page, mapFrame(page).locator("svg"));
    await expect(drawnElements(page)).toHaveCount(2);

    await runRowMenu(page, "Map Line 1", "Rename");
    const dialog = page.getByRole("dialog", { name: "Rename Element" });
    const field = dialog.getByRole("textbox", { name: "Name" });
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Coastline");
    await tabTo(page, dialog.getByRole("button", { name: "Save" }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(elementRow(page, "Coastline")).toBeVisible();

    await runRowMenu(page, "Coastline", "Move up");
    await expect.poll(async () => (await elementNames(page))[0]).toMatch(/^Coastline/);
    await runRowMenu(page, "Coastline", "Move down");
    await expect.poll(async () => (await elementNames(page))[0]).toMatch(/^Map Line 2/);

    const beforeMove = await pathList(page);
    await focusBack(page);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await pathList(page)).join("|")).not.toBe(beforeMove.join("|"));
    const moved = await pathList(page);

    await runRowMenu(page, "Coastline", "Lock");
    await focusBack(page);
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(200);
    expect(await pathList(page)).toEqual(moved);

    await runRowMenu(page, "Coastline", "Hide");
    await expect(drawnElements(page)).toHaveCount(1);
  });

  test("zooms in, out, and resets, and pans in four directions", async ({ page }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline Map");
    await openMap(page, "Coastline Map");
    await focusBack(page);

    const base = await viewBox(page);
    await page.keyboard.press("ControlOrMeta+=");
    await expect.poll(async () => (await viewBox(page))[2]).toBeCloseTo(base[2] / 1.25, 1);

    await page.keyboard.press("ControlOrMeta+-");
    await expect.poll(async () => (await viewBox(page))[2]).toBeCloseTo(base[2], 1);

    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(async () => (await viewBox(page))[0]).toBeCloseTo(base[0] + 20, 1);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect.poll(async () => (await viewBox(page))[0]).toBeCloseTo(base[0], 1);
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(async () => (await viewBox(page))[1]).toBeCloseTo(base[1] + 20, 1);
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(async () => (await viewBox(page))[1]).toBeCloseTo(base[1], 1);

    await page.keyboard.press("ControlOrMeta+=");
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(async () => (await viewBox(page))[0]).toBeGreaterThan(base[0]);
    await page.keyboard.press("ControlOrMeta+0");
    await expect.poll(async () => await viewBox(page)).toEqual(base);
  });

  test("bare Arrows move the selected line from Back to Maps and keep focus there", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline Map");
    await openMap(page, "Coastline Map");
    await pickPencil(page);
    await drawStroke(page, mapFrame(page).locator("svg"));
    await selectElement(page, "Map Line 1");

    const start = firstPoint(await pathData(drawnLine(page)));
    await focusBack(page);
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[1])
      .toBeCloseTo(start[1] + 1, 2);
    await expect(page.getByRole("button", { name: "Back to Maps" })).toBeFocused();

    const moved = firstPoint(await pathData(drawnLine(page)));
    await page.keyboard.press("ArrowLeft");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[0])
      .toBeCloseTo(moved[0] - 1, 2);
    await expect(page.getByRole("button", { name: "Back to Maps" })).toBeFocused();
  });

  test("keys the Frame does not handle reach the host Commands, and a bare Arrow from the Hidden button moves the selection @wf:plugins-maps-frame-keys", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline Map");
    await openMap(page, "Coastline Map");
    await pickPencil(page);
    await drawStroke(page, mapFrame(page).locator("svg"));
    await expect(drawnElements(page)).toHaveCount(1);

    await runRowMenu(page, "Map Line 1", "Properties");
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    const hidden = page.getByRole("button", { name: "Hidden", exact: true });
    await tabTo(page, hidden, { max: 6, backwards: true });
    const start = firstPoint(await pathData(drawnLine(page)));
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[0])
      .toBeCloseTo(start[0] + 1, 2);
    await expect(hidden).toBeFocused();

    await page.keyboard.press("ControlOrMeta+z");
    await expect
      .poll(async () => firstPoint(await pathData(drawnLine(page)))[0])
      .toBeCloseTo(start[0], 2);

    await tabTo(page, frameElement(page), { max: 40, backwards: true });
    await expect(frameElement(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(drawnElements(page)).toHaveCount(0);
    await expect(elementRow(page, "Map Line 1")).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(drawnElements(page)).toHaveCount(1);
    await expect(elementRow(page, "Map Line 1")).toBeVisible();

    await tabTo(page, frameElement(page), { max: 60 });
    await expect(frameElement(page)).toBeFocused();
    const base = await viewBox(page);
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(async () => (await viewBox(page))[0]).toBeCloseTo(base[0] + 20, 1);
  });

  test("draws nothing off the page, and clips a line that runs past its edge", async ({ page }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Edge Map");
    await openMap(page, "Edge Map");
    await focusBack(page);
    await page.keyboard.press("ControlOrMeta+-");
    await page.keyboard.press("ControlOrMeta+-");
    await page.keyboard.press("ControlOrMeta+-");
    const [x, y, width] = await viewBox(page);
    await expect.poll(async () => (await viewBox(page))[0]).toBeLessThan(0);
    await pickPencil(page);

    const left = x / 2;
    await strokeBetween(page, mapFrame(page).locator("svg"), [left, 20], [left, 60]);
    await strokeBetween(
      page,
      mapFrame(page).locator("svg"),
      [left, 30],
      [width / 4 + x / 2, 50 + y / 4]
    );
    await expect.poll(async () => drawnElements(page).count()).toBeGreaterThan(0);
    await capture(page, "maps-page-edge", { around: [frameElement(page)] });
    await expect(drawnElements(page)).toHaveCount(1);
    await expect(
      mapFrame(page).locator('[clip-path="url(#map-page-clip)"] [data-element-id]')
    ).toHaveCount(1);
  });
});
