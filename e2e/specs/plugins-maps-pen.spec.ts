import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { eraseAcross } from "../support/frame-stroke";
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
const surface = (page: Page) => mapFrame(page).locator("#surface");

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

async function pickPen(page: Page): Promise<void> {
  await page.keyboard.press("n");
  await expect(page.getByRole("button", { name: "Pen", exact: true, pressed: true })).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="pen"]')).toBeVisible();
}

async function drawClosedOutline(page: Page): Promise<void> {
  await tabTo(page, frameElement(page), { max: 60 });
  await expect(frameElement(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(surface(page)).toHaveAttribute("aria-label", "Pen line, 1 point");
  await capture(page, "pen-draft");

  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Enter");

  await expect(drawnElements(page)).toHaveCount(1);
}

async function openEditorWithOutline(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await openMap(page, "Coastline");
  await pickPen(page);
  await drawClosedOutline(page);
  await leaveFrame(page, frameElement(page));
}

async function focusBack(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 60,
    backwards: true,
  });
}

async function selectRow(page: Page, name: string): Promise<Locator> {
  const row = elementRow(page, name);
  await focusBack(page);
  await tabTo(page, row, { max: 200 });
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(new RegExp(`^${name}`));
  return row;
}

async function openProperties(page: Page, name: string): Promise<void> {
  await selectRow(page, name);
  await tabTo(page, rowMenuTrigger(page, name), { max: 5 });
  await page.keyboard.press("Enter");
  const dialog = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("button", { name: "Properties", exact: true }) });
  const item = dialog.getByRole("button", { name: "Properties", exact: true });
  await tabTo(page, item, { max: 15 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
}

const lineStyleTrigger = (page: Page) => page.getByRole("button", { name: /Line style$/ });

async function pickLineStyle(page: Page, option: string): Promise<void> {
  const trigger = lineStyleTrigger(page);
  await tabTo(page, trigger, { max: 20 });
  await page.keyboard.press("Enter");
  const item = page.getByRole("option", { name: option, exact: true });
  await expect(item).toBeVisible();
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", item, { max: 10 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveText(option);
  await expect(trigger).toBeFocused();
}

async function pathData(line: Locator): Promise<string> {
  const d = await line.getAttribute("d");
  if (d === null) throw new Error("the Element's line has no path");
  return d;
}

async function pathList(page: Page): Promise<string[]> {
  const lines = await drawnLine(page).all();
  return Promise.all(lines.map(async (line) => (await line.getAttribute("d")) ?? ""));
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

async function elementNames(page: Page): Promise<string[]> {
  return elementsList(page)
    .locator("li > div > button:first-child > p:first-child")
    .allTextContents();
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

test.describe("Maps Pen, Eraser, line styles, and Roughen @pointer @wf:plugins-maps-pen @sc:plugin.maibuk-maps.penTool @sc:plugin.maibuk-maps.eraserTool @sc:plugin.maibuk-maps.roughen @sandbox", () => {
  test("the keyboard pen draws a closed outline the Elements list lists as a Map Line", async ({
    page,
  }) => {
    await openEditorWithOutline(page);

    const row = await selectRow(page, "Map Line 1");
    await expect(row).toBeFocused();
    await expect(drawnElements(page)).toHaveCount(1);

    const d = await pathData(drawnLine(page).first());
    expect(d).toMatch(/^M -?\d/);
    expect(d.match(/ L /g) ?? []).toHaveLength(3);
    expect(d).toMatch(/ Z$/);
  });

  test("changes the selected line's Line style to Coast and back, and turns Encloses Fills off", async ({
    page,
  }) => {
    await openEditorWithOutline(page);
    await openProperties(page, "Map Line 1");

    const styleTrigger = lineStyleTrigger(page);
    await tabTo(page, styleTrigger, { max: 20 });
    await expect(styleTrigger).toHaveText("Plain");
    await expect(drawnLine(page).first()).toHaveAttribute("stroke-width", "0.6");

    await pickLineStyle(page, "Coast");
    await expect(drawnLine(page).first()).toHaveAttribute("stroke-width", "0.9");
    const encloses = page.getByRole("switch", { name: "Encloses Fills" });
    await expect(encloses).toBeChecked();
    await capture(page, "pen-styles");

    await pickLineStyle(page, "Plain");
    await expect(drawnLine(page).first()).toHaveAttribute("stroke-width", "0.6");

    await tabTo(page, encloses, { max: 20 });
    await expect(encloses).toBeChecked();
    await page.keyboard.press(" ");
    await expect(encloses).not.toBeChecked();
  });

  test("Roughens the selected Map Line by its Shortcut, and Mod+Z restores its path", async ({
    page,
  }) => {
    await openEditorWithOutline(page);
    await focusBack(page);

    const before = await pathList(page);
    expect(before).toHaveLength(1);

    await page.keyboard.press("ControlOrMeta+Shift+r");
    await expect.poll(async () => (await pathList(page)).join("|")).not.toBe(before.join("|"));
    await capture(page, "pen-roughen");

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await pathList(page)).join("|")).toBe(before.join("|"));
  });

  test("an Eraser drag across the Map Line splits it into two Map Lines", async ({ page }) => {
    await openEditorWithOutline(page);
    await focusBack(page);

    await page.keyboard.press("e");
    await expect(
      page.getByRole("button", { name: "Eraser", exact: true, pressed: true })
    ).toBeVisible();
    await expect(mapFrame(page).locator('svg[data-tool="eraser"]')).toBeVisible();

    const [left, top, right, bottom] = pathBounds(await pathData(drawnLine(page).first()));
    const middle = (top + bottom) / 2;
    await eraseAcross(page, mapFrame(page).locator("svg"), [left - 3, middle], [right + 3, middle]);

    const rows = elementsList(page).getByRole("button", { name: /^More actions for / });
    await expect(rows).toHaveCount(2);
    const names = await elementNames(page);
    expect(names.filter((name) => name.startsWith("Map Line 1 2"))).toHaveLength(1);
    expect(names.filter((name) => /^Map Line 1(?! 2)/.test(name))).toHaveLength(1);
  });
});
