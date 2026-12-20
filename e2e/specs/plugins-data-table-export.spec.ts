import { readFile } from "node:fs/promises";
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

const exportGrid = (page: Page) => page.getByRole("grid", { name: "Fixture export" });
const exportButton = (page: Page) =>
  exportGrid(page).locator("xpath=..").getByRole("button", { name: "Export CSV", exact: true });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function exportCsv(page: Page, button: Locator, backwards = false): Promise<string> {
  await tabTo(page, button, { max: 200, backwards });
  await expect(button).toBeFocused();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Enter"),
  ]);
  const path = await download.path();
  if (path === null) throw new Error("the browser kept no file for the download");
  return readFile(path, "utf8");
}

test.describe("Fixture Plugin Data Table export @wf:plugins-data-table-export", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("exports CSV with formula-like cells prefixed by an apostrophe", async ({ page }) => {
    await openFixturePanel(page);
    await expect(exportGrid(page)).toBeVisible();

    const csv = await exportCsv(page, exportButton(page));
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Name,Words,Created");
    expect(lines).toContain(`"'=SUM(1,2)",-5,2024-03-15T12:00:00.000Z`);
    expect(csv).toContain("'+cmd");
    expect(csv).toContain("'@user");
    expect(csv).toContain("'-dash");
  });

  test("selecting the Plain row with Space exports only that row", async ({ page }) => {
    await openFixturePanel(page);
    const grid = exportGrid(page);
    const plainRow = grid.getByRole("row").filter({ hasText: "Plain row" });
    const checkboxCell = plainRow.getByRole("gridcell").first();
    await tabTo(page, checkboxCell, { max: 200 });
    await expect(checkboxCell).toBeFocused();
    await page.keyboard.press("Space");
    await expect(plainRow).toHaveAttribute("aria-selected", "true");

    const csv = await exportCsv(page, exportButton(page), true);
    expect(csv.split("\r\n")).toEqual([
      "Name,Words,Created",
      "Plain row,10,2024-03-15T12:00:00.000Z",
    ]);
  });
});
