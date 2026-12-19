import type { Page } from "@playwright/test";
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

const libraryGrid = (page: Page) => page.getByRole("grid", { name: "Fixture library" });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

test.describe("Fixture Plugin Data Table custom cells @wf:plugins-data-table-custom-cells @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("fills Reader-like custom cells for the drawn window, sorts only the custom column with a value, and refills the window when the order changes @sandbox", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = libraryGrid(page);
    await expect(grid).toBeVisible();
    await expect(grid.getByText("Fixture document 1", { exact: true })).toBeVisible();
    await expect(grid.getByRole("progressbar").first()).toBeVisible();
    await expect(grid.locator("img").first()).toBeVisible();

    const cover = grid.getByRole("columnheader", { name: /Cover/ });
    const title = grid.getByRole("columnheader", { name: /Title/ });

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 120 });
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(cover).not.toHaveAttribute("aria-sort");

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(title).toHaveAttribute("aria-sort", "ascending");
    await page.keyboard.press("Enter");
    await expect(title).toHaveAttribute("aria-sort", "descending");

    await page.keyboard.press("ArrowDown");
    await expect(grid.getByText("Fixture document 120", { exact: true })).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(page.getByText("Opened: Fixture document 120")).toBeVisible();
  });
});
