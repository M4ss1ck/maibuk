import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { tabTo, tabToEither } from "../support/keyboard";
import { pageScrollWidths, queryContainerAround } from "../support/layout";
import { createMap, openLayers, openMap, openMaps } from "../support/maps-layers";
import { expect, test } from "../support/test";

const pageBody = (page: Page) => page.locator("[data-plugin-page-body]");
const frameWrapper = (page: Page) => page.locator('[data-plugin-frame="embedded"]');

const toolButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const backToMaps = (page: Page) => page.getByRole("button", { name: "Back to Maps" });
const mapName = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const zoomReadout = (page: Page) => page.getByRole("button", { name: /^\d+\s?%$/ });

const cardHolding = (control: Locator) =>
  control.locator("xpath=ancestor::*[parent::*[@data-plugin-ui]][1]");

type Box = { x: number; y: number; width: number; height: number };

async function boxes(page: Page): Promise<{ body: Box; frame: Box }> {
  const body = await pageBody(page).boundingBox();
  const frame = await frameWrapper(page).boundingBox();
  if (body === null || frame === null) throw new Error("the page body or the Frame is not drawn");
  return { body, frame };
}

async function boxOf(target: Locator, what: string): Promise<Box> {
  const box = await target.boundingBox();
  if (box === null) throw new Error(`${what} is not drawn`);
  return box;
}

function expectSameBox(one: Box, two: Box, what: string): void {
  for (const edge of ["x", "y", "width", "height"] as const) {
    expect(one[edge], `${what}: ${edge}`).toBeCloseTo(two[edge], 0);
  }
}

function expectNoOverlap(one: Box, two: Box, what: string): void {
  const across = Math.min(one.x + one.width, two.x + two.width) - Math.max(one.x, two.x);
  const down = Math.min(one.y + one.height, two.y + two.height) - Math.max(one.y, two.y);
  expect(across > 1 && down > 1, `${what} overlap`).toBe(false);
}

function expectHalfPageRegion(region: Box, body: Box, what: string): void {
  expect(region.height, `${what} starts at most half the page`).toBeLessThanOrEqual(
    body.height * 0.6
  );
}

function expectTakesPage(region: Box, body: Box, what: string): void {
  expect(region.height, `${what} takes the page body`).toBeGreaterThan(body.height * 0.65);
}

async function openEditor(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await openMap(page, "Coastline");
}

async function pressControl(page: Page, control: Locator): Promise<void> {
  await tabToEither(page, control);
  await page.keyboard.press("Enter");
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

test.describe("Maps floating layout @wf:plugins-maps-layout @sandbox", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the Frame fills the page body and the cards float over it at 1440x900", async ({
    page,
  }) => {
    await openEditor(page);

    const { body, frame } = await boxes(page);
    expectSameBox(frame, body, "the Frame and the page body");

    for (const card of [backToMaps(page), toolButton(page, "Pencil")]) {
      const cardBox = await card.boundingBox();
      if (cardBox === null) throw new Error("the card is not drawn");
      expect(cardBox.x).toBeGreaterThanOrEqual(body.x);
      expect(cardBox.y).toBeGreaterThanOrEqual(body.y);
      expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(body.x + body.width);
      expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(body.y + body.height);
    }

    await capture(page, "maps-layout");
  });

  test("no card or popover changes the Frame's size", async ({ page }) => {
    await openEditor(page);
    const before = await boxes(page);
    expectSameBox(before.frame, before.body, "the Frame and the page body");

    const steps: Array<{ name: string; run(): Promise<void> }> = [
      {
        name: "Layers opens",
        run: async () => {
          await pressControl(page, toolButton(page, "Layers"));
          await expect(page.getByRole("button", { name: "Close Layers" })).toBeVisible();
        },
      },
      {
        name: "Layers shuts",
        run: async () => {
          await pressControl(page, toolButton(page, "Layers"));
          await expect(page.getByRole("button", { name: "Close Layers" })).toBeHidden();
        },
      },
      {
        name: "Insert opens its card",
        run: async () => {
          await pressControl(page, toolButton(page, "Insert"));
          await expect(page.getByRole("button", { name: "Place Capital" })).toBeVisible();
        },
      },
      {
        name: "the Pen opens Properties",
        run: async () => {
          await pressControl(page, toolButton(page, "Pen"));
          await expect(page.getByRole("button", { name: "Minimise Properties" })).toBeVisible();
        },
      },
      {
        name: "Properties minimises",
        run: async () => {
          await pressControl(page, page.getByRole("button", { name: "Minimise Properties" }));
          await expect(page.getByRole("button", { name: "Restore Properties" })).toBeVisible();
        },
      },
      {
        name: "Properties restores",
        run: async () => {
          await pressControl(page, page.getByRole("button", { name: "Restore Properties" }));
          await expect(page.getByRole("button", { name: "Minimise Properties" })).toBeVisible();
        },
      },
      {
        name: "the Export popover opens",
        run: async () => {
          await pressControl(page, toolButton(page, "Export"));
          await expect(page.getByRole("dialog")).toBeVisible();
        },
      },
      {
        name: "the Export popover shuts",
        run: async () => {
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toBeHidden();
        },
      },
    ];

    for (const step of steps) {
      await step.run();
      const now = await boxes(page);
      expectSameBox(now.frame, before.frame, `the Frame after ${step.name}`);
      expectSameBox(now.body, before.body, `the page body after ${step.name}`);
    }
  });

  test("the Map name in the top-left pill is the Map's own, and renames it", async ({ page }) => {
    await openEditor(page);
    await pressControl(page, mapName(page, "Coastline"));
    const dialog = page.getByRole("dialog", { name: "Rename Map" });
    await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Seaboard");
    await tabTo(page, dialog.getByRole("button", { name: "Save" }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(mapName(page, "Seaboard")).toBeVisible();
  });

  test("Insert and Layers share a column without covering each other", async ({ page }) => {
    await openEditor(page);

    await pressControl(page, toolButton(page, "Insert"));
    const placeStamp = page.getByRole("button", { name: "Place Capital" });
    await expect(placeStamp).toBeVisible();
    await capture(page, "maps-layout-insert");
    await openLayers(page);

    const insert = await boxOf(cardHolding(placeStamp), "the Insert card");
    const layers = await boxOf(
      cardHolding(page.getByRole("button", { name: "Close Layers" })),
      "the Layers card"
    );
    expectNoOverlap(insert, layers, "the Insert and Layers cards");
    expect(insert.y + insert.height, "Insert sits above Layers").toBeLessThanOrEqual(layers.y + 1);
    const bar = await boxOf(
      cardHolding(page.getByRole("button", { name: "Back to Maps" })),
      "the top bar"
    );
    expectNoOverlap(insert, bar, "the Insert card and the top bar");

    await capture(page, "maps-layout-insert-layers");
  });

  test("the desktop header draws no full-height toggle", async ({ page }) => {
    await openEditor(page);

    await pressControl(page, toolButton(page, "Pen"));
    await expect(page.getByRole("button", { name: "Minimise Properties" })).toBeVisible();
    const propertiesToggle = toolButton(page, "Full-height Properties");
    await expect(propertiesToggle).toHaveCount(0);

    await openLayers(page);
    const layersToggle = toolButton(page, "Full-height Layers");
    await expect(layersToggle).toHaveCount(0);
  });
});

test.describe("Maps floating layout at 1024x768 @wf:plugins-maps-layout @sandbox", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("the Frame still fills the page body at 1024x768", async ({ page }) => {
    await openEditor(page);
    const { body, frame } = await boxes(page);
    expectSameBox(frame, body, "the Frame and the page body");
    await capture(page, "maps-layout-1024");
  });
});

test.describe("Maps layout follows the editor's container: an 800px window keeps the app sidebar and hands the editor the narrow chrome (#779, #775 review R2) @wf:plugins-maps-layout @sandbox", () => {
  test.use({ viewport: { width: 800, height: 900 } });

  test("a narrow editor in a wide window gets the narrow chrome", async ({ page }) => {
    await openEditor(page);

    const container = await queryContainerAround(toolButton(page, "Pencil"));
    expect(container, "the page draws no query container above the belt").not.toBeNull();
    expect(container?.isRoot, "the editor root is the query container").toBe(true);
    expect(page.viewportSize()?.width ?? 0).toBeGreaterThanOrEqual(640);
    expect(container?.width, "the editor's own width").toBeLessThan(640);

    await expect(toolButton(page, "More actions")).toBeVisible();
    await expect(toolButton(page, "Export")).toBeHidden();

    const pencil = await boxOf(toolButton(page, "Pencil"), "the Pencil control");
    expect(pencil.width).toBeLessThan(44);

    await capture(page, "maps-layout-800");
  });
});

test.describe("Maps layout opened at 1440x900 then narrowed to 390x844 @wf:plugins-maps-layout @sandbox", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

  test("the narrowed page never scrolls sideways and every control is a 44px target", async ({
    page,
  }) => {
    await openEditor(page);
    await page.setViewportSize({ width: 390, height: 844 });

    const scroll = await pageScrollWidths(page);
    expect(scroll.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(scroll.clientWidth);

    await capture(page, "maps-layout-390");

    await pressControl(page, toolButton(page, "Pen"));
    await expect(page.getByRole("button", { name: "Minimise Properties" })).toBeVisible();

    await capture(page, "maps-layout-390-properties");

    const buttons = pageBody(page).getByRole("button");
    const count = await buttons.count();
    expect(count, "the editor draws controls").toBeGreaterThan(0);
    let measured = 0;
    for (let index = 0; index < count; index++) {
      const button = buttons.nth(index);
      if (!(await button.isVisible())) continue;
      const box = await button.boundingBox();
      if (box === null) continue;
      measured += 1;
      const name = (await button.getAttribute("aria-label")) ?? (await button.innerText());
      expect(box.width, `${name}: width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${name}: height`).toBeGreaterThanOrEqual(44);
    }
    expect(measured, "controls measured").toBeGreaterThan(0);
  });

  test("the overflow popover and the full-height Properties toggle leave the Frame alone, and Properties takes the page", async ({
    page,
  }) => {
    await openEditor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const before = await boxes(page);

    await pressControl(page, toolButton(page, "More actions"));
    await expect(page.getByRole("dialog")).toBeVisible();
    const withOverflow = await boxes(page);
    expectSameBox(withOverflow.frame, before.frame, "the Frame with the overflow popover open");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    await pressControl(page, toolButton(page, "Pen"));
    const properties = () =>
      boxOf(
        cardHolding(page.getByRole("button", { name: "Minimise Properties" })),
        "the Properties region"
      );
    const halfPage = await properties();
    expectHalfPageRegion(halfPage, before.body, "Properties");

    await pressControl(page, toolButton(page, "Full-height Properties"));
    await expect(toolButton(page, "Full-height Properties")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const fullPage = await properties();
    expectTakesPage(fullPage, before.body, "Properties at full height");
    expect(fullPage.height, "Properties grew").toBeGreaterThan(halfPage.height + 100);
    const fullHeight = await boxes(page);
    expectSameBox(fullHeight.frame, before.frame, "the Frame with Properties at full height");
    await capture(page, "maps-layout-390-properties-full");

    await pressControl(page, toolButton(page, "Full-height Properties"));
    await expect(toolButton(page, "Full-height Properties")).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    const restored = await properties();
    expect(restored.height, "Properties back to its region height").toBeCloseTo(halfPage.height, 0);
  });

  test("the full-height Layers toggle gives Layers the page and gives it back", async ({
    page,
  }) => {
    await openEditor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const { body } = await boxes(page);

    await openLayers(page);
    const layers = () =>
      boxOf(cardHolding(page.getByRole("button", { name: "Close Layers" })), "the Layers region");
    const halfPage = await layers();
    expectHalfPageRegion(halfPage, body, "Layers");

    await pressControl(page, toolButton(page, "Full-height Layers"));
    await expect(toolButton(page, "Full-height Layers")).toHaveAttribute("aria-pressed", "true");
    const fullPage = await layers();
    expectTakesPage(fullPage, body, "Layers at full height");
    expect(fullPage.height, "Layers grew").toBeGreaterThan(halfPage.height + 100);
    await capture(page, "maps-layout-390-layers-full");

    await pressControl(page, toolButton(page, "Full-height Layers"));
    await expect(toolButton(page, "Full-height Layers")).toHaveAttribute("aria-pressed", "false");
    const restored = await layers();
    expect(restored.height, "Layers back to its region height").toBeCloseTo(halfPage.height, 0);
  });

  test("with a region open the zoom cluster stays visible above it", async ({ page }) => {
    await openEditor(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await pressControl(page, toolButton(page, "Pen"));
    const properties = await boxOf(
      cardHolding(page.getByRole("button", { name: "Minimise Properties" })),
      "the Properties region"
    );

    await expect(zoomReadout(page)).toBeVisible();
    const cluster = await boxOf(zoomReadout(page), "the zoom cluster's readout");
    expectNoOverlap(cluster, properties, "the zoom cluster and the Properties region");
    expect(cluster.y + cluster.height, "the cluster sits above the region").toBeLessThanOrEqual(
      properties.y + 1
    );

    await openLayers(page);
    const layers = await boxOf(
      cardHolding(page.getByRole("button", { name: "Close Layers" })),
      "the Layers region"
    );
    const clusterWithLayers = await boxOf(zoomReadout(page), "the zoom cluster's readout");
    expectNoOverlap(clusterWithLayers, layers, "the zoom cluster and the Layers region");
  });
});
