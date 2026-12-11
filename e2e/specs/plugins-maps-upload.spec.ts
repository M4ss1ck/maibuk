import { readFile } from "node:fs/promises";
import type { Download, FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { installFilePicker } from "../support/file-picker";
import { leaveFrame, pressUntilFocused, tabTo } from "../support/keyboard";
import { countInkPixels } from "../support/png-ink";
import { forceDownloadSaves } from "../support/save-picker";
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
const drawnPictures = (page: Page) => mapFrame(page).locator("g[data-element-id] image.map-image");

const uploadButton = (page: Page) => page.getByRole("button", { name: "Upload…", exact: true });

const exportTrigger = (page: Page) => page.getByRole("button", { name: "Export", exact: true });

const dpiField = (page: Page) => page.getByRole("textbox", { name: "DPI", exact: true });
const saveButton = (page: Page) => page.getByRole("button", { name: /^Save/ });

const stampTile = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).filter({ has: page.locator("img") });

const UPLOADED_STAMP = "Beacon";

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
  await expect(surface(page)).toBeVisible();
  await openLayers(page);
}

async function backToMaps(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 80,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

async function pickInsert(page: Page): Promise<void> {
  await page.keyboard.press("i");
  await expect(
    page.getByRole("button", { name: "Insert", exact: true, pressed: true })
  ).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="insert"]')).toBeVisible();
}

async function openExportPanel(page: Page): Promise<void> {
  await tabTo(page, exportTrigger(page), { max: 90 });
  await page.keyboard.press("Enter");
  await expect(saveButton(page)).toBeVisible();
  await page.keyboard.press("Tab");
}

async function writeField(page: Page, field: Locator, value: string): Promise<void> {
  await tabTo(page, field, { max: 120 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(value);
}

async function saveByKeyboard(page: Page, button: Locator): Promise<Download> {
  await tabTo(page, button, { max: 90 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Enter"),
  ]);
  return download;
}

async function downloadBytes(download: Download): Promise<Buffer> {
  const path = await download.path();
  if (path === null) throw new Error("the browser kept no file for the download");
  return readFile(path);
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

test.beforeEach(async ({ page }) => {
  await installFilePicker(page, [
    { name: `${UPLOADED_STAMP}.svg`, path: "e2e/fixtures/Beacon.svg", type: "image/svg+xml" },
  ]);
});

test.describe("Maps Insert upload @wf:plugins-maps-upload @sc:plugin.maibuk-maps.insertTool @sandbox", () => {
  test("an SVG uploaded through Insert lands as a Custom Stamp the Frame draws, and a second Map's Stamp grid lists it", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline");
    await openMap(page, "Coastline");
    await pickInsert(page);

    await tabTo(page, uploadButton(page), { max: 80 });
    await page.keyboard.press("Enter");

    const row = elementRow(page, UPLOADED_STAMP);
    await expect(row).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(
      new RegExp(`^${UPLOADED_STAMP}`)
    );
    await expect(drawnElements(page)).toHaveCount(1);
    await expect(drawnPictures(page)).toHaveCount(1);

    await expect(page.getByRole("button", { name: "Stamp color" })).toBeVisible();
    await capture(page, "maps-upload-custom-stamp");

    await backToMaps(page);
    await createMap(page, "Second Coastline");
    await openMap(page, "Second Coastline");
    await pickInsert(page);
    const tile = stampTile(page, UPLOADED_STAMP);
    await expect(tile).toBeVisible();
    await expect(elementRow(page, UPLOADED_STAMP)).toHaveCount(0);
    await expect
      .poll(async () => decodeURIComponent((await tile.locator("img").getAttribute("src")) ?? ""))
      .toContain("<image");

    await tabTo(page, tile, { max: 120 });
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: `Place ${UPLOADED_STAMP}`, exact: true })
    ).toBeVisible();
  });

  test("the PNG the Map exports draws the uploaded picture instead of bare paper", async ({
    page,
  }) => {
    await forceDownloadSaves(page);
    await page.goto("/");
    await openMaps(page);
    await createMap(page, "Coastline");
    await openMap(page, "Coastline");
    await pickInsert(page);

    await tabTo(page, uploadButton(page), { max: 80 });
    await page.keyboard.press("Enter");
    await expect(drawnPictures(page)).toHaveCount(1);

    await openExportPanel(page);
    await writeField(page, dpiField(page), "150");
    await expect(page.getByText(/1350 × 900 px/)).toBeVisible();

    const download = await saveByKeyboard(page, saveButton(page));
    expect(download.suggestedFilename()).toBe("Coastline.png");
    const png = await downloadBytes(download);

    const [centre, corner] = await countInkPixels(page, png.toString("base64"), [
      { x: 0.5, y: 0.5, width: 0.05 },
      { x: 0.05, y: 0.05, width: 0.05 },
    ]);
    expect(centre).toBeGreaterThan(100);
    expect(corner).toBe(0);
  });
});
