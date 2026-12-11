import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  expectTabContained,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { expect, test } from "../support/test";

const PAGE_TITLE = "UI fixture";
const PLUGIN_HEADING = "Remote UI fixture";

const navOption = (page: Page, name: string) =>
  page.getByRole("listbox", { name: "Primary navigation" }).getByRole("option", {
    name: new RegExp(`^${name}`),
  });

async function openPanel(page: Page): Promise<void> {
  await page.goto("/");
  await expect(navOption(page, PAGE_TITLE)).toBeVisible({ timeout: 15_000 });
  await tabTo(page, navOption(page, "Books"));
  await pressUntilFocused(page, "ArrowDown", navOption(page, PAGE_TITLE), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/plugin\/remote-ui\/panel$/);
  await expect(page.getByRole("heading", { name: PAGE_TITLE, level: 1 })).toBeVisible();
}

test.describe("Host-rendered Plugin UI @wf:plugins-remote-ui", () => {
  test.use({ plugins: ["remote-ui"] });

  test("the Plugin page renders the tree its Worker sends", async ({ page }) => {
    await openPanel(page);
    await expect(page.getByRole("heading", { name: PLUGIN_HEADING })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("textbox", { name: "Search" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Run" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Break" })).toBeVisible();
    await capture(page, "plugin-page-open");
  });

  test("a Plugin text field keeps focus and typing on the host", async ({ page }) => {
    await openPanel(page);
    const field = page.getByRole("textbox", { name: "Search" });
    await expect(field).toBeVisible({ timeout: 15_000 });

    await tabTo(page, field);
    await page.keyboard.type("echo");

    await expect(field).toBeFocused();
    await expect(field).toHaveValue("echo");
    await expect(page.getByText("Searching: echo")).toBeVisible();
    await capture(page, "plugin-page-typed");
  });

  test("a Plugin button runs its handler from the keyboard", async ({ page }) => {
    await openPanel(page);
    const run = page.getByRole("button", { name: "Run" });
    await expect(run).toBeVisible({ timeout: 15_000 });

    await tabTo(page, run);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");

    await expect(page.getByText("Runs: 2")).toBeVisible();
  });

  test("the color picker opens from the keyboard, commits a swatch, and the Plugin receives the color", async ({
    page,
  }) => {
    await openPanel(page);
    const trigger = page.getByRole("button", { name: "Accent" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Accent: #3B82F6")).toBeVisible();
    await capture(page, "plugin-color-picker-panel");

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Accent" });
    await expect(picker).toBeVisible();
    await expectFocusWithin(picker);
    await expectTabContained(page, picker);
    await capture(page, "plugin-color-picker-open");

    const presets = picker.getByRole("listbox", { name: "Preset colors" });
    await tabTo(page, presets.getByRole("option", { name: "Preset color #3B82F6" }));
    await pressUntilFocused(
      page,
      "ArrowRight",
      presets.getByRole("option", { name: "Preset color #EF4444" })
    );
    await page.keyboard.press("Enter");

    await expect(page.getByText("Accent: #EF4444")).toBeVisible();
  });

  test("the color picker closes with Escape and returns focus to its trigger", async ({ page }) => {
    await openPanel(page);
    const trigger = page.getByRole("button", { name: "Accent" });
    await expect(trigger).toBeVisible({ timeout: 15_000 });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Accent" });
    await expect(picker).toBeVisible();
    await expectFocusWithin(picker);

    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByText("Accent: #3B82F6")).toBeVisible();
  });

  test("the slider moves with the keyboard and the Plugin receives each value", async ({
    page,
  }) => {
    await openPanel(page);
    const slider = page.getByRole("slider", { name: "Strength" });
    await expect(slider).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Strength: 1.5")).toBeVisible();
    await capture(page, "plugin-slider-panel");

    await tabTo(page, slider);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Strength: 1.6")).toBeVisible();

    await page.keyboard.press("Home");
    await expect(page.getByText("Strength: 0.5")).toBeVisible();
  });

  test("a declaration outside the kit stops the Plugin", async ({ page }) => {
    await openPanel(page);
    const breakButton = page.getByRole("button", { name: "Break" });
    await expect(breakButton).toBeVisible({ timeout: 15_000 });

    await tabTo(page, breakButton);
    await page.keyboard.press("Enter");

    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "declared an interface Maibuk could not accept and was stopped." })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: PLUGIN_HEADING })).toHaveCount(0);
  });
});
