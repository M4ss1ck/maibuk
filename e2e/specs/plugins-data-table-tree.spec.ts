import type { Locator, Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];

const treeGrid = (page: Page) => page.getByRole("grid", { name: "Fixture tree" });
const cellNamed = (grid: Locator, name: string) =>
  grid.getByRole("gridcell", { name, exact: true });
const rowWithCell = (page: Page, grid: Locator, name: string) =>
  grid.getByRole("row").filter({ has: page.getByRole("gridcell", { name, exact: true }) });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function focusTreeGrid(page: Page): Promise<void> {
  const firstCell = treeGrid(page).getByRole("gridcell").first();
  await tabTo(page, firstCell, { max: 120 });
  await expect(firstCell).toBeFocused();
}

async function expandAlpha(page: Page): Promise<void> {
  await focusTreeGrid(page);
  await page.keyboard.press("ArrowRight");
  await expect(cellNamed(treeGrid(page), "Alpha")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cellNamed(treeGrid(page), "Alpha one")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`Expected a bounding box for ${String(locator)}`);
  return box;
}

function centerX(box: Box): number {
  return box.x + box.width / 2;
}

function centerY(box: Box): number {
  return box.y + box.height / 2;
}

function expectWithinOnePixel(actual: number, expected: number, message: string): void {
  expect(Math.abs(actual - expected), message).toBeLessThanOrEqual(1);
}

test.describe("Fixture Plugin Data Table tree @wf:plugins-data-table-tree", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("ArrowRight expands Alpha into its lazy children, ArrowDown focuses a child, and ArrowLeft returns and collapses", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = treeGrid(page);
    const alpha = cellNamed(grid, "Alpha");
    await expect(alpha).toBeVisible();
    await focusTreeGrid(page);

    await page.keyboard.press("ArrowRight");
    await expect(alpha).toBeFocused();
    await page.keyboard.press("ArrowRight");

    const alphaOne = cellNamed(grid, "Alpha one");
    const alphaTwo = cellNamed(grid, "Alpha two");
    await expect(alphaOne).toBeVisible();
    await expect(alphaTwo).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await expect(alphaOne).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(alpha).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(alphaOne).toHaveCount(0);
    await expect(alphaTwo).toHaveCount(0);
  });

  test("Show 3 more appends Delta, Epsilon, and Zeta and removes itself", async ({ page }) => {
    await openFixturePanel(page);
    const grid = treeGrid(page);
    await expect(cellNamed(grid, "Gamma")).toBeVisible();
    await focusTreeGrid(page);

    const moreCell = grid.getByRole("row").filter({ hasText: "Show 3 more" }).getByRole("gridcell");
    await expect(moreCell).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", moreCell, { max: 6 });
    await expect(moreCell).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(cellNamed(grid, "Delta")).toBeVisible();
    await expect(cellNamed(grid, "Epsilon")).toBeVisible();
    await expect(cellNamed(grid, "Zeta")).toBeVisible();
    await expect(grid.getByRole("row").filter({ hasText: "Show 3 more" })).toHaveCount(0);
    await expect(grid.getByRole("button", { name: "Show 3 more" })).toHaveCount(0);
  });

  test("Shift+F10 opens the root row Item Menu with Stamp entry, and a child row opens no menu", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = treeGrid(page);
    const alpha = cellNamed(grid, "Alpha");
    await expect(alpha).toBeVisible();
    await expandAlpha(page);

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Row actions" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /^Stamp entry/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(alpha).toBeFocused();

    const alphaOne = cellNamed(grid, "Alpha one");
    await page.keyboard.press("ArrowDown");
    await expect(alphaOne).toBeFocused();
    await page.keyboard.press("Shift+F10");
    await expect(alphaOne).toBeFocused();
    await expect(page.getByRole("menu", { name: "Row actions" })).toHaveCount(0);
  });

  test("the header and body cells line up across the selection, Name, Size, and Actions columns", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = treeGrid(page);
    await expect(cellNamed(grid, "Alpha")).toBeVisible();
    await expandAlpha(page);

    const headerRow = grid.getByRole("row").first();
    const headerRowBox = await boxOf(headerRow);
    const selectionHeader = headerRow.getByRole("columnheader").first();
    const headerCheckboxBox = await boxOf(selectionHeader.locator("label"));
    expectWithinOnePixel(
      centerY(headerCheckboxBox),
      centerY(headerRowBox),
      "header: selection checkbox is vertically centred"
    );

    const nameHeaderBox = await boxOf(grid.getByRole("columnheader", { name: "Name" }));
    const sizeHeaderBox = await boxOf(grid.getByRole("columnheader", { name: "Size" }));
    const actionsHeaderBox = await boxOf(grid.getByRole("columnheader", { name: "Actions" }));

    const rows = [
      { name: "Alpha", hasActions: true },
      { name: "Alpha one", hasActions: false },
      { name: "Alpha two", hasActions: false },
      { name: "Beta", hasActions: true },
      { name: "Gamma", hasActions: true },
    ];
    for (const { name, hasActions } of rows) {
      const row = rowWithCell(page, grid, name);
      await expect(row).toBeVisible();
      const rowBox = await boxOf(row);
      const cells = row.getByRole("gridcell");

      const selectionCellBox = await boxOf(cells.first());
      const checkboxBox = await boxOf(cells.first().locator("label"));
      expectWithinOnePixel(
        centerX(checkboxBox),
        centerX(headerCheckboxBox),
        `${name}: checkbox centre x matches the header`
      );
      expectWithinOnePixel(
        centerY(checkboxBox),
        centerY(selectionCellBox),
        `${name}: checkbox is vertically centred`
      );

      const nameCellBox = await boxOf(cells.nth(1));
      expectWithinOnePixel(nameCellBox.x, nameHeaderBox.x, `${name}: Name cell left matches`);
      expectWithinOnePixel(
        nameCellBox.width,
        nameHeaderBox.width,
        `${name}: Name cell width matches`
      );

      const sizeCellBox = await boxOf(cells.nth(2));
      expectWithinOnePixel(sizeCellBox.x, sizeHeaderBox.x, `${name}: Size cell left matches`);
      expectWithinOnePixel(
        sizeCellBox.width,
        sizeHeaderBox.width,
        `${name}: Size cell width matches`
      );

      const actionsCellBox = await boxOf(cells.nth(3));
      if (hasActions) {
        const buttonBox = await boxOf(row.getByRole("button", { name: "Row actions" }));
        expectWithinOnePixel(
          centerX(buttonBox),
          centerX(actionsHeaderBox),
          `${name}: Row actions button centre x matches the Actions header`
        );
        expectWithinOnePixel(
          centerY(buttonBox),
          centerY(actionsCellBox),
          `${name}: Row actions button is vertically centred`
        );
      } else {
        expectWithinOnePixel(
          centerX(actionsCellBox),
          centerX(actionsHeaderBox),
          `${name}: Actions cell centre x matches the Actions header`
        );
        expectWithinOnePixel(
          centerY(actionsCellBox),
          centerY(rowBox),
          `${name}: Actions cell is vertically centred`
        );
      }
    }
  });
});
