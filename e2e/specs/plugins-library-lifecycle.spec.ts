import type { Locator, Page } from "@playwright/test";
import { tabTo } from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const CARD = "[data-tutorial-card]";

const startReport = (page: Page) => page.getByRole("status").filter({ hasText: "started:" });
const startedWith = (page: Page, reason: string) =>
  page.getByRole("status").filter({ hasText: `started: ${reason}` });
const unavailable = (page: Page) =>
  page.getByRole("status").filter({ hasText: "library available: false (tutorial)" });
const available = (page: Page) =>
  page.getByRole("status").filter({ hasText: "library available: true (tutorial)" });

const daily = (page: Page) => page.getByRole("row").filter({ hasText: "Daily" });
const manual = (page: Page) => page.getByRole("row").filter({ hasText: "Manual" });
const rowCount = (page: Page) => page.locator("tbody tr");
const createButton = (page: Page) => page.getByRole("button", { name: "Create Backup Now" });

function card(page: Page): Locator {
  return page.locator(CARD);
}

async function openSettingsTutorial(page: Page): Promise<Locator> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  const startAll = page.getByRole("button", { name: "Start from the beginning" });
  await tabTo(page, startAll, { max: 200 });
  return startAll;
}

async function openBackups(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(createButton(page)).toBeEnabled();
  await expect
    .poll(
      async () => {
        if ((await daily(page).count()) > 0) return true;
        await page.reload();
        await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
        return (await daily(page).count()) > 0;
      },
      { timeout: 20_000 }
    )
    .toBe(true);
}

async function focusCreate(page: Page): Promise<void> {
  await tabTo(page, createButton(page), { max: 40 });
  await expect(createButton(page)).toBeFocused();
}

async function createBackups(page: Page, count: number, start: Date): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.clock.setFixedTime(new Date(start.getTime() + i * 1000));
    const before = await rowCount(page).count();
    await page.keyboard.press("Enter");
    await expect.poll(() => rowCount(page).count(), { timeout: 10_000 }).toBeGreaterThan(before);
  }
}

test.describe("Plugin Library lifecycle @wf:plugins-tutorial-boundary", () => {
  test.use({
    library: "oneBookThreeChapters",
    plugins: ["approvals"],
    pluginApprovals: [{ pluginId: "approvals", granted: ["library:read"] }],
  });

  test("a running persistent Plugin stays alive across the Tutorial boundary and reports it", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(startedWith(page, "launch")).toBeVisible({ timeout: 15_000 });

    await openSettingsTutorial(page);
    await page.keyboard.press("Enter");
    await card(page).waitFor({ state: "visible", timeout: 20_000 });

    await expect(unavailable(page)).toBeVisible({ timeout: 20_000 });
    await expect(startReport(page)).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);

    await expect(available(page)).toBeVisible({ timeout: 20_000 });
    await expect(startReport(page)).toHaveCount(0);
  });
});

test.describe("Plugin across a Restore @wf:plugins-restore-indication", () => {
  test.use({
    library: "backupsPresent",
    plugins: ["approvals"],
    pluginApprovals: [{ pluginId: "approvals", granted: ["library:read"] }],
  });

  test("a Restore restarts the running Plugin with startReason restore", async ({ page }) => {
    await seedSettings(page, { backupRetention: 50, backupListPageSize: 50 });
    await page.clock.setFixedTime(new Date("2026-05-01T09:00:00Z"));
    await openBackups(page);
    await focusCreate(page);
    await createBackups(page, 1, new Date("2026-05-01T09:00:10Z"));

    await openBackups(page);
    await tabTo(page, manual(page).getByRole("button", { name: "Restore" }), { max: 40 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Restore" });
    await expect(dialog).toBeVisible();
    await tabTo(page, dialog.getByRole("button", { name: "Restore", exact: true }), { max: 4 });
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("status").filter({ hasText: "Backup restored successfully" })
    ).toBeVisible({ timeout: 15_000 });

    await expect(startedWith(page, "restore")).toBeVisible({ timeout: 20_000 });
  });
});
