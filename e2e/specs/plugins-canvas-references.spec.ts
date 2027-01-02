import type { Locator, Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { capture } from "../support/capture";
import { installFilePicker } from "../support/file-picker";
import { isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { runPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Fixture Everything";
const SOURCE_LABEL = "Fixture items";
const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];

const ALPHA = { title: "Fixture Alpha", subtitle: "Fixture subtitle" };
const GONE = "Fixture Gone";

const OPENED = `Fixture opened ${ALPHA.title}`;

const MISSING_LINE = "This item no longer exists";
const UNAVAILABLE_LINE = "Not available here";

const REFERENCE_IMAGE = "canvas-reference-image";
const REFERENCE_IMAGE_PLACEHOLDER = "canvas-reference-image-placeholder";

async function expectImagePlaceholder(card: Locator): Promise<void> {
  await expect(card.getByTestId(REFERENCE_IMAGE_PLACEHOLDER)).toBeVisible();
  await expect(card.getByTestId(REFERENCE_IMAGE)).toHaveCount(0);
}

const HOST_TABS = ["Notes", "Books", "Chapters", "Canvases", "Presentation"];

const MAPS = "Maps";
const READER = "Reader";
const DOCUMENTS = "Documents";
const PLUGIN_TABS = [MAPS, DOCUMENTS];
const MAP_NAME = "Saltmarsh";
const DOCUMENT_TITLE = "twelve-pages";
const PDF_FIXTURE = {
  name: "twelve-pages.pdf",
  path: "plugins/maibuk-reader/fixtures/twelve-pages.pdf",
  type: "application/pdf",
};

const references = (page: Page) => page.locator(".react-flow__node-reference");

async function expectCanvasReady(page: Page) {
  await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
}

async function openCanvas(page: Page, name: RegExp) {
  await page.goto("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  await expectCanvasReady(page);
}

const openMapCanvas = (page: Page) => openCanvas(page, /Map/);

const pluginRow = (page: Page, pluginName: string) =>
  page.getByRole("button", { name: new RegExp(`^${pluginName}`) });

async function openPluginsSection(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tree = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
  const pluginsEntry = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
  await expect(tree).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if (await isFocusWithin(tree)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function expandPluginRow(page: Page, pluginName: string): Promise<void> {
  await tabTo(page, pluginRow(page, pluginName), { max: 30 });
  await page.keyboard.press("Enter");
}

const enableSwitch = (page: Page, pluginName: string) =>
  page.getByRole("switch", { name: `Enable ${pluginName}`, exact: true });

async function openReferencePicker(page: Page, count: number): Promise<Locator> {
  await expect(references(page)).toHaveCount(count);
  await page.keyboard.press("n");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add reference" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
  return dialog;
}

async function selectItemSourceTab(
  page: Page,
  dialog: Locator,
  label: string,
  expectedTabs: readonly string[],
  captureName: string
): Promise<void> {
  const tabList = dialog.getByRole("tablist", { name: "Add reference" });
  const tabs = tabList.getByRole("tab");
  await expect(tabs).toHaveText([...expectedTabs]);

  const tab = tabList.getByRole("tab", { name: label, exact: true });
  await tabTo(page, tabList.getByRole("tab", { name: "Notes", exact: true }), { max: 5 });
  await pressUntilFocused(page, "ArrowRight", tab, { max: 6 });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await capture(page, captureName, { around: [dialog] });
}

async function chooseItem(page: Page, dialog: Locator, title: string): Promise<void> {
  const option = dialog.getByRole("option", { name: title });
  await expect(option).toHaveCount(1);
  await tabTo(page, dialog.getByRole("option").first(), { max: 5 });
  await pressUntilFocused(page, "ArrowDown", option, { max: 5 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(references(page)).toHaveCount(3);
}

test.describe("Plugin Canvas References @wf:plugins-canvas-references @sc:canvas.addReference @sandbox", () => {
  test.use({
    library: "canvasWithNodes",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("a Plugin tab lists its items and places a Generic card that opens through the Plugin", async ({
    page,
  }) => {
    await openMapCanvas(page);
    const dialog = await openReferencePicker(page, 2);
    await selectItemSourceTab(
      page,
      dialog,
      SOURCE_LABEL,
      [...HOST_TABS, SOURCE_LABEL],
      "canvas-reference-plugin-tab"
    );

    await chooseItem(page, dialog, ALPHA.title);

    const card = references(page).last();
    await expect(card).toContainText(SOURCE_LABEL);
    await expect(card).toContainText(ALPHA.title);
    await expect(card).toContainText(ALPHA.subtitle);
    await capture(page, "canvas-reference-generic-card", { around: [card] });

    await tabTo(page, card, { max: 60 });
    await tabTo(page, card.getByRole("button", { name: `Open ${ALPHA.title}` }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: OPENED })).toBeVisible({
      timeout: 5_000,
    });
  });

  test("a Missing item flips the card and Open is disabled", async ({ page }) => {
    await openMapCanvas(page);
    const dialog = await openReferencePicker(page, 2);
    await selectItemSourceTab(
      page,
      dialog,
      SOURCE_LABEL,
      [...HOST_TABS, SOURCE_LABEL],
      "canvas-reference-plugin-tab"
    );

    await chooseItem(page, dialog, GONE);

    const card = references(page).last();
    await expect(card).toContainText(GONE);
    await expect(card).toContainText(MISSING_LINE);
    await expect(card.getByRole("button", { name: `Open ${GONE}` })).toBeDisabled();
    await capture(page, "canvas-reference-missing-card", { around: [card] });
  });

  test("turning the Plugin off leaves its reference Unavailable and turning it on restores it", async ({
    page,
  }) => {
    await openMapCanvas(page);
    const dialog = await openReferencePicker(page, 2);
    await selectItemSourceTab(
      page,
      dialog,
      SOURCE_LABEL,
      [...HOST_TABS, SOURCE_LABEL],
      "canvas-reference-plugin-tab"
    );
    await chooseItem(page, dialog, ALPHA.title);
    await expect(references(page).last()).toContainText(ALPHA.subtitle);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const mapUrl = page.url();

    await openPluginsSection(page);
    await expandPluginRow(page, PLUGIN_NAME);
    await tabTo(page, enableSwitch(page, PLUGIN_NAME), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, PLUGIN_NAME)).not.toBeChecked();

    await page.goto(mapUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const unavailable = references(page).last();
    await expect(unavailable).toContainText(ALPHA.title);
    await expect(unavailable).toContainText(UNAVAILABLE_LINE);
    await expect(unavailable.getByRole("button", { name: `Open ${ALPHA.title}` })).toBeDisabled();
    await capture(page, "canvas-reference-unavailable-card", { around: [unavailable] });

    await openPluginsSection(page);
    await expandPluginRow(page, PLUGIN_NAME);
    await tabTo(page, enableSwitch(page, PLUGIN_NAME), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, PLUGIN_NAME)).toBeChecked();

    await page.goto(mapUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const restored = references(page).last();
    await expect(restored).toContainText(ALPHA.subtitle);
    await expect(restored.getByRole("button", { name: `Open ${ALPHA.title}` })).toBeEnabled();
  });
});

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });

const mapNames = (page: Page) => page.getByRole("list").getByRole("img");

async function openMaps(page: Page): Promise<void> {
  await expect(navOption(page, MAPS)).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, MAPS), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/maps$/);
  await expect(page.getByRole("heading", { name: MAPS, level: 1 })).toBeVisible();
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

async function openReader(page: Page): Promise<void> {
  await expect(navOption(page, READER)).toBeVisible({ timeout: 60_000 });
  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, READER), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
  await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
}

const documentFrame = (page: Page) => page.frameLocator('[data-plugin-frame="page"] iframe');
const pageIndicator = (page: Page) => documentFrame(page).locator("#page-indicator");
const shelfHeading = (page: Page) =>
  documentFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 });
const shelfRow = (page: Page, title: string) =>
  documentFrame(page).getByRole("gridcell", { name: new RegExp(title) });

test.describe("Maps and Documents Canvas References @wf:plugins-canvas-references @sc:canvas.addReference @sandbox", () => {
  test.use({
    library: "canvasWithNodes",
    plugins: [["maibuk-maps", "maibuk-reader"], { scope: "test" }],
    pluginApprovals: [
      [
        {
          pluginId: "maibuk-maps",
          granted: ["library:read", "editor:write", "files:pick", "files:save"],
        },
        { pluginId: "maibuk-reader", granted: ["files:pick", "clipboard"] },
      ],
      { scope: "test" },
    ],
    builtInPlugins: [[{ id: "maibuk-maps" }, { id: "maibuk-reader" }], { scope: "test" }],
  });

  test.beforeEach(async ({ page }) => {
    await installFilePicker(page, [PDF_FIXTURE]);
  });

  test("a Map reference places, opens, turns Unavailable with Maps off, comes back, and goes Missing when the Map is deleted", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await openMaps(page);
    await createMap(page, MAP_NAME);

    await openMapCanvas(page);
    const dialog = await openReferencePicker(page, 2);
    await selectItemSourceTab(
      page,
      dialog,
      MAPS,
      [...HOST_TABS, ...PLUGIN_TABS],
      "canvas-reference-maps-tab"
    );

    await chooseItem(page, dialog, MAP_NAME);

    const card = references(page).last();
    await expect(card).toContainText(MAPS);
    await expect(card).toContainText(MAP_NAME);
    await expect(card.getByTestId(REFERENCE_IMAGE)).toHaveAttribute(
      "src",
      /^data:image\/svg\+xml,/
    );
    await capture(page, "canvas-reference-map-card", { around: [card] });
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const canvasUrl = page.url();

    await tabTo(page, card, { max: 60 });
    await tabTo(page, card.getByRole("button", { name: `Open ${MAP_NAME}` }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-maps\/map$/);

    await expect(page.getByRole("button", { name: MAP_NAME, exact: true })).toBeVisible();
    await capture(page, "plugin-page-back-to-canvas");
    const back = page.getByRole("button", { name: "Back to Map", exact: true });
    await expect(back).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Back to Maps" })).toHaveCount(0);
    await tabTo(page, back, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(canvasUrl);
    await expectCanvasReady(page);

    await openPluginsSection(page);
    await expandPluginRow(page, MAPS);
    await tabTo(page, enableSwitch(page, MAPS), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, MAPS)).not.toBeChecked();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const unavailable = references(page).last();
    await expect(unavailable).toContainText(MAP_NAME);
    await expect(unavailable).toContainText(UNAVAILABLE_LINE);
    await expect(unavailable.getByRole("button", { name: `Open ${MAP_NAME}` })).toBeDisabled();
    await expect(unavailable.getByTestId(REFERENCE_IMAGE)).toHaveCount(0);
    await capture(page, "canvas-reference-map-unavailable", { around: [unavailable] });

    await openPluginsSection(page);
    await expandPluginRow(page, MAPS);
    await tabTo(page, enableSwitch(page, MAPS), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, MAPS)).toBeChecked();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    await expect(
      references(page)
        .last()
        .getByRole("button", { name: `Open ${MAP_NAME}` })
    ).toBeEnabled();

    await page.goto("/plugin/maibuk-maps/maps");
    await expect(page.getByRole("heading", { name: MAPS, level: 1 })).toBeVisible();
    await tabTo(page, page.getByRole("button", { name: `Delete ${MAP_NAME}` }), {
      max: 60,
    });
    await page.keyboard.press("Enter");
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText(`Delete ${MAP_NAME}?`);
    await tabTo(page, confirm.getByRole("button", { name: "Delete" }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("No Maps yet")).toBeVisible();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const missing = references(page).last();
    await expect(missing).toContainText(MAP_NAME);
    await expect(missing).toContainText(MISSING_LINE);
    await expectImagePlaceholder(missing);
    await capture(page, "canvas-reference-map-missing", { around: [missing] });
  });

  test("a Document reference places, opens, turns Unavailable with the Reader off, and goes Missing when removed from the Shelf", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await openReader(page);
    await tabTo(
      page,
      documentFrame(page).getByRole("button", { name: "Import files", exact: true }),
      { max: 60 }
    );
    await page.keyboard.press("Enter");
    const row = documentFrame(page).getByRole("gridcell", { name: /twelve-pages/ });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await tabTo(page, row, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await expect(pageIndicator(page)).toContainText("of 12", { timeout: 30_000 });

    await openMapCanvas(page);
    const dialog = await openReferencePicker(page, 2);
    await selectItemSourceTab(
      page,
      dialog,
      DOCUMENTS,
      [...HOST_TABS, ...PLUGIN_TABS],
      "canvas-reference-documents-tab"
    );

    await chooseItem(page, dialog, DOCUMENT_TITLE);

    const card = references(page).last();
    await expect(card).toContainText(DOCUMENTS);
    await expect(card).toContainText("PDF");
    await capture(page, "canvas-reference-document-card", { around: [card] });
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const canvasUrl = page.url();

    await tabTo(page, card, { max: 60 });
    await tabTo(page, card.getByRole("button", { name: `Open ${DOCUMENT_TITLE}` }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/document$/);
    await expect(pageIndicator(page)).toContainText("of 12", { timeout: 30_000 });
    await capture(page, "reader-back-to-canvas");

    await expect(page.getByRole("button", { name: /^Back to / })).toHaveCount(0);
    await tabTo(page, page.locator('[data-plugin-frame="page"] iframe'), { max: 60 });
    await page.keyboard.press("m");
    await expect(
      documentFrame(page).getByRole("button", { name: "Back to Map", exact: true })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await runPaletteCommand(page, "Back to Shelf");
    await expect(page).toHaveURL(canvasUrl);
    await expectCanvasReady(page);

    await openPluginsSection(page);
    await expandPluginRow(page, READER);
    await tabTo(page, enableSwitch(page, READER), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, READER)).not.toBeChecked();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const unavailable = references(page).last();
    await expect(unavailable).toContainText(DOCUMENT_TITLE);
    await expect(unavailable).toContainText(UNAVAILABLE_LINE);
    await expect(
      unavailable.getByRole("button", { name: `Open ${DOCUMENT_TITLE}` })
    ).toBeDisabled();
    await capture(page, "canvas-reference-document-unavailable", { around: [unavailable] });

    await openPluginsSection(page);
    await expandPluginRow(page, READER);
    await tabTo(page, enableSwitch(page, READER), { max: 20 });
    await page.keyboard.press("Space");
    await expect(enableSwitch(page, READER)).toBeChecked();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    await expect(
      references(page)
        .last()
        .getByRole("button", { name: `Open ${DOCUMENT_TITLE}` })
    ).toBeEnabled();
    const covered = references(page).last();
    await expect(covered.getByTestId(REFERENCE_IMAGE)).toHaveAttribute("src", /^data:image\/jpeg/);
    await capture(page, "canvas-reference-document-cover", { around: [covered] });

    await page.goto("/plugin/maibuk-reader/reader");
    await expect(shelfHeading(page)).toBeVisible({ timeout: 30_000 });
    await tabTo(page, shelfRow(page, DOCUMENT_TITLE), { max: 60 });
    await page.keyboard.press("Shift+F10");
    const menu = documentFrame(page).getByRole("menu", { name: "Document actions" });
    await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeFocused();
    await page.keyboard.press("End");
    await expect(
      menu.getByRole("menuitem", { name: "Remove from Shelf…", exact: true })
    ).toBeFocused();
    await page.keyboard.press("Enter");
    const confirm = documentFrame(page).getByRole("alertdialog", {
      name: `Remove "${DOCUMENT_TITLE}" from the Shelf?`,
    });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(confirm.getByRole("button", { name: "Remove", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      documentFrame(page).getByText("Your Shelf is empty", { exact: true })
    ).toBeVisible();

    await page.goto(canvasUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const missing = references(page).last();
    await expect(missing).toContainText(DOCUMENT_TITLE);
    await expect(missing).toContainText(MISSING_LINE);
    await expectImagePlaceholder(missing);
    await capture(page, "canvas-reference-document-missing", { around: [missing] });
  });
});
