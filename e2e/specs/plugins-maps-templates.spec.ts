import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { leaveFrame, pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";
import { openLayers } from "../support/maps-layers";

const ARCHIPELAGO_FILLS = 7;
const ARCHIPELAGO_LINES = 7;

const CUBA_FILLS = 17;

const CUBA_PROVINCES = [
  "Pinar del Río",
  "La Habana",
  "Matanzas",
  "Villa Clara",
  "Cienfuegos",
  "Sancti Spíritus",
  "Ciego de Ávila",
  "Camagüey",
  "Las Tunas",
  "Holguín",
  "Granma",
  "Santiago de Cuba",
  "Guantánamo",
  "Artemisa",
  "Mayabeque",
  "Isla de la Juventud",
];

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
const fillRows = (page: Page) => elementsList(page).getByRole("button", { name: /^Fill \d/ });
const lineRows = (page: Page) => elementsList(page).getByRole("button", { name: /^Map Line \d/ });
const rowMenuTrigger = (page: Page, name: string) =>
  page.getByRole("button", { name: `More actions for ${name}`, exact: true });

const drawnLabelPaths = (page: Page) =>
  mapFrame(page).locator("g[data-element-id] text.map-line textPath");

async function openMaps(page: Page): Promise<void> {
  await expect(navOption(page, "Maps")).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Maps"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

async function createMapFromTemplate(
  page: Page,
  name: string,
  template: string,
  shot: string | null = null
): Promise<void> {
  const trigger = page.getByRole("button", { name: "New Map" });
  await tabTo(page, trigger, { max: 60 });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New Map" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(name);
  if (shot !== null) await capture(page, shot);

  await expect(dialog.getByRole("radiogroup", { name: "Start from" })).toBeVisible();
  const blank = dialog.getByRole("radio", { name: "Blank", exact: true });
  await expect(blank).toBeChecked();
  await tabTo(page, blank, { max: 30 });
  const picked = dialog.getByRole("radio", { name: template, exact: true });
  await pressUntilFocused(page, "ArrowDown", picked, { max: 10 });
  await expect(picked).toBeChecked();

  await tabTo(page, dialog.getByRole("button", { name: "Create" }), { max: 10 });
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
    max: 400,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
}

async function focusBack(page: Page): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await tabTo(page, page.getByRole("button", { name: "Back to Maps" }), {
    max: 60,
    backwards: true,
  });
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

async function renameElement(page: Page, name: string, rename: string): Promise<void> {
  await runRowMenu(page, name, "Rename");
  const dialog = page.getByRole("dialog", { name: "Rename Element" });
  const field = dialog.getByRole("textbox", { name: "Name" });
  await expect(field).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(rename);
  await tabTo(page, dialog.getByRole("button", { name: "Save" }), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(elementRow(page, rename)).toBeVisible();
  await expect(elementRow(page, name)).toHaveCount(0);
}

async function expectArchipelagoTemplate(page: Page, title: string): Promise<void> {
  await expect(elementsList(page)).toBeVisible();
  await expect(fillRows(page)).toHaveCount(ARCHIPELAGO_FILLS);
  await expect(lineRows(page)).toHaveCount(ARCHIPELAGO_LINES);
  await expect(elementRow(page, "Compass rose")).toBeVisible();
  await expect(elementRow(page, "Title cartouche")).toBeVisible();
  await expect(elementRow(page, "Map Label 1")).toBeVisible();
  await expect(drawnLabelPaths(page).first()).toHaveText(title);
}

async function expectCubaTemplate(page: Page, title: string): Promise<void> {
  await expect(elementsList(page)).toBeVisible();
  await expect(fillRows(page)).toHaveCount(CUBA_FILLS);
  await expect(elementRow(page, "Compass rose")).toBeVisible();
  await expect(elementRow(page, "Title cartouche")).toBeVisible();
  await expect(drawnLabelPaths(page).first()).toHaveText(title);
  await expect(elementRow(page, `Map Label ${CUBA_PROVINCES.length + 1}`)).toBeVisible();
  for (const province of CUBA_PROVINCES) {
    await expect(drawnLabelPaths(page).filter({ hasText: province })).toHaveCount(2);
  }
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

test.describe("Maps Map Templates @wf:plugins-maps-templates @sandbox", () => {
  test("Start from Archipelago creates a Map whose Elements are the Template, and a reload keeps them", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMapFromTemplate(page, "Coastline", "Archipelago", "templates-new-map");
    await openMap(page, "Coastline");

    await expectArchipelagoTemplate(page, "Coastline");
    await capture(page, "templates-map");

    await backToMaps(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Maps", level: 1 })).toBeVisible();
    await openMap(page, "Coastline");
    await expectArchipelagoTemplate(page, "Coastline");
  });

  test("Start from Cuba creates a Map whose Elements are the island's provinces", async ({
    page,
  }) => {
    await page.goto("/");
    await openMaps(page);
    await createMapFromTemplate(page, "Cuba", "Cuba");
    await openMap(page, "Cuba");

    await expectCubaTemplate(page, "Cuba");
    await capture(page, "templates-cuba");
  });

  test("a second Map from the same Template is an unchanged copy after the first Map's Element is renamed", async ({
    page,
  }) => {
    test.slow();
    await page.goto("/");
    await openMaps(page);
    await createMapFromTemplate(page, "First Coast", "Archipelago");
    await openMap(page, "First Coast");
    await expectArchipelagoTemplate(page, "First Coast");

    await renameElement(page, "Map Line 1", "Northern Border");

    await backToMaps(page);
    await openMap(page, "First Coast");
    await expect(elementRow(page, "Northern Border")).toBeVisible();
    await expect(elementRow(page, "Map Line 1")).toHaveCount(0);

    await backToMaps(page);
    await createMapFromTemplate(page, "Second Coast", "Archipelago");
    await openMap(page, "Second Coast");

    await expectArchipelagoTemplate(page, "Second Coast");
    await expect(elementRow(page, "Map Line 1")).toBeVisible();
    await expect(elementRow(page, "Northern Border")).toHaveCount(0);
  });
});
