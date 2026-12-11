import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  clickPagePoint,
  dblclickPagePoint,
  dragBendHandle,
  dblclickLabelInk,
  dragTransformHandle,
  fontLoaded,
  type LabelInk,
  labelInk,
  labelLineBaselines,
  millimetresPerPixel,
  textBoxGeometry,
  wheelAt,
} from "../support/frame-stroke";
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

const drawnLabelText = (page: Page) => mapFrame(page).locator("g[data-element-id] text.map-line");
const drawnLabelPaths = (page: Page) =>
  mapFrame(page).locator("g[data-element-id] text.map-line textPath");
const baselinePaths = (page: Page) => mapFrame(page).locator('defs path[id^="label-path-"]');
const bendHandle = (page: Page) => mapFrame(page).locator("[data-bend-handle]");
const labelEditor = (page: Page) => mapFrame(page).locator("textarea.map-label-editor");
const drawnLines = (page: Page) =>
  mapFrame(page).locator("g[data-element-id] text.map-line").last().locator("tspan");
const transformGrip = (page: Page, id: string) =>
  mapFrame(page).locator(`[data-transform-handle-hit="${id}"]`);
const transformBox = (page: Page) => mapFrame(page).locator("[data-transform] .map-transform-box");

const placeLabelButton = (page: Page) =>
  page.getByRole("button", { name: "Place Map Label", exact: true });

const textField = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const fontTrigger = (page: Page) => page.getByRole("button", { name: "Font" });
const bendField = (page: Page) => page.getByRole("textbox", { name: "Bend (mm)", exact: true });

const PAGE_CENTRE_MM: readonly [number, number] = [114.3, 76.2];

const LABEL_PLACEHOLDER = "Write your text here";

interface Baseline {
  start: readonly [number, number];
  control: readonly [number, number];
  end: readonly [number, number];
}

function baseline(d: string): Baseline {
  const match = /^M (-?[\d.]+) (-?[\d.]+) Q (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/.exec(d);
  if (match === null) throw new Error(`unexpected label baseline: ${d}`);
  const [sx, sy, cx, cy, ex, ey] = match.slice(1).map(Number);
  return { start: [sx, sy], control: [cx, cy], end: [ex, ey] };
}

function offChord({ start, control, end }: Baseline): number {
  return (
    (end[0] - start[0]) * (control[1] - start[1]) - (end[1] - start[1]) * (control[0] - start[0])
  );
}

async function baselineData(page: Page): Promise<string> {
  const d = await baselinePaths(page).first().getAttribute("d");
  if (d === null) throw new Error("the Frame draws no label baseline");
  return d;
}

function expectInkOnBaseline({ lengths, ink, baseline: line }: LabelInk): void {
  expect(lengths.length).toBeGreaterThan(0);
  for (const length of lengths) expect(length).toBeGreaterThan(0);
  expect(ink.right - ink.left).toBeGreaterThan(0);
  expect(ink.bottom - ink.top).toBeGreaterThan(0);
  const overhang = Math.max(2, (ink.bottom - ink.top) * 0.2);
  expect(ink.left).toBeGreaterThanOrEqual(line.left - overhang);
  expect(ink.right).toBeLessThanOrEqual(line.right + overhang);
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

async function pickText(page: Page): Promise<void> {
  await page.keyboard.press("t");
  await expect(
    page.getByRole("button", { name: "Text", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="text"]')).toBeVisible();
}

async function placeLabel(page: Page): Promise<void> {
  const place = placeLabelButton(page);
  await tabTo(page, place, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, "Map Label 1")).toBeVisible();
}

async function focusProperties(page: Page, target: Locator): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabToEither(page, target, { max: 60 });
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

async function writeField(page: Page, field: Locator, value: string): Promise<void> {
  await focusProperties(page, field);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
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

test.describe("Maps Map Labels @pointer @wf:plugins-maps-labels @sc:plugin.maibuk-maps.textTool @sc:plugin.maibuk-maps.selectTool @sandbox", () => {
  test("Place Map Label adds a label at the view centre, listed, selected, and drawn along its straight baseline", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);
    await capture(page, "labels-placed-straight");

    const row = elementRow(page, "Map Label 1");
    await expect(row).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(/^Map Label 1/);

    await expect(drawnLabelPaths(page).first()).toHaveText(LABEL_PLACEHOLDER);
    expect(baseline(await baselineData(page)).control).toEqual(PAGE_CENTRE_MM);

    expect(offChord(baseline(await baselineData(page)))).toBe(0);

    expectInkOnBaseline(await labelInk(surface(page)));
  });

  test("a click in the Frame with the Text tool places a Map Label where the pointer landed", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);

    await expect(page.getByRole("button", { name: "Upload…", exact: true })).toHaveCount(0);
    const point = [150, 40] as const;
    await clickPagePoint(page, surface(page), point);

    await expect(elementRow(page, "Map Label 1")).toBeVisible();
    await expect(drawnLabelPaths(page).first()).toHaveText(LABEL_PLACEHOLDER);
    const [x, y] = baseline(await baselineData(page)).control;
    expect(x).toBeCloseTo(point[0], 0);
    expect(y).toBeCloseTo(point[1], 0);

    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Gulf");
    await page.keyboard.press("Escape");
    await expect(labelEditor(page)).toHaveCount(0);
    await expect(drawnLabelPaths(page).first()).toHaveText("Gulf");
    await expect(textField(page)).toHaveValue("Gulf");
    await expect(
      page.getByRole("button", { name: "Text", exact: true, pressed: true })
    ).toBeVisible();

    await tabTo(page, placeLabelButton(page), { max: 60 });
    await page.keyboard.press("i");
    await expect(page.getByRole("button", { name: "Upload…", exact: true })).toBeVisible();
    await expect(placeLabelButton(page)).toHaveCount(0);
  });

  test("the Text field rewrites the drawn label's text", async ({ page }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);

    await writeField(page, textField(page), "North Sea");
    await expect(drawnLabelPaths(page).first()).toHaveText("North Sea");
    await expect(elementRow(page, "Map Label 1")).toBeVisible();
  });

  test("a new Map Label shows its prompt as an italic placeholder the Text field replaces, and clearing the field brings it back", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);
    await capture(page, "labels-placeholder");

    await expect(textField(page)).toHaveValue("");
    await expect(textField(page)).toHaveAttribute("placeholder", LABEL_PLACEHOLDER);
    await expect(drawnLabelText(page).last()).toHaveAttribute("font-style", "italic");
    await expect(drawnLabelText(page).last()).toHaveAttribute("opacity", "0.5");
    await expect(drawnLabelPaths(page).last()).toHaveText(LABEL_PLACEHOLDER);

    await expect(textField(page)).toBeFocused();
    await page.keyboard.type("North Sea");
    await page.keyboard.press("Enter");
    await expect(drawnLabelPaths(page).first()).toHaveText("North Sea");
    await expect(drawnLabelText(page).last()).not.toHaveAttribute("font-style", "italic");
    await expect(
      page.getByRole("button", { name: "Text", exact: true, pressed: true })
    ).toBeVisible();

    await focusProperties(page, textField(page));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await expect(textField(page)).toHaveValue("");
    await expect(drawnLabelText(page).last()).toHaveAttribute("font-style", "italic");
    await expect(drawnLabelPaths(page).last()).toHaveText(LABEL_PLACEHOLDER);
    await expect(elementRow(page, "Map Label 1")).toBeVisible();
  });

  test("a double click on a Map Label with the Select tool opens its text box on the Map", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    const point = [150, 40] as const;
    await clickPagePoint(page, surface(page), point);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Gulf");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("Gulf");

    await tabTo(page, placeLabelButton(page), { max: 60 });
    await page.keyboard.press("v");
    await expect(mapFrame(page).locator('svg[data-tool="select"]')).toBeVisible();
    await clickPagePoint(page, surface(page), [30, 130]);
    await expect(textField(page)).toHaveCount(0);

    await dblclickPagePoint(page, surface(page), point);
    await expect(labelEditor(page)).toBeFocused();
    await expect(labelEditor(page)).toHaveValue("Gulf");
    await expect(
      page.getByRole("button", { name: "Select", exact: true, pressed: true })
    ).toBeVisible();
    await page.keyboard.type("Gulf of Mexico");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("Gulf of Mexico");
    await expect(
      page.getByRole("button", { name: "Select", exact: true, pressed: true })
    ).toBeVisible();
  });

  test("the Font select draws the label in a bundled face declared in the Plugin's own folder", async ({
    page,
  }) => {
    const fontRequests: string[] = [];
    page.on("request", (request) => {
      if (/\.(?:ttf|otf|woff2?)(?:[?#]|$)/i.test(request.url())) fontRequests.push(request.url());
    });

    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);

    await pickOption(page, fontTrigger(page), "Cinzel");

    const ink = drawnLabelText(page).last();
    await expect(ink).toHaveAttribute("font-family", "Cinzel");
    await expect(ink).toHaveCSS("font-family", /Cinzel/);
    await expect.poll(() => fontLoaded(surface(page), "Cinzel")).toBe(true);

    const appOrigin = new URL(page.url()).origin;
    const foreign = fontRequests.filter((url) => new URL(url).origin !== appOrigin);
    expect(foreign).toEqual([]);
  });

  test("the Bend field bows the baseline off the chord, and dragging its handle with the pointer changes the Bend value", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);

    await tabTo(page, placeLabelButton(page), { max: 60 });
    await page.keyboard.press("v");
    await expect(
      page.getByRole("button", { name: "Select", exact: true, pressed: true })
    ).toBeVisible();
    await expect(mapFrame(page).locator('svg[data-tool="select"]')).toBeVisible();

    await writeField(page, bendField(page), "6");
    await expect.poll(async () => offChord(baseline(await baselineData(page)))).not.toBe(0);

    const pathId = await baselinePaths(page).first().getAttribute("id");
    await expect(drawnLabelPaths(page).first()).toHaveAttribute("href", `#${pathId}`);
    await expect(drawnLabelPaths(page).first()).toHaveText(LABEL_PLACEHOLDER);
    await capture(page, "labels-curved");
    expectInkOnBaseline(await labelInk(surface(page)));

    const handle = bendHandle(page);
    await expect(handle).toBeVisible();
    await dragBendHandle(page, surface(page), handle, [PAGE_CENTRE_MM[0], PAGE_CENTRE_MM[1] - 10]);
    await expect.poll(async () => Number(await bendField(page).inputValue())).toBeGreaterThan(6);
    const dragged = Number(await bendField(page).inputValue());
    expect(dragged).toBeLessThan(12);
  });

  test("the label, its text, font, and bend survive a reload and reopening the Map", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await pickText(page);
    await placeLabel(page);

    await writeField(page, textField(page), "North Sea");
    await pickOption(page, fontTrigger(page), "Cinzel");
    await writeField(page, bendField(page), "6");
    await expect(drawnLabelPaths(page).first()).toHaveText("North Sea");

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
    await expect(elementRow(page, "Map Label 1")).toBeVisible();
    await expect(drawnLabelPaths(page).first()).toHaveText("North Sea");
    await expect(drawnLabelText(page).last()).toHaveAttribute("font-family", "Cinzel");
    expect(offChord(baseline(await baselineData(page)))).not.toBe(0);
  });
});

const widthField = (page: Page) => page.getByRole("textbox", { name: "Width (mm)", exact: true });
const rotationField = (page: Page) =>
  page.getByRole("textbox", { name: "Rotation (degrees)", exact: true });
const autoWidth = (page: Page) => page.getByRole("switch", { name: "Auto width" });

async function boxWidth(page: Page): Promise<number> {
  const width = await transformBox(page).getAttribute("width");
  if (width === null) throw new Error("the Frame draws no transform box");
  return Number(width);
}

async function clickToPlace(page: Page, point: readonly [number, number]): Promise<void> {
  await pickText(page);
  await clickPagePoint(page, surface(page), point);
  await expect(labelEditor(page)).toBeFocused();
}

async function pickSelectInFrame(page: Page): Promise<void> {
  await page.keyboard.press("v");
  await expect(mapFrame(page).locator('svg[data-tool="select"]')).toBeVisible();
}

test.describe("Maps Map Label text box @pointer @wf:plugins-maps-labels @sc:plugin.maibuk-maps.textTool @sc:plugin.maibuk-maps.selectTool @sandbox", () => {
  const POINT = [114.3, 76.2] as const;
  const WORDS = "Gulf of the Seven Isles";

  test("Escape commits the text box and hands the keys back to the tool Shortcuts, as one undo step", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    const empty = await textBoxGeometry(labelEditor(page));
    expect(empty.promptInk).toBeGreaterThan(0);
    expect(empty.width).toBeGreaterThanOrEqual(empty.promptInk);
    await capture(page, "labels-text-box-open");
    await page.keyboard.type("Seven Eves");
    await expect(
      page.getByRole("button", { name: "Text", exact: true, pressed: true })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(labelEditor(page)).toHaveCount(0);
    await expect(drawnLabelPaths(page).first()).toHaveText("Seven Eves");
    await capture(page, "labels-text-box-committed");

    await pickSelectInFrame(page);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(drawnLabelPaths(page).last()).toHaveText(LABEL_PLACEHOLDER);
    await expect(elementRow(page, "Map Label 1")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(drawnLabelPaths(page).first()).toHaveText("Seven Eves");
  });

  test("a press on the Map and a Tab both commit the text box", async ({ page }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    await page.keyboard.type("Gulf");
    await page.keyboard.press("Escape");
    await pickSelectInFrame(page);

    await dblclickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Bay");
    await clickPagePoint(page, surface(page), [30, 130]);
    await expect(labelEditor(page)).toHaveCount(0);
    await expect(drawnLabelPaths(page).first()).toHaveText("Bay");

    await dblclickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Sound");
    await page.keyboard.press("Tab");
    await expect(labelEditor(page)).toHaveCount(0);
    await expect(drawnLabelPaths(page).first()).toHaveText("Sound");
  });

  test("an empty commit keeps the placeholder, and the box fits one letter or a long sentence on one line", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).last()).toHaveText(LABEL_PLACEHOLDER);
    await pickSelectInFrame(page);
    await clickPagePoint(page, surface(page), POINT);
    const promptWidth = await boxWidth(page);

    await dblclickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("A");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("A");
    await expect.poll(() => boxWidth(page)).toBeLessThan(promptWidth / 4);
    await expect.poll(() => boxWidth(page)).toBeGreaterThan(0);

    const sentence = "The Great Southern Gulf of the Seven Kingdoms";
    await dblclickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type(sentence);
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText(sentence);
    await expect.poll(() => boxWidth(page)).toBeGreaterThan(promptWidth);
    await expect(autoWidth(page)).toBeChecked();
    expectInkOnBaseline(await labelInk(surface(page)));
    await capture(page, "labels-long-auto");
  });

  test("Enter writes three lines, drawn one under the other, and a multi-line label does not bend", async ({
    page,
  }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    await page.keyboard.type("North");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Sea");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Coast");
    await expect(labelEditor(page)).toHaveValue("North\nSea\nCoast");
    await page.keyboard.press("Escape");
    await expect(drawnLines(page)).toHaveText(["North", "Sea", "Coast"]);
    await capture(page, "labels-three-lines");

    const ys = await labelLineBaselines(surface(page));
    expect(ys[1]).toBeGreaterThan(ys[0]);
    expect(ys[2] - ys[1]).toBeCloseTo(ys[1] - ys[0], 5);

    await expect(textField(page)).toHaveValue("North\nSea\nCoast");
    await expect(bendField(page)).toBeDisabled();
    await pickSelectInFrame(page);
    await clickPagePoint(page, surface(page), POINT);
    await expect(transformBox(page)).toBeVisible();
    await expect(bendHandle(page)).toHaveCount(0);
  });

  test("a side handle drag sets a fixed width the text wraps at, and a bent one-line label keeps its curve", async ({
    page,
  }) => {
    const at = [118, 76.2] as const;
    await openEditorWithMap(page);
    await clickToPlace(page, at);
    await page.keyboard.type(WORDS);
    await page.keyboard.press("Escape");
    await pickSelectInFrame(page);
    await clickPagePoint(page, surface(page), at);
    const before = await boxWidth(page);
    await expect(transformGrip(page, "e")).toBeVisible();

    await dragTransformHandle(page, surface(page), transformGrip(page, "e"), [
      at[0] + before / 4,
      at[1],
    ]);
    await expect(autoWidth(page)).not.toBeChecked();
    await expect.poll(() => drawnLines(page).count()).toBeGreaterThan(1);
    const lines = await drawnLines(page).allTextContents();
    expect(lines.join(" ")).toBe(WORDS);
    const fixed = await boxWidth(page);
    expect(fixed).toBeLessThan(before * 0.8);
    expect(Number(await widthField(page).inputValue())).toBeCloseTo(fixed, 0);
    await capture(page, "labels-fixed-wrap");

    await focusProperties(page, autoWidth(page));
    await page.keyboard.press("Space");
    await expect(drawnLabelPaths(page).first()).toHaveText(WORDS);

    await expect(bendField(page)).toBeEnabled();
    await writeField(page, bendField(page), "6");
    await expect.poll(async () => offChord(baseline(await baselineData(page)))).not.toBe(0);
    await expect(drawnLabelPaths(page).first()).toHaveText(WORDS);
  });

  test("the text box sits over a turned label on a zoomed Map", async ({ page }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    await page.keyboard.type("Delta");
    await page.keyboard.press("Escape");
    await writeField(page, rotationField(page), "30");
    await wheelAt(page, surface(page), [0.5, 0.5], { notches: 3 });
    await tabTo(page, placeLabelButton(page), { max: 60 });
    await page.keyboard.press("v");
    await expect(mapFrame(page).locator('svg[data-tool="select"]')).toBeVisible();
    const ink = await labelInk(surface(page));
    const centre = await dblclickLabelInk(page, surface(page), frameElement(page));
    await expect(labelEditor(page)).toBeFocused();
    await expect(labelEditor(page)).toHaveValue("Delta");
    await capture(page, "labels-zoomed-turned-edit");
    const geometry = await textBoxGeometry(labelEditor(page));
    expect(geometry.transform).toContain("rotate(30deg)");
    const box = await labelEditor(page).boundingBox();
    if (box === null) throw new Error("the text box has no box");
    expect(Math.abs(box.x + box.width / 2 - centre.x)).toBeLessThan(Math.max(12, box.width * 0.15));
    expect(Math.abs(box.y + box.height / 2 - centre.y)).toBeLessThan(
      Math.max(12, box.height * 0.5)
    );
    const mmPerPx = await millimetresPerPixel(surface(page));
    expect(geometry.fontPx).toBeCloseTo(6 / mmPerPx, 0);
    expect(ink.ink.right).toBeGreaterThan(ink.ink.left);
    await page.keyboard.type("Delta Bay");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("Delta Bay");
  });

  test("the text box works with Properties minimised and on a narrow window", async ({ page }) => {
    await openEditorWithMap(page);
    await pickText(page);
    const minimise = page.getByRole("button", { name: "Minimise Properties" });
    await tabTo(page, minimise, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(textField(page)).toHaveCount(0);
    await clickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Isle");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("Isle");
    await expect(
      page.getByRole("button", { name: "Text", exact: true, pressed: true })
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await pickSelectInFrame(page);
    await dblclickPagePoint(page, surface(page), POINT);
    await expect(labelEditor(page)).toBeFocused();
    await page.keyboard.type("Isle of Mist");
    await page.keyboard.press("Escape");
    await expect(drawnLabelPaths(page).first()).toHaveText("Isle of Mist");
    await capture(page, "labels-narrow-edit");
  });

  test("three lines in a fixed box survive a reload", async ({ page }) => {
    await openEditorWithMap(page);
    await clickToPlace(page, POINT);
    await page.keyboard.type("North");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Sea of the Long Winter");
    await page.keyboard.press("Escape");
    await writeField(page, widthField(page), "30");
    await expect(autoWidth(page)).not.toBeChecked();
    const lines = await drawnLines(page).allTextContents();
    expect(lines.length).toBeGreaterThan(2);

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
    await expect(drawnLines(page)).toHaveText(lines);
  });
});
