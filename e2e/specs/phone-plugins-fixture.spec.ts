import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";
import { longPress } from "../support/touch";

const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const CHAPTER_A = SEED_CHAPTERS[0].title;

test.use({
  library: "oneBookTwoChapters",
  plugins: ["fixture-everything"],
  pluginApprovals: [{ pluginId: "fixture-everything", granted: [...REQUIRED_PERMISSIONS] }],
});

const stampedToast = (page: Page) =>
  page.getByRole("status").filter({ hasText: /Fixture stamped/ });

async function openChapters(page: Page) {
  await page.goto("/");
  await expect(page.locator("iframe")).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole("grid", { name: "Books" }).getByRole("row").tap();
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Chapters", exact: true }).tap();
  const grid = page.getByRole("grid", { name: "Chapters" });
  await expect(grid.getByRole("row")).toHaveCount(2);
  return grid;
}

test.describe("phone fixture-everything Item Menu @touch @wf:plugins-contributions", () => {
  test("a long-press on a Chapter opens its Item Menu and Stamp names that Chapter", async ({
    page,
  }) => {
    const grid = await openChapters(page);
    const row = grid.getByRole("row", { name: CHAPTER_A });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: `More actions for ${CHAPTER_A}` })).toBeVisible();

    await longPress(page, row.getByText(CHAPTER_A));
    const menu = page.getByRole("menu", { name: `More actions for ${CHAPTER_A}` });
    await expect(menu.getByRole("menuitem", { name: "Stamp" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Stamp" }).tap();

    await expect(stampedToast(page)).toContainText(CHAPTER_A, { timeout: 5_000 });
  });
});

test.describe("phone fixture-everything page @touch @wf:plugins-contributions", () => {
  test("a tap on the sidebar entry opens the Plugin page with its content", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("iframe")).toHaveCount(1, { timeout: 15_000 });

    await page.getByRole("button", { name: "Open navigation menu" }).tap();
    const dialog = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("option", { name: /^Everything fixture/ }).tap();

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/plugin\/fixture-everything\/panel$/);
    await expect(page.getByRole("heading", { name: "Everything fixture", level: 1 })).toBeVisible();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
  });
});
