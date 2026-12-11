import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { runPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const PLUGIN_ID = "fixture-stopped";
const PAGE_TITLE = "Stopped fixture report";
const BODY_HEADING = "Stopped fixture body";
const STOPPED_NAME = `${PAGE_TITLE}, stopped. Stopped Fixture stopped unexpectedly.`;
const REASON = "Stopped Fixture stopped unexpectedly.";
const CRASH = "Crash stopped fixture";

const nav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });

const navEntry = (page: Page, name: string) => nav(page).getByRole("option", { name, exact: true });

const runningEntry = (page: Page) => navEntry(page, PAGE_TITLE);

const stoppedEntry = (page: Page) => navEntry(page, STOPPED_NAME);

const booksEntry = (page: Page) => nav(page).getByRole("option", { name: /^Books/ });

async function openReport(page: Page): Promise<void> {
  await page.goto("/");
  await expect(runningEntry(page)).toBeVisible({ timeout: 15_000 });
  await tabTo(page, booksEntry(page));
  await pressUntilFocused(page, "ArrowDown", runningEntry(page), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/report$`));
  await expect(page.getByRole("heading", { name: BODY_HEADING })).toBeVisible({ timeout: 15_000 });
}

async function crash(page: Page): Promise<void> {
  await runPaletteCommand(page, CRASH);
  await expect(page.getByRole("alert")).toHaveText(REASON, { timeout: 15_000 });
  await expect(page.getByText("Stopped Fixture stopped", { exact: true })).toBeVisible();
}

test.describe("Stopped Plugin surfaces", () => {
  test.use({ plugins: [PLUGIN_ID], pluginApprovals: [{ pluginId: PLUGIN_ID }] });

  test("a crash is named in the sidebar and the page comes back from Try again @wf:plugins-stopped", async ({
    page,
  }) => {
    await openReport(page);
    await runPaletteCommand(page, CRASH);
    await expect(page.getByRole("heading", { name: BODY_HEADING })).toBeHidden({
      timeout: 15_000,
    });
    await capture(page, "stopped-plugin-page");
    await capture(page, "stopped-plugin-sidebar", { around: [nav(page)] });
    await expect(page.getByRole("alert")).toHaveText(REASON, { timeout: 15_000 });
    await expect(page.getByText("Stopped Fixture stopped", { exact: true })).toBeVisible();

    await expect(stoppedEntry(page)).toBeVisible();
    await expect(stoppedEntry(page).locator("[data-plugin-stopped-mark]")).toBeVisible();
    await expect(page.getByRole("heading", { name: PAGE_TITLE, level: 1 })).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "Try again" }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: BODY_HEADING })).toBeVisible({
      timeout: 15_000,
    });
    await expect(runningEntry(page)).toBeVisible();
    await expect(stoppedEntry(page)).toBeHidden();
    await expect(nav(page).locator("[data-plugin-stopped-mark]")).toHaveCount(0);
  });

  test("Plugin settings opens the Plugin's card in Settings @wf:plugins-stopped", async ({
    page,
  }) => {
    await openReport(page);
    await crash(page);

    await tabTo(page, page.getByRole("button", { name: "Plugin settings" }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  });
});
