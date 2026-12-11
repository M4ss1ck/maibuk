import { readFile } from "node:fs/promises";
import type { Download, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { forceDownloadSaves } from "../support/save-picker";
import { SEED_BOOK } from "../support/seed/names";
import { expect, test } from "../support/test";
import { openLayers } from "../support/maps-layers";
import { labelLineBaselines } from "../support/frame-stroke";
import { inkBands } from "../support/png-ink";

const MAP = "Coastline";
const LABEL_TEXT = "Cape Wrath";
const WRAPPED_TEXT = "CAPE OF THE NORTH WIND";

const PRINTED_AT_150_DPI = { widthPx: 900, heightPx: 1350 };

const PLACED = { widthPx: Math.round((2000 * 152.4) / 228.6), heightPx: 2000 };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const mapNames = (page: Page) => page.getByRole("list").getByRole("img");

const mapFrame = (page: Page) => page.frameLocator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("svg");

const elementsList = (page: Page) =>
  page.getByRole("list").filter({ has: page.getByRole("button", { name: /^More actions for / }) });
const elementRow = (page: Page, name: string) =>
  elementsList(page).getByRole("button", { name: new RegExp(`^${name}`) });

const placeLabelButton = (page: Page) => page.getByRole("button", { name: "Place Map Label" });

const textField = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const bendField = (page: Page) => page.getByRole("textbox", { name: "Bend (mm)", exact: true });
const widthField = (page: Page) => page.getByRole("textbox", { name: "Width (mm)", exact: true });

const placeButton = (page: Page) =>
  page.getByRole("button", { name: /^Place in a Chapter or Note/ });
const exportTrigger = (page: Page) => page.getByRole("button", { name: "Export", exact: true });
const dpiField = (page: Page) => page.getByRole("textbox", { name: "DPI", exact: true });
const saveButton = (page: Page) => page.getByRole("button", { name: /^Save/ });

async function openExportPanel(page: Page): Promise<void> {
  await tabTo(page, exportTrigger(page), { max: 90 });
  await page.keyboard.press("Enter");
  await expect(saveButton(page)).toBeVisible();
}

async function openMaps(page: Page): Promise<void> {
  await expect(navOption(page, "Maps")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Maps"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

async function pick(page: Page, trigger: Locator, option: string): Promise<void> {
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  const listbox = page.getByRole("listbox").last();
  await expect(listbox).toBeVisible();
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", listbox.getByRole("option", { name: option }), {
    max: 30,
  });
  await page.keyboard.press("Enter");
}

async function createMap(page: Page): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: "New Map" }), { max: 60 });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New Map" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(MAP);
  await pick(page, dialog.getByRole("button", { name: /Book$/ }), SEED_BOOK.title);
  await tabTo(page, dialog.getByRole("radio", { name: "Landscape page" }), { max: 20 });
  await pressUntilFocused(page, "ArrowLeft", dialog.getByRole("radio", { name: "Portrait page" }));
  await expect(dialog.getByRole("radio", { name: "Portrait page" })).toBeChecked();
  await tabTo(page, dialog.getByRole("button", { name: "Create" }), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(mapNames(page).first()).toHaveAccessibleName(MAP);
}

async function openEditorWithMap(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page);
  await tabTo(page, page.getByRole("button", { name: new RegExp(`^${MAP}\\b`) }), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/map$/);
  await expect(surface(page)).toBeVisible();
  await openLayers(page);
}

async function placeLabel(page: Page): Promise<void> {
  await page.keyboard.press("t");
  await expect(
    page.getByRole("button", { name: "Text", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="text"]')).toBeVisible();
  await tabTo(page, placeLabelButton(page), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(elementRow(page, "Map Label 1")).toBeVisible();
}

async function writeField(page: Page, field: Locator, value: string): Promise<void> {
  await tabToEither(page, field, { max: 120 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(value);
}

async function curveLabel(page: Page): Promise<void> {
  await placeLabel(page);
  await writeField(page, textField(page), LABEL_TEXT);
  await writeField(page, bendField(page), "6");
}

async function enterForDownload(page: Page): Promise<Download> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Enter"),
  ]);
  return download;
}

async function saveByKeyboard(page: Page, button: Locator): Promise<Download> {
  await tabTo(page, button, { max: 90 });
  return enterForDownload(page);
}

async function downloadBytes(download: Download): Promise<Uint8Array> {
  const path = await download.path();
  if (path === null) throw new Error("the browser kept no file for the download");
  return new Uint8Array(await readFile(path));
}

function pngSize(bytes: Uint8Array): { widthPx: number; heightPx: number } {
  const file = Buffer.from(bytes);
  expect(file.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)).toBe(true);
  expect(file.subarray(12, 16).toString("latin1")).toBe("IHDR");
  return { widthPx: file.readUInt32BE(16), heightPx: file.readUInt32BE(20) };
}

function dataUriBytes(uri: string): Buffer {
  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(uri);
  if (match === null) throw new Error(`not a data URI: ${uri.slice(0, 60)}`);
  return Buffer.from(match[2], "base64");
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

test.describe("Maps export: Place a Map in a Chapter @pointer @wf:plugins-maps-place @sc:plugin.maibuk-maps.textTool @sandbox", () => {
  test("Place in a Chapter opens it with the Map's picture in its editor", async ({ page }) => {
    await forceDownloadSaves(page);
    await openEditorWithMap(page);
    await curveLabel(page);

    await tabTo(page, placeButton(page), { max: 90 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Place Map" });
    await expect(dialog).toBeVisible();
    await pick(page, dialog.getByRole("button", { name: /Chapter or Note$/ }), "Arrival");
    const altText = dialog.getByRole("textbox", { name: "Alt text" });
    await expect(altText).toHaveValue(MAP);
    await expect(dialog.getByRole("button", { name: "Place", exact: true })).toBeEnabled();
    await capture(page, "maps-export-place-dialog", { around: [dialog] });

    await tabTo(page, dialog.getByRole("button", { name: "Place", exact: true }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();

    await expect(page.getByRole("textbox", { name: "Text of Arrival" })).toBeVisible();
    await expect(page).toHaveURL(/\/book\/[^/]+$/);
    const figure = page
      .getByRole("textbox", { name: "Text of Arrival" })
      .locator("figure[data-image]");
    await expect(figure).toHaveCount(1);
    const image = figure.locator("img");
    await expect(image).toHaveAttribute("alt", MAP);
    await expect(image).toHaveAttribute("src", /^data:image\//);
    await expect(image).toHaveJSProperty("naturalWidth", PLACED.widthPx);
    await expect(image).toHaveJSProperty("naturalHeight", PLACED.heightPx);
    await capture(page, "maps-export-placed", { around: [figure] });
  });

  test("Escape closes the Place dialog and returns focus to its button", async ({ page }) => {
    await forceDownloadSaves(page);
    await openEditorWithMap(page);
    await curveLabel(page);

    const trigger = placeButton(page);
    await tabTo(page, trigger, { max: 90 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Place Map" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Alt text" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(surface(page)).toBeVisible();
  });
});

test.describe("Maps export: save a Map as PNG or SVG @pointer @wf:plugins-maps-export @sc:plugin.maibuk-maps.textTool @sandbox", () => {
  test("Save downloads a PNG drawn at the print width and DPI the author picks", async ({
    page,
  }) => {
    await forceDownloadSaves(page);
    await openEditorWithMap(page);
    await curveLabel(page);
    await openExportPanel(page);

    await expect(page.getByText(/1800 × 2700 px/)).toBeVisible();
    await writeField(page, dpiField(page), "150");
    await expect(page.getByText(/900 × 1350 px/)).toBeVisible();

    await tabTo(page, saveButton(page), { max: 90 });
    await capture(page, "maps-export-panel", { around: [placeButton(page), saveButton(page)] });
    const download = await enterForDownload(page);
    expect(download.suggestedFilename()).toBe(`${MAP}.png`);
    const bytes = await downloadBytes(download);

    expect(pngSize(bytes)).toEqual(PRINTED_AT_150_DPI);
  });

  test("Save downloads an SVG that draws the curved label in its embedded face, with no editor marks", async ({
    page,
  }) => {
    await forceDownloadSaves(page);
    await openEditorWithMap(page);
    await curveLabel(page);
    await openExportPanel(page);

    await expect(page.getByRole("radio", { name: "PNG", exact: true })).toBeChecked();
    await tabTo(page, page.getByRole("radio", { name: "PNG", exact: true }), { max: 90 });
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "SVG", exact: true })).toBeChecked();
    await expect(dpiField(page)).toHaveCount(0);
    await capture(page, "maps-export-svg", { around: [placeButton(page), saveButton(page)] });

    const download = await saveByKeyboard(page, saveButton(page));
    expect(download.suggestedFilename()).toBe(`${MAP}.svg`);
    const bytes = await downloadBytes(download);
    const svg = new TextDecoder().decode(bytes);

    expect(svg).toMatch(/<svg\b[^>]*\bwidth="152\.4mm"/);
    expect(svg).toMatch(/<svg\b[^>]*\bheight="228\.6mm"/);
    expect(svg).toContain("<textPath");
    expect(svg).toContain(LABEL_TEXT);

    const face = /@font-face\{font-family:"IM Fell English";src:url\((data:[^)]+)\)\}/.exec(svg);
    expect(face).not.toBeNull();
    const font = dataUriBytes(face?.[1] ?? "");
    expect(font.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x01, 0x00, 0x00]));

    expect(svg).not.toContain("data-element-id");
    expect(svg).not.toContain("data-selected");
  });

  test("Save writes a wrapped Map Label as the lines the Frame drew, in the SVG and the PNG (#800)", async ({
    page,
  }) => {
    await forceDownloadSaves(page);
    await openEditorWithMap(page);
    await placeLabel(page);
    await writeField(page, textField(page), WRAPPED_TEXT);
    await writeField(page, widthField(page), "30");
    const frameLines = mapFrame(page)
      .locator("g[data-element-id] text.map-line")
      .last()
      .locator("tspan");
    await expect.poll(() => frameLines.count()).toBeGreaterThan(1);
    const lines = await frameLines.allTextContents();
    const baselines = await labelLineBaselines(surface(page));
    expect(lines.join(" ")).toBe(WRAPPED_TEXT);

    await openExportPanel(page);
    await tabTo(page, page.getByRole("radio", { name: "PNG", exact: true }), { max: 90 });
    await page.keyboard.press("ArrowRight");
    await expect(dpiField(page)).toHaveCount(0);
    const svg = new TextDecoder().decode(
      await downloadBytes(await saveByKeyboard(page, saveButton(page)))
    );
    const texts = [...svg.matchAll(/<text [^>]*fill="(?!none)[^"]*"[^>]*>(.*?)<\/text>/g)];
    const ink = texts[texts.length - 1]?.[1] ?? "";
    const spans = [...ink.matchAll(/<tspan x="[^"]+" y="([^"]+)">([^<]*)<\/tspan>/g)];
    expect(spans.map(([, , line]) => line)).toEqual(lines);
    expect(spans.map(([, y]) => Number(y))).toEqual(baselines);
    expect(svg).not.toContain("<textPath");

    await tabTo(page, page.getByRole("radio", { name: "SVG", exact: true }), { max: 90 });
    await page.keyboard.press("ArrowLeft");
    await expect(dpiField(page)).toBeVisible();
    const png = await downloadBytes(await saveByKeyboard(page, saveButton(page)));
    expect(await inkBands(page, Buffer.from(png).toString("base64"))).toHaveLength(lines.length);
  });
});
