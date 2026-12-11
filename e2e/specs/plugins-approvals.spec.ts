import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  expectTabContained,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { expect, test } from "../support/test";

const ROW_NAME = "Approvals Fixture";
const ran = (page: Page) =>
  page.getByRole("status").filter({ hasText: "approvals fixture running" });
const changedNotice = (page: Page) => page.getByRole("status").filter({ hasText: "files changed" });
const updateNotice = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Update available" });

const pluginRow = (page: Page) => page.getByRole("button", { name: new RegExp(`^${ROW_NAME}`) });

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
  await expectFocusWithin(tree);
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function expandPluginRow(page: Page): Promise<Locator> {
  const row = pluginRow(page);
  await tabTo(page, row, { max: 30 });
  await page.keyboard.press("Enter");
  return row;
}

const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${ROW_NAME}`, exact: true });

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

const nowRequiredManifest = JSON.stringify({
  manifestVersion: 1,
  id: "approvals",
  name: ROW_NAME,
  description:
    "The E2E approvals fixture with editor:read promoted to a required Plugin Permission.",
  author: "Maibuk",
  version: "1.1.0",
  apiVersion: "^0.1",
  entry: "index.js",
  platforms: ["web"],
  lifecycle: "persistent",
  defaultLanguage: "en",
  permissions: { required: ["library:read", "editor:read"], optional: [] },
  contributes: {
    commands: [
      {
        id: "readEditor",
        label: "Approvals read editor",
        contexts: ["global"],
        defaults: [["Mod+Alt+e"]],
      },
    ],
    settingsRows: [{ id: "kept", label: "Approvals kept data" }],
  },
});

const REQUIRED_LABEL = "Read your Library · Required to enable this Plugin";
const OPTIONAL_LABEL = "Read the focused editor · Optional";
const APPROVE = "Approve this copy and enable";

test.describe("Plugin approvals @wf:plugins-approvals", () => {
  test.describe("an installed but unapproved Plugin", () => {
    test.use({ unapprovedPlugins: ["approvals"] });

    test("approves it from the permission dialog and it runs", async ({ page }) => {
      await openPluginsSection(page);
      await expandPluginRow(page);

      const enable = enableSwitch(page);
      await tabTo(page, enable, { max: 12 });
      await page.keyboard.press("Space");

      const dialog = page.getByRole("dialog", { name: "Review access" });
      await expect(dialog).toBeVisible();
      await expectFocusWithin(dialog);
      const required = dialog.getByRole("checkbox", { name: REQUIRED_LABEL, exact: true });
      await expect(required).toBeChecked();
      await expect(required).toBeDisabled();
      const optional = dialog.getByRole("checkbox", { name: OPTIONAL_LABEL, exact: true });
      await expect(optional).toBeChecked();
      await expect(optional).toBeEnabled();
      await capture(page, "plugins-approvals-permission");

      await expectTabContained(page, dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(enable).toBeFocused();

      await page.keyboard.press("Space");
      await expect(dialog).toBeVisible();
      const approve = dialog.getByRole("button", { name: APPROVE, exact: true });
      await tabTo(page, approve, { max: 12 });
      await page.keyboard.press("Enter");

      await expect(dialog).toBeHidden();
      await expect(ran(page)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("switch", { name: "Approvals kept data" })).toBeVisible();
    });
  });

  test.describe("an enabled Plugin", () => {
    test.use({
      plugins: ["approvals"],
      pluginApprovals: [{ pluginId: "approvals", granted: ["library:read", "editor:read"] }],
    });

    test("revoking an optional grant keeps it enabled and refuses the next call", async ({
      page,
    }) => {
      await openPluginsSection(page);
      await expandPluginRow(page);
      await expect(page.getByRole("switch", { name: "Approvals kept data" })).toBeVisible({
        timeout: 15_000,
      });

      await openPermissions(page);
      const optional = page.getByRole("checkbox", { name: OPTIONAL_LABEL, exact: true });
      await tabTo(page, optional, { max: 12 });
      await page.keyboard.press("Space");
      await expect(optional).not.toBeChecked();
      await expect(enableSwitch(page)).toBeChecked();

      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("ControlOrMeta+Alt+e");
      await expect(
        page.getByRole("status").filter({ hasText: "approvals editor refused: permission-denied" })
      ).toBeVisible({ timeout: 15_000 });
    });

    test("revoking a required grant disables the Plugin and unregisters its surfaces", async ({
      page,
    }) => {
      await openPluginsSection(page);
      await expandPluginRow(page);
      await expect(page.getByRole("switch", { name: "Approvals kept data" })).toBeVisible();

      await openPermissions(page);
      const revoke = page.getByRole("button", {
        name: "Disable Plugin and revoke access",
        exact: true,
      });
      await tabTo(page, revoke, { max: 12 });
      await page.keyboard.press("Enter");

      await expect(enableSwitch(page)).not.toBeChecked();
      await expect(
        page.getByText("Required access is missing. Review and approve it to enable this Plugin.")
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Review", exact: true })).toBeVisible();
      await expect(page.getByRole("switch", { name: "Approvals kept data" })).toHaveCount(0);
    });
  });

  test.describe("a copy whose files changed", () => {
    test.use({
      plugins: ["approvals"],
      pluginApprovals: [
        {
          pluginId: "approvals",
          pinnedHash: "h1:e2e-approved-older",
          enabled: false,
          changedFile: "index.js",
        },
      ],
    });

    test("never runs before review, notifies once, and starts after the diff is approved", async ({
      page,
    }) => {
      await openPluginsSection(page);
      await expect(changedNotice(page)).toBeVisible({ timeout: 15_000 });
      await expect(
        changedNotice(page).getByRole("button", { name: "Review", exact: true })
      ).toBeVisible();
      await expect(page.getByText("Review required", { exact: true })).toBeVisible();
      await expect(ran(page)).toHaveCount(0);

      const row = await expandPluginRow(page);
      const enable = enableSwitch(page);
      await tabTo(page, enable, { max: 12 });
      await page.keyboard.press("Space");

      const dialog = page.getByRole("dialog", { name: "Review required" });
      await expect(dialog).toBeVisible();
      await expectFocusWithin(dialog);
      await expect(dialog.getByText("Changed", { exact: true })).toBeVisible();
      await expect(dialog.getByText("index.js", { exact: true })).toBeVisible();
      await capture(page, "plugins-approvals-diff");

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(enable).toBeFocused();

      await page.keyboard.press("Space");
      await expect(dialog).toBeVisible();
      const approve = dialog.getByRole("button", { name: APPROVE, exact: true });
      await tabTo(page, approve, { max: 12 });
      await page.keyboard.press("Enter");

      await expect(dialog).toBeHidden();
      await expect(ran(page)).toBeVisible({ timeout: 15_000 });
      await expect(row).toBeVisible();
    });
  });

  test.describe("a copy where an optional permission became required", () => {
    test.use({
      plugins: [{ name: "approvals", files: { "manifest.json": nowRequiredManifest } }],
      pluginApprovals: [
        {
          pluginId: "approvals",
          pinnedHash: "h1:e2e-approved-older",
          enabled: false,
          granted: ["library:read", "editor:read"],
          approvedPermissions: { required: ["library:read"], optional: ["editor:read"] },
        },
      ],
    });

    test("shows Now required, locked", async ({ page }) => {
      await openPluginsSection(page);
      await expandPluginRow(page);
      const enable = enableSwitch(page);
      await tabTo(page, enable, { max: 12 });
      await page.keyboard.press("Space");

      const dialog = page.getByRole("dialog", { name: "Review required" });
      await expect(dialog).toBeVisible();
      const locked = dialog.getByRole("checkbox", {
        name: "Read the focused editor · Required to enable this Plugin · Now required",
        exact: true,
      });
      await expect(dialog.getByText(/Now required/)).toBeVisible();
      await expect(locked).toBeChecked();
      await expect(locked).toBeDisabled();
      await capture(page, "plugins-approvals-now-required");
    });
  });

  test.describe("a modified Built-in with a newer shipped hash", () => {
    test.use({
      plugins: ["approvals"],
      pluginApprovals: [
        {
          pluginId: "approvals",
          enabled: false,
          granted: ["library:read"],
          builtIn: { shippedHash: "h1:e2e-shipped-older" },
        },
      ],
      builtInPlugins: [{ id: "approvals", hash: "h1:e2e-shipped-newer" }],
    });

    test("offers Update available and Keep my copy, which never prompts again", async ({
      page,
    }) => {
      await openPluginsSection(page);
      await expect(page.getByText("Modified", { exact: true })).toBeVisible();
      await expect(page.getByText("Update available", { exact: true })).toBeVisible();
      await expect(updateNotice(page)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Built-in", { exact: true })).toBeVisible();

      await expandPluginRow(page);
      const keep = page.getByRole("button", { name: "Keep my copy", exact: true });
      await tabTo(page, keep, { max: 15 });
      await page.keyboard.press("Enter");

      await expect(page.getByText("Update available", { exact: true })).toBeVisible();

      await openPluginsSection(page);
      await expect(page.getByText("Update available", { exact: true })).toBeVisible();
      await expect(updateNotice(page)).toHaveCount(0);
    });
  });
});
