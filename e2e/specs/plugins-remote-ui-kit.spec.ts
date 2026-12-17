import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { withCpuThrottle } from "../support/cpu-throttle";
import { checkCssScopeCorpus } from "../support/css-scope-corpus";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

const PAGE_TITLE = "UI kit";

const navOption = (page: Page, name: string) =>
  page.getByRole("listbox", { name: "Primary navigation" }).getByRole("option", {
    name: new RegExp(`^${name}`),
  });

async function openGallery(page: Page): Promise<void> {
  await page.goto("/");
  await expect(navOption(page, PAGE_TITLE)).toBeVisible({ timeout: 15_000 });
  await tabTo(page, navOption(page, "Books"));
  await pressUntilFocused(page, "ArrowDown", navOption(page, PAGE_TITLE), { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/remote-ui\/gallery$/);
  await expect(page.getByRole("heading", { name: PAGE_TITLE, level: 1 })).toBeVisible();
}

test.describe("Host-rendered Plugin UI kit @wf:plugins-remote-ui-kit", () => {
  test.use({ plugins: ["remote-ui"] });

  test("the gallery page renders the organization kit", async ({ page }) => {
    await openGallery(page);
    await expect(page.getByRole("heading", { name: "Kit gallery" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("tablist", { name: "Gallery sections" })).toBeVisible();
    await expect(page.getByRole("listbox", { name: "Chapters" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Statistics" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Exporting" })).toBeVisible();
    await expect(page.getByRole("status").first()).toBeVisible();
    await expect(page.getByText("No notes yet")).toBeVisible();
    await expect(page.getByText("12,345")).toBeVisible();
    await expect(page.getByText("+320")).toBeVisible();
    await expect(page.getByText("Published")).toBeVisible();
    await expect(page.getByRole("group", { name: "Chapter summary" })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Revision history" }).getByRole("listitem")
    ).toHaveCount(2);
    await capture(page, "plugin-kit-gallery");
    await page.getByRole("list", { name: "Revision history" }).scrollIntoViewIfNeeded();
    await capture(page, "plugin-kit-static-components");
    const marks = page.getByRole("paragraph").filter({ hasText: "Revise chapter two" });
    await expect(marks.locator("strong")).toHaveText("chapter two");
    await expect(marks.locator("em")).toHaveText("Friday");
    await expect(marks.locator("code")).toHaveText("wordcount");
    await expect(marks.getByRole("link", { name: "the style guide" })).toBeVisible();
    await marks.scrollIntoViewIfNeeded();
    await capture(page, "plugin-kit-inline-marks", { around: [marks] });
    const chartFigure = page.getByRole("figure", { name: "Words per week" });
    await expect(chartFigure).toBeVisible();
    await expect(chartFigure.getByRole("application")).toBeVisible({ timeout: 15_000 });
    await chartFigure.scrollIntoViewIfNeeded();
    await capture(page, "plugin-kit-chart");
  });

  test("the chart's data table opens from the keyboard", async ({ page }) => {
    await openGallery(page);
    const chart = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Words per week" }),
    });
    const showData = chart.getByRole("button", { name: "Show data" });
    await expect(showData).toBeVisible({ timeout: 15_000 });

    await tabTo(page, showData);
    await page.keyboard.press("Enter");
    const table = chart.getByRole("table");
    await expect(table.getByRole("cell", { name: "1,200 words" })).toBeVisible();
    await expect(table.getByRole("cell", { name: "No data" })).toBeVisible();

    const surface = chart.getByRole("figure", { name: "Words per week" }).getByRole("application");
    await expect(surface).toBeVisible();
    await tabTo(page, surface, { backwards: true });
    await page.keyboard.press("ArrowRight");
    await expect(chart.getByRole("status")).toContainText("Tue");
  });

  test("tabs and the collection move and select from the keyboard", async ({ page }) => {
    await openGallery(page);
    const overview = page.getByRole("tab", { name: "Overview" });
    const details = page.getByRole("tab", { name: "Details" });
    await expect(overview).toBeVisible({ timeout: 15_000 });

    await tabTo(page, overview);
    await page.keyboard.press("ArrowRight");
    await expect(details).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveText("Panel: details");

    const firstRow = page.getByRole("option", { name: /^Chapter one/ });
    const thirdRow = page.getByRole("option", { name: /^Chapter three/ });
    await tabTo(page, firstRow);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Chapter one summary")).toBeVisible();
    await pressUntilFocused(page, "ArrowDown", thirdRow);
    await page.keyboard.press("Space");
    await expect(thirdRow).toHaveAttribute("aria-selected", "true");
    await capture(page, "plugin-kit-collection");
  });

  test("a row Item Menu runs from the keyboard", async ({ page }) => {
    await openGallery(page);
    const firstRow = page.getByRole("option", { name: /^Chapter one/ });
    const secondRow = page.getByRole("option", { name: /^Chapter two/ });
    await expect(firstRow).toBeVisible({ timeout: 15_000 });

    await tabTo(page, firstRow);
    await pressUntilFocused(page, "ArrowDown", secondRow);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(page.getByText("Menu action: rename")).toBeVisible();
  });

  test("the modal closes with Escape and returns focus", async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "Open modal" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Chapter details" });
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("the confirmation dialog cancels with Escape and returns focus", async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "Delete chapter" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    const dialog = page.getByRole("alertdialog", { name: "Delete chapter?" });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("the confirmation dialog confirms from the keyboard", async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "Delete chapter" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    const dialog = page.getByRole("alertdialog", { name: "Delete chapter?" });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    const confirm = page.getByRole("button", { name: "Confirm" });
    await tabTo(page, confirm);
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
  });

  test("the confirmation dialog reopens after Escape", async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "Delete chapter" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    const dialog = page.getByRole("alertdialog", { name: "Delete chapter?" });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
  });

  test("the confirmation dialog reopens on Escape then Enter pressed back to back @chromium-only", async ({
    page,
  }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "Delete chapter" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    const dialog = page.getByRole("alertdialog", { name: "Delete chapter?" });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();

    await withCpuThrottle(page, 30, async () => {
      await page.keyboard.press("Escape");
      await page.keyboard.press("Enter");
    });
    await expect(dialog).toBeVisible();
  });

  test("a tooltip shows on focus", async ({ page }) => {
    await openGallery(page);
    const target = page.getByRole("button", { name: "Tooltip target" });
    await expect(target).toBeVisible({ timeout: 15_000 });

    await tabTo(page, target);
    await expect(page.getByRole("tooltip", { name: "Saved locally" })).toBeVisible();
    await capture(page, "plugin-kit-tooltip");
  });

  test("the popover opens from the keyboard and closes with Escape", async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole("button", { name: "More options" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Popover body")).toBeVisible();
    await capture(page, "plugin-kit-popover");

    await page.keyboard.press("Escape");
    await expect(page.getByText("Popover body")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("Plugin CSS styles its surface and not Maibuk chrome", async ({ page }) => {
    await openGallery(page);
    const header = page.getByRole("columnheader", { name: "Name" });
    await expect(header).toBeVisible({ timeout: 15_000 });
    await expect(header).toHaveCSS("text-transform", "uppercase");

    const chromeHeading = page.getByRole("heading", { name: PAGE_TITLE, level: 1 });
    await expect(chromeHeading).toHaveCSS("text-transform", "none");
  });

  test("the scoper keeps a hostile corpus fully inside the surface in Chromium", async ({
    page,
  }) => {
    const result = await checkCssScopeCorpus(page);
    const failing = new Set(result.leaks.map((leak) => leak.split(":")[0]));
    const scoped = result.total - failing.size;
    console.log(`[plugins-remote-ui-kit] hostile CSS corpus: ${scoped}/${result.total} scoped`);
    expect(result.leaks, JSON.stringify(result.leaks, null, 2)).toEqual([]);
  });
});
