import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";
import { longPress } from "../support/touch";

const nearbyGrid = (page: Page) => page.getByRole("grid", { name: "Nearby echo" });

test.use({
  library: "echoesBook",
  plugins: ["maibuk-echoes"],
  pluginApprovals: [
    {
      pluginId: "maibuk-echoes",
      granted: ["library:read", "editor:read", "editor:decorate"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-echoes" }],
});

test.describe("phone Echoes row Item Menu @touch @wf:plugins-echoes @sc:plugin.maibuk-echoes.ignoreEcho", () => {
  test("a long-press on an echo row opens its Item Menu and Ignore removes the row", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Open navigation menu" }).tap();
    const dialog = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(dialog).toBeVisible();
    const entry = dialog.getByRole("option", { name: "Echoes" });
    await expect(entry).toBeVisible({ timeout: 20_000 });
    await entry.tap();

    await expect(page).toHaveURL(/\/plugin\/maibuk-echoes\/report$/);
    await expect(page.getByRole("heading", { name: "Echoes", level: 1 })).toBeVisible();

    const grid = nearbyGrid(page);
    const harbor = grid.getByRole("row", { name: /^harbor / });
    await expect(harbor).toBeVisible({ timeout: 20_000 });

    await longPress(page, harbor.getByRole("gridcell").first());

    const menu = page.getByRole("menu", { name: "Row actions" });
    await expect(menu).toBeVisible();
    const ignore = menu.getByRole("menuitem", { name: "Ignore", exact: true });
    await expect(ignore).toBeVisible();
    await ignore.tap();

    await expect(grid.getByRole("row", { name: /^harbor / })).toHaveCount(0);
  });
});
