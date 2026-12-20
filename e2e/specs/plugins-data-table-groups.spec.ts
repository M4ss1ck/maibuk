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

const groupsGrid = (page: Page) => page.getByRole("grid", { name: "Fixture groups" });
const groupRow = (grid: Locator, count: number) =>
  grid.getByRole("row").filter({ hasText: `${count} rows` });
const cellNamed = (grid: Locator, name: string) =>
  grid.getByRole("gridcell", { name, exact: true });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

test.describe("Fixture Plugin Data Table groups @wf:plugins-data-table-groups", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("groups by status with sums, expands and collapses from the keyboard, and ungroups from the header menu", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = groupsGrid(page);
    await expect(grid).toBeVisible();

    const doneGroup = groupRow(grid, 3);
    const draftGroup = groupRow(grid, 2);
    await expect(doneGroup).toBeVisible();
    await expect(draftGroup).toBeVisible();

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 120 });
    const doneLead = doneGroup.getByRole("gridcell").first();
    await pressUntilFocused(page, "ArrowDown", doneLead, { max: 4 });
    await expect(doneLead).toBeFocused();
    await expect(doneGroup).toHaveAttribute("aria-level", "1");
    await expect(doneGroup).toHaveAttribute("aria-expanded", "true");
    await expect(doneGroup.getByRole("gridcell", { name: "60", exact: true })).toBeVisible();
    await expect(draftGroup).toHaveAttribute("aria-level", "1");
    await expect(draftGroup.getByRole("gridcell", { name: "1,500", exact: true })).toBeVisible();

    const doneOne = cellNamed(grid, "Done one");
    await expect(doneOne).toBeVisible();

    await page.keyboard.press("ArrowLeft");
    await expect(doneGroup).toHaveAttribute("aria-expanded", "false");
    await expect(doneGroup.getByRole("gridcell", { name: "60", exact: true })).toBeVisible();
    await expect(cellNamed(grid, "Done one")).toHaveCount(0);
    await expect(cellNamed(grid, "Done two")).toHaveCount(0);
    await expect(cellNamed(grid, "Done three")).toHaveCount(0);

    await page.keyboard.press("ArrowRight");
    await expect(doneGroup).toHaveAttribute("aria-expanded", "true");
    const doneOneAgain = cellNamed(grid, "Done one");
    await expect(doneOneAgain).toBeVisible();

    await page.keyboard.press("ArrowRight");
    await expect(doneOneAgain).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(doneLead).toBeFocused();

    const nameHeader = grid.getByRole("columnheader", { name: "Name" });
    const statusHeader = grid.getByRole("columnheader", { name: "Status" });
    await pressUntilFocused(page, "ArrowUp", nameHeader, { max: 4 });
    await expect(nameHeader).toBeFocused();
    await pressUntilFocused(page, "ArrowRight", statusHeader, { max: 4 });
    await expect(statusHeader).toBeFocused();

    await page.keyboard.press("Alt+ArrowDown");
    const menu = page.getByRole("menu", { name: "Column options for Status" });
    await expect(menu).toBeVisible();
    const ungroup = menu.getByRole("menuitem", { name: "Ungroup" });
    await pressUntilFocused(page, "ArrowDown", ungroup, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();

    await expect(groupRow(grid, 3)).toHaveCount(0);
    await expect(groupRow(grid, 2)).toHaveCount(0);
    await expect(grid.locator('[role="row"][aria-level]')).toHaveCount(0);
    await expect(grid.getByRole("row")).toHaveCount(6);
    for (const name of ["Draft one", "Draft two", "Done one", "Done two", "Done three"]) {
      await expect(cellNamed(grid, name)).toBeVisible();
    }
  });
});
