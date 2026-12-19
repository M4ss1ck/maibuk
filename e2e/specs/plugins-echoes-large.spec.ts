import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { watchForText } from "../support/layout";
import { expect, test } from "../support/test";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const nearbyGrid = (page: Page) => page.getByRole("grid", { name: "Nearby echo" });

async function msUntilRowCount(page: Page, count: number): Promise<number> {
  const start = Date.now();
  await page.waitForFunction(
    (n) =>
      document
        .querySelector('[role="grid"][aria-label="Nearby echo"]')
        ?.getAttribute("aria-rowcount") === String(n),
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
  test("draws 200 parent rows, expands one by keyboard, and Show more appends 200", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");

    const grid = nearbyGrid(page);
    await expect(grid).toHaveAttribute("aria-rowcount", "202", { timeout: 60_000 });
    await expect(page.getByRole("status").filter({ hasText: "200 of 200 rows" })).toBeVisible();

    const wall = grid.getByRole("row", { name: /^wall / });
    await expect(wall).toBeVisible();
    const wallCell = wall.getByRole("gridcell").first();
    await tabTo(page, wallCell, { max: 40 });
    await expect(wallCell).toBeFocused();

    const timings: Record<string, number[]> = { expand: [], collapse: [] };
    for (let round = 0; round < 3; round++) {
      await page.keyboard.press("ArrowRight");
      timings.expand.push(await msUntilRowCount(page, 253));
      await page.keyboard.press("ArrowLeft");
      timings.collapse.push(await msUntilRowCount(page, 202));
    }

    const tabTimings: number[] = [];
    const nearbyTab = page.getByRole("tab", { name: "Nearby echo" });
    await tabTo(page, nearbyTab, { max: 60 });
    let start = Date.now();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("grid", { name: "Overused word" })).toBeVisible();
    tabTimings.push(Date.now() - start);
    start = Date.now();
    await page.keyboard.press("ArrowLeft");
    tabTimings.push(await msUntilRowCount(page, 202));
    console.log(
      `[echoes-large] expand ${timings.expand} collapse ${timings.collapse} tab ${tabTimings}`
    );

    await tabTo(page, wallCell, { max: 40 });
    await expect(wallCell).toBeFocused();
    await page.keyboard.press("ControlOrMeta+End");
    await expect(page.getByRole("button", { name: /^Show 200 more/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(grid).toHaveAttribute("aria-rowcount", "402");
    await expect(page.getByRole("status").filter({ hasText: /^400 of \d+ rows$/ })).toBeVisible();
  });

  test("the grid fills a tall window and keeps Show more reachable", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1100 });
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");

    const grid = nearbyGrid(page);
    await expect(grid).toHaveAttribute("aria-rowcount", "202", { timeout: 60_000 });
    await expect.poll(async () => (await grid.boundingBox())?.height ?? 0).toBeGreaterThan(320);

    const wallCell = grid
      .getByRole("row", { name: /^wall / })
      .getByRole("gridcell")
      .first();
    await tabTo(page, wallCell, { max: 40 });
    await expect(wallCell).toBeFocused();
    await page.keyboard.press("ControlOrMeta+End");

    const more = page.getByRole("button", { name: /^Show 200 more/ });
    await expect(more).toBeVisible();
    const button = await more.boundingBox();
    expect(button).not.toBeNull();
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(1100);
    await capture(page, "echoes-report-tall-window");
  });

  test("a long Book row keeps its word visible and arrows move focus across rows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");

    const grid = nearbyGrid(page);
    await expect(grid).toHaveAttribute("aria-rowcount", "202", { timeout: 60_000 });

    const first = grid.getByRole("row", { name: /^wall / });
    const firstCell = first.getByRole("gridcell").first();
    await tabTo(page, firstCell, { max: 40 });
    await expect(firstCell).toBeFocused();
    await capture(page, "echoes-long-row");
    await expect(first.getByText("wall", { exact: true })).toBeVisible();
    await expect(first).toHaveAccessibleName(/1800 times/);

    await page.keyboard.press("ArrowDown");
    await expect(firstCell).not.toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(firstCell).toBeFocused();
  });

  test("a revisit paints the kept report without the loading screen", async ({ page }) => {
    await page.goto("/");
    await expect(navOption(page, "Echoes")).toBeVisible({ timeout: 60_000 });
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyGrid(page)).toHaveAttribute("aria-rowcount", "202", { timeout: 60_000 });

    await tabTo(page, navOption(page, "Echoes"));
    await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyGrid(page)).toHaveCount(0);
    const sawLoading = await watchForText(page, "Checking the Book");
    await tabTo(page, navOption(page, "Books"));
    await pressUntilFocused(page, "ArrowDown", navOption(page, "Echoes"), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(nearbyGrid(page)).toHaveAttribute("aria-rowcount", "202");
    expect(await sawLoading()).toBe(false);
  });
});
