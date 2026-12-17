import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { capture } from "../support/capture";
import { isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Fixture Everything";
const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const GRANTED_PERMISSIONS: PluginPermissionId[] = [...REQUIRED_PERMISSIONS, "hosts:request"];

const RUNTIME_HOST = "self.fixture.test";
const SELF_ROUTE = "https://self.fixture.test/**";
const DIALOG_TITLE = `${PLUGIN_NAME} wants to connect to ${RUNTIME_HOST}`;

async function gotoFixturePage(page: Page): Promise<void> {
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function openFixturePage(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await gotoFixturePage(page);
}

async function pressPluginButton(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeVisible({ timeout: 15_000 });
  await tabTo(page, button, { max: 60 });
  await page.keyboard.press("Enter");
}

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

async function expandPluginRow(page: Page): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) }), {
    max: 30,
  });
  await page.keyboard.press("Enter");
}

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

test.describe("fixture-everything runtime host @wf:plugins-runtime-hosts @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("asks for a runtime host, allows it, and revokes it from Settings", async ({ page }) => {
    await page.route(SELF_ROUTE, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/plain",
        headers: { "access-control-allow-origin": "*" },
        body: "pong",
      })
    );

    await openFixturePage(page);
    await pressPluginButton(page, `Ask for ${RUNTIME_HOST}`);

    const dialog = page.getByRole("alertdialog", { name: DIALOG_TITLE });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    const deny = dialog.getByRole("button", { name: "Don't allow", exact: true });
    await expect(deny).toBeFocused();
    await capture(page, "plugins-runtime-host-dialog", { around: [dialog] });

    await page.keyboard.press("Tab");
    const allow = dialog.getByRole("button", { name: "Allow", exact: true });
    await expect(allow).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page.getByText("Runtime host: approved true 200")).toBeVisible({
      timeout: 15_000,
    });

    await openPluginsSection(page);
    await expandPluginRow(page);
    await openPermissions(page);

    const approvedHeading = page.getByRole("heading", { name: "Hosts you approved" });
    await expect(approvedHeading).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(RUNTIME_HOST, { exact: true })).toBeVisible();

    const revoke = page.getByRole("button", { name: `Revoke ${RUNTIME_HOST}`, exact: true });
    await tabTo(page, revoke, { max: 40 });
    await page.keyboard.press("Enter");

    await expect(revoke).toHaveCount(0);
    await expect(approvedHeading).toHaveCount(0);

    await gotoFixturePage(page);
    await pressPluginButton(page, `Fetch ${RUNTIME_HOST}`);
    await expect(page.getByText("Runtime fetch: permission-denied")).toBeVisible({
      timeout: 15_000,
    });
  });
});
