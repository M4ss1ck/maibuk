import type { Page } from "@playwright/test";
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

const pinningGrid = (page: Page) => page.getByRole("grid", { name: "Fixture pinning" });

async function openFixturePanel(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

test.describe("Fixture Plugin Data Table pinning @wf:plugins-data-table-pinning", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("moves and pins a column from the header menu, keeps it across a reload, and restores it with Reset view", async ({
    page,
  }) => {
    await openFixturePanel(page);
    const grid = pinningGrid(page);
    await expect(grid).toBeVisible();
    await expect(grid.getByRole("columnheader")).toHaveText(["Name", "Status", "Pages", "Format"]);

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 200 });
    const nameHeader = grid.getByRole("columnheader", { name: "Name" });
    await pressUntilFocused(page, "ArrowUp", nameHeader, { max: 4 });
    await expect(nameHeader).toBeFocused();

    await page.keyboard.press("Alt+ArrowDown");
    const nameMenu = page.getByRole("menu", { name: "Column options for Name" });
    await expect(nameMenu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      nameMenu.getByRole("menuitem", { name: "Move right" }),
      { max: 16 }
    );
    await page.keyboard.press("Enter");
    await expect(nameMenu).toBeHidden();
    await expect(grid.getByRole("columnheader")).toHaveText(["Status", "Name", "Pages", "Format"]);

    const pagesHeader = grid.getByRole("columnheader", { name: "Pages" });
    await expect(nameHeader).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(pagesHeader).toBeFocused();

    await page.keyboard.press("Alt+ArrowDown");
    const pagesMenu = page.getByRole("menu", { name: "Column options for Pages" });
    await expect(pagesMenu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      pagesMenu.getByRole("menuitem", { name: "Pin right" }),
      { max: 16 }
    );
    await page.keyboard.press("Enter");
    await expect(pagesMenu).toBeHidden();
    await expect(grid.getByRole("columnheader")).toHaveText(["Status", "Name", "Format", "Pages"]);
    await expect(grid.getByRole("columnheader").last()).toHaveText("Pages");
    await expect(grid.getByRole("columnheader", { name: "Pages" })).toHaveCSS("position", "sticky");

    await page.reload();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    const reloadedGrid = pinningGrid(page);
    await expect(reloadedGrid).toBeVisible();
    await expect(reloadedGrid.getByRole("columnheader")).toHaveText([
      "Status",
      "Name",
      "Format",
      "Pages",
    ]);
    await expect(reloadedGrid.getByRole("columnheader", { name: "Pages" })).toHaveCSS(
      "position",
      "sticky"
    );

    const resetView = reloadedGrid
      .locator("xpath=..")
      .getByRole("button", { name: "Reset view", exact: true });
    await tabTo(page, resetView, { max: 200 });
    await expect(resetView).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(reloadedGrid.getByRole("columnheader")).toHaveText([
      "Name",
      "Status",
      "Pages",
      "Format",
    ]);
    await expect(reloadedGrid.getByRole("columnheader", { name: "Pages" })).not.toHaveCSS(
      "position",
      "sticky"
    );
  });
});
