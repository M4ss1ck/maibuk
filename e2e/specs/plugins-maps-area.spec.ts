import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { drawArea, scatterPaint } from "../support/frame-stroke";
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

const areaPath = (page: Page) => mapFrame(page).locator("g[data-element-id] path.map-line").first();

const fillPaints = (page: Page) =>
  mapFrame(page).locator('g[data-element-id] path.map-line:not([fill="none"])');

const softEdgeArt = (page: Page) =>
  mapFrame(page).locator('g[data-element-id] > g[filter^="url(#soft-edge-"]');
const softEdgeFilters = (page: Page) => mapFrame(page).locator("defs filter");
const softEdgeBlurs = (page: Page) => mapFrame(page).locator("defs filter feGaussianBlur");
const texturePatterns = (page: Page) => mapFrame(page).locator("defs pattern");
const texturedPaint = (page: Page, id: string) =>
  mapFrame(page).locator(`g[data-element-id] path.map-line[fill="url(#${id})"]`);
const scatterClips = (page: Page) => mapFrame(page).locator("defs clipPath");
const placedStamps = (page: Page) =>
  mapFrame(page).locator("g[data-element-id] path.map-line[transform]");
const scatteredStamps = (page: Page) =>
  mapFrame(page).locator('g[data-element-id] g[clip-path^="url(#fill-clip-"] path.map-line');
const selectionOutlines = (page: Page) =>
  mapFrame(page).locator("g[data-element-id] path.map-selection");

const PAGE_CENTRE_MM: readonly [number, number] = [114.3, 76.2];
const PAGE_MM: readonly [number, number] = [PAGE_CENTRE_MM[0] * 2, PAGE_CENTRE_MM[1] * 2];
const OUTLINE_MM = 30;
const OUTLINE_SIDE_STEPS = 3;

const CLIP_TOLERANCE_PX = 0.5;

function pathBounds(d: string): [number, number, number, number] {
  const values = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (values.length < 4 || values.length % 2 !== 0) {
    throw new Error(`unexpected Fill path: ${d}`);
  }
  const xs = values.filter((_value, index) => index % 2 === 0);
  const ys = values.filter((_value, index) => index % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function placedAt(transform: string): [number, number] {
  const values = (transform.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (values.length < 2) throw new Error(`unexpected Stamp transform: ${transform}`);
  return [values[0], values[1]];
}

async function pathData(path: Locator): Promise<string> {
  const d = await path.getAttribute("d");
  if (d === null) throw new Error("the drawn Element has no path");
  return d;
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

async function pickArea(page: Page): Promise<void> {
  await page.keyboard.press("a");
  await expect(
    page.getByRole("button", { name: "Area", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="area"]')).toBeVisible();
}

async function drawAreaOutline(page: Page): Promise<void> {
  await tabTo(page, frameElement(page), { max: 60 });
  await expect(frameElement(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await capture(page, "area-draft");
  for (const [key, times] of [
    ["Shift+ArrowRight", OUTLINE_SIDE_STEPS],
    ["Shift+ArrowDown", OUTLINE_SIDE_STEPS],
    ["Shift+ArrowLeft", OUTLINE_SIDE_STEPS],
    ["Shift+ArrowUp", OUTLINE_SIDE_STEPS],
  ] as const) {
    for (let step = 0; step < times; step += 1) await page.keyboard.press(key);
    await page.keyboard.press("Enter");
  }

  await expect(elementRow(page, "Fill 1")).toBeVisible();
}

async function openEditorWithArea(page: Page): Promise<void> {
  await openEditorWithMap(page);
  await pickArea(page);
  await drawAreaOutline(page);
}

async function focusProperties(page: Page, target: Locator): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, target, { max: 60 });
  await expect(target).toBeFocused();
}

async function pickOption(page: Page, trigger: Locator, option: string): Promise<void> {
  await focusProperties(page, trigger);
  await page.keyboard.press("Enter");
  const item = page.getByRole("option", { name: option, exact: true });
  await expect(item).toBeVisible();
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", item, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText(option);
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

test.describe("Maps Area tool and Area Fill @pointer @wf:plugins-maps-area @sc:plugin.maibuk-maps.areaTool @sc:plugin.maibuk-maps.roughen @sandbox", () => {
  test("a drag in the Frame with the Area tool encloses the stroke as a Fill the Elements list lists", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickArea(page);

    await drawArea(page, surface(page));

    const row = elementRow(page, "Fill 1");
    await expect(row).toBeVisible();
    await expect(row).toContainText("Fill");
    await expect(fillPaints(page)).toHaveCount(1);

    const [left, top, right, bottom] = pathBounds(await pathData(areaPath(page)));
    expect(right - left).toBeGreaterThan(1);
    expect(bottom - top).toBeGreaterThan(1);
    expect(left).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(0);
    expect(right).toBeLessThan(PAGE_MM[0]);
    expect(bottom).toBeLessThan(PAGE_MM[1]);
    await capture(page, "area-pointer");
  });

  test("the keyboard pen draws a closed Area Fill outline, which Enter on the first point closes", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickArea(page);

    await drawAreaOutline(page);
    await expect(mapFrame(page).locator("path.map-live")).toHaveCount(0);
    await expect(fillPaints(page)).toHaveCount(1);

    const [left, top, right, bottom] = pathBounds(await pathData(areaPath(page)));
    expect(left).toBeCloseTo(PAGE_CENTRE_MM[0], 1);
    expect(top).toBeCloseTo(PAGE_CENTRE_MM[1], 1);
    expect(right).toBeCloseTo(PAGE_CENTRE_MM[0] + OUTLINE_MM, 1);
    expect(bottom).toBeCloseTo(PAGE_CENTRE_MM[1] + OUTLINE_MM, 1);
    const d = await pathData(areaPath(page));
    expect(d.match(/ L /g) ?? []).toHaveLength(3);
    expect(d).toMatch(/ Z$/);
    await capture(page, "area-keyboard");
  });

  test("Roughens the Area Fill's outline by its Shortcut, and Mod+Z restores it", async ({
    page,
  }) => {
    await openEditorWithArea(page);
    await leaveFrame(page, frameElement(page));
    await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
      max: 60,
      backwards: true,
    });

    const before = await pathData(areaPath(page));
    await page.keyboard.press("ControlOrMeta+Shift+r");
    await expect.poll(() => pathData(areaPath(page))).not.toBe(before);
    const bounds = pathBounds(await pathData(areaPath(page)));
    expect(bounds[2] - bounds[0]).toBeGreaterThan(OUTLINE_MM / 2);
    await capture(page, "area-roughen");

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => pathData(areaPath(page))).toBe(before);
  });
});

test.describe("Maps Soft Edge and Fill content @pointer @wf:plugins-maps-fill-content @sc:plugin.maibuk-maps.areaTool @sandbox", () => {
  test("Soft Edge turns on from the properties panel and the Frame draws the fade, which the amount slider deepens", async ({
    page,
  }) => {
    await openEditorWithArea(page);
    await expect(fillPaints(page)).toHaveCount(1);

    const toggle = page.getByRole("switch", { name: "Soft Edge", exact: true });
    await focusProperties(page, toggle);
    await expect(toggle).not.toBeChecked();
    await page.keyboard.press(" ");

    await expect(toggle).toBeChecked();
    await expect(softEdgeArt(page)).toHaveCount(1);
    await expect(softEdgeFilters(page)).toHaveCount(1);
    const blur = softEdgeBlurs(page).first();
    await expect(blur).toHaveAttribute("stdDeviation", "2");
    await expect(fillPaints(page)).toHaveCount(1);

    const amount = page.getByRole("slider", { name: "Soft Edge amount (mm)", exact: true });
    await tabTo(page, amount, { max: 10 });
    await expect(amount).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(softEdgeBlurs(page).first()).toHaveAttribute("stdDeviation", "2.5");
    await expect(softEdgeArt(page)).toHaveCount(1);
    await capture(page, "area-soft-edge");
  });

  test("a Fill takes a texture and a scatter, and the Frame draws the Stamps inside the area", async ({
    page,
  }) => {
    await openEditorWithArea(page);
    await expect(fillPaints(page)).toHaveCount(1);
    const [left, top, right, bottom] = pathBounds(await pathData(areaPath(page)));

    await pickOption(page, page.getByRole("button", { name: /Texture$/ }), "Grass");
    await expect(texturePatterns(page)).toHaveCount(1);
    await expect(texturePatterns(page).first()).toHaveAttribute("id", "texture-grass");
    await expect(texturedPaint(page, "texture-grass")).toHaveCount(1);

    await pickOption(page, page.getByRole("button", { name: /Scatter$/ }), "Castle");
    await expect(scatterClips(page)).toHaveCount(1);
    const stamps = scatteredStamps(page);
    const before = await stamps.count();
    await focusProperties(
      page,
      page.getByRole("slider", { name: "Scatter size and spacing (mm)" })
    );
    await page.keyboard.press("Home");
    await expect.poll(() => stamps.count()).toBeGreaterThan(before);
    await expect(stamps).toHaveCount(await placedStamps(page).count());
    await expect(stamps.first()).toBeVisible();
    const points = await Promise.all(
      (await stamps.all()).map(async (path) => {
        const transform = await path.getAttribute("transform");
        if (transform === null) throw new Error("a scattered Stamp has no transform");
        return placedAt(transform);
      })
    );
    const unique = new Set(points.map(([x, y]) => `${x},${y}`));
    expect(unique.size).toBeGreaterThanOrEqual(4);

    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x).toBeLessThanOrEqual(right);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y).toBeLessThanOrEqual(bottom);
    }

    const paint = await scatterPaint(surface(page));
    const spill = paint.outside.filter((sample) => sample.outsideBy > CLIP_TOLERANCE_PX);
    expect(spill.length).toBeGreaterThan(0);
    for (const sample of spill) expect(sample.painted).toBe(false);
    expect(paint.inside).toBe(true);

    const outlines = selectionOutlines(page);
    await expect(outlines).toHaveCount(1);
    expect(await pathData(outlines.first())).toBe(await pathData(areaPath(page)));

    await capture(page, "area-texture-scatter");
  });
});
