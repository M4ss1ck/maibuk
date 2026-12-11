import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { watchForText } from "../support/layout";
import { expect, test } from "../support/test";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const nearbyList = (page: Page) => page.getByRole("listbox", { name: "Nearby echo" });

async function msUntilOptions(page: Page, count: number): Promise<number> {
  const start = Date.now();
  await page.waitForFunction(
    (n) =>
      document.querySelectorAll('[role="listbox"][aria-label="Nearby echo"] [role="option"]')
        .length === n,
    count,
    { polling: "raf", timeout: 30_000 }
  );
  return Date.now() - start;
}

test.use({
  library: "echoesLargeBook",
  plugins: ["maibuk-echoes"],
  pluginApprovals: [
    {
      pluginId: "maibuk-echoes",
      granted: ["library:read", "editor:read", "editor:decorate"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-echoes" }],
});

test.describe("Echoes report on a large Book @wf:plugins-echoes", () => {
  test("draws 200 rows, shows more by keyboard, and toggles a row quickly", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(200, { timeout: 60_000 });

    const first = nearbyList(page).getByRole("option").first();
    await expect(first).toHaveAccessibleName(/^wall /);
    await tabTo(page, first, { max: 20 });
    await expect(first).toBeFocused();

    const timings: Record<string, number[]> = { expand: [], collapse: [] };
    for (let round = 0; round < 3; round++) {
      await page.keyboard.press("Enter");
      timings.expand.push(await msUntilOptions(page, 251));
      await page.keyboard.press("Enter");
      timings.collapse.push(await msUntilOptions(page, 200));
    }

    const tabTimings: number[] = [];
    const nearbyTab = page.getByRole("tab", { name: "Nearby echo" });
    await tabTo(page, nearbyTab);
    let start = Date.now();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("listbox", { name: "Overused word" })).toBeVisible();
    tabTimings.push(Date.now() - start);
    start = Date.now();
    await page.keyboard.press("ArrowLeft");
    tabTimings.push(await msUntilOptions(page, 200));
    console.log(
      `[echoes-large] expand ${timings.expand} collapse ${timings.collapse} tab ${tabTimings}`
    );

    const more = page.getByRole("button", { name: /^Show 200 more/ });
    await tabTo(page, more, { max: 400 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(400);
  });

  test("the list fills a tall window and keeps Show more on screen", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1100 });
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(200, { timeout: 60_000 });

    const more = page.getByRole("button", { name: /^Show 200 more/ });
    await expect
      .poll(async () => (await nearbyList(page).boundingBox())?.height ?? 0)
      .toBeGreaterThan(320);
    const button = await more.boundingBox();
    expect(button).not.toBeNull();
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(1100);
    await capture(page, "echoes-report-tall-window");
  });

  test("a long Book row keeps its word visible and shows the full row in a tooltip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(200, { timeout: 60_000 });

    const first = nearbyList(page).getByRole("option").first();
    await tabTo(page, first, { max: 20 });
    await expect(first).toBeFocused();
    await capture(page, "echoes-long-row");
    await expect(first.getByText("wall", { exact: true })).toBeVisible();

    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("wall");
    await expect(tooltip).toContainText("1800 times");
    await capture(page, "echoes-long-row-tooltip-focus");

    await page.keyboard.press("ArrowDown");
    await expect(first).not.toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(first).toBeFocused();
    await expect(page.getByRole("tooltip")).toContainText("1800 times");
  });

  test("a revisit paints the kept report without the loading screen", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(200, { timeout: 60_000 });

    await tabTo(page, navOption(page, "Echoes"));
    await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page)).toHaveCount(0);
    const sawLoading = await watchForText(page, "Checking the Book");
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyList(page).getByRole("option")).toHaveCount(200);
    expect(await sawLoading()).toBe(false);
  });
});
