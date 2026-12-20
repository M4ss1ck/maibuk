import type { Locator, Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { tabTo } from "../support/keyboard";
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

const editingGrid = (page: Page) => page.getByRole("grid", { name: "Fixture editing" });
const cellNamed = (grid: Locator, name: string) =>
  grid.getByRole("gridcell", { name, exact: true });
const nameEditor = (page: Page) => page.getByRole("textbox", { name: "Edit Name" });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

test.describe("Fixture Plugin Data Table editing @wf:plugins-data-table-editing", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("edits a Name cell with Enter and cancels the next edit with Escape", async ({ page }) => {
    await openFixturePanel(page);
    const grid = editingGrid(page);
    await expect(grid).toBeVisible();

    const cell = cellNamed(grid, "Edit one");
    await expect(cell).toBeVisible();
    await tabTo(page, cell, { max: 200 });
    await expect(cell).toBeFocused();

    await page.keyboard.press("Enter");
    const editor = nameEditor(page);
    await expect(editor).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Renamed one");
    await page.keyboard.press("Enter");

    const renamed = cellNamed(grid, "Renamed one");
    await expect(renamed).toBeVisible();
    await expect(renamed).toBeFocused();

    await page.keyboard.press("Enter");
    const secondEditor = nameEditor(page);
    await expect(secondEditor).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Discard me");
    await page.keyboard.press("Escape");
    await expect(nameEditor(page)).toHaveCount(0);

    const unchanged = cellNamed(grid, "Renamed one");
    await expect(unchanged).toBeVisible();
    await expect(unchanged).toBeFocused();
    await expect(cellNamed(grid, "Discard me")).toHaveCount(0);
  });
});
