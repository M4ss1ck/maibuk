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

async function openFixturePage(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

test.describe("Plugin Item Kinds @wf:plugins-item-kinds @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
  });

  test("the Item Menu runs the Plugin's Command on the focused Plugin Item", async ({ page }) => {
    await openFixturePage(page);
    const entry = page.getByRole("option", { name: "Fixture entry" });
    await expect(entry).toBeVisible({ timeout: 15_000 });
    await tabTo(page, entry, { max: 60 });
    await expect(entry).toBeFocused();

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "More actions for Fixture entry" });
    await expect(menu).toBeVisible();
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu.getByRole("menuitem", { name: "Stamp entry" }),
      {
        max: 10,
      }
    );
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("status").filter({ hasText: "Fixture stamped entry-1" })
    ).toBeVisible({ timeout: 5_000 });
  });
});
