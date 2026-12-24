import type { Page } from "@playwright/test";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import {
  ADDRESS_PORT,
  bindAddress,
  copiedSnippetText,
  copyFirstSnippet,
  firstCopyButton,
  initializeBody,
  mcpRequest,
  openMcpPage,
  PLUGIN_ID,
  PLUGIN_NAME,
  snippetKey,
  toolsCallBody,
  turnOn,
} from "../support/mcp-server";
import { expect, test } from "../support/test";

const MISSING_BOOK = "missingbook";
const ACTIVITY_LABEL = "Activity log";

const activityTable = (page: Page) => page.getByRole("grid", { name: ACTIVITY_LABEL });
const toolHeader = (page: Page) => activityTable(page).getByRole("columnheader", { name: "Tool" });
const filtersButton = (page: Page) => page.getByRole("button", { name: /^Filters(,|$)/ });
const filtersDialog = (page: Page) => page.getByRole("dialog", { name: "Filters" });
const resultFilter = (page: Page) =>
  filtersDialog(page).getByRole("textbox", { name: "Filter by Result", exact: true });

test.use({
  library: "oneBookThreeChapters",
  plugins: [PLUGIN_ID],
  builtInPlugins: [{ id: PLUGIN_ID }],
  permissions: ["clipboard-read", "clipboard-write"],
});

async function makeCalls(page: Page, key: string | null): Promise<void> {
  const initialized = await mcpRequest(page, key, initializeBody());
  expect(initialized.status, initialized.text).toBe(200);
  const failed = await mcpRequest(page, key, toolsCallBody("get_book", { book: MISSING_BOOK }, 2));
  expect(failed.status, failed.text).toBe(200);
  expect(failed.json.result.isError).toBe(true);
  const books = await mcpRequest(page, key, toolsCallBody("list_books", {}, 3));
  expect(books.status, books.text).toBe(200);
  expect(books.json.result.isError).not.toBe(true);
  const notes = await mcpRequest(page, key, toolsCallBody("list_notes", {}, 4));
  expect(notes.status, notes.text).toBe(200);
  expect(notes.json.result.isError).not.toBe(true);
  const search = await mcpRequest(
    page,
    key,
    toolsCallBody("search_library", { query: "storm" }, 5)
  );
  expect(search.status, search.text).toBe(200);
  expect(search.json.result.isError).not.toBe(true);
}

async function expectSortedByTool(page: Page): Promise<void> {
  const grid = activityTable(page);
  await expect(grid.getByRole("row").nth(1)).toContainText("get_book");
  await expect(grid.getByRole("row").nth(2)).toContainText("list_books");
  await expect(grid.getByRole("row").nth(3)).toContainText("list_notes");
  await expect(grid.getByRole("row").nth(4)).toContainText("search_library");
}

async function expectFilteredToError(page: Page): Promise<void> {
  const grid = activityTable(page);
  await expect(grid.getByRole("row")).toHaveCount(2);
  await expect(grid.getByRole("row").nth(1)).toContainText("get_book");
  await expect(grid.getByRole("row").nth(1)).toContainText("Error");
  await expect(grid.getByRole("gridcell", { name: "OK", exact: true })).toHaveCount(0);
  await expect(page.getByText("Result: Error", { exact: true })).toBeVisible();
}

test.describe("MCP Server activity table @wf:plugins-mcp-activity-table @chromium-only", () => {
  test("sorting by Tool and filtering by Result from the keyboard orders the rows and keeps the Table View", async ({
    page,
  }) => {
    await turnOn(page);
    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);
    const key = snippetKey(await copyFirstSnippet(page));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    await makeCalls(page, key);

    const grid = activityTable(page);
    await expect(grid).toBeVisible({ timeout: 15_000 });
    await expect(grid.getByRole("row")).toHaveCount(5);

    await tabTo(page, grid.getByRole("gridcell").first(), { max: 250 });
    await pressUntilFocused(page, "ArrowUp", grid.getByRole("columnheader").first(), { max: 8 });
    const tool = toolHeader(page);
    await pressUntilFocused(page, "ArrowRight", tool, { max: 8 });
    await page.keyboard.press("Enter");
    await expect(tool).toHaveAttribute("aria-sort", "ascending");
    await expectSortedByTool(page);

    const filters = filtersButton(page);
    await tabTo(page, filters, { max: 30, backwards: true });
    await page.keyboard.press("Enter");
    const dialog = filtersDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Filter by Time", exact: true })).toHaveCount(
      0
    );
    await expect(
      dialog.getByRole("textbox", { name: "Filter by Agent", exact: true })
    ).toBeFocused();
    const field = resultFilter(page);
    await tabTo(page, field, { max: 10 });
    await page.keyboard.type("Error");
    await expect(field).toHaveValue("Error");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(filters).toBeFocused();
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    await expectFilteredToError(page);

    await page.reload();
    const reloaded = activityTable(page);
    await expect(reloaded).toBeVisible({ timeout: 20_000 });
    await expect(toolHeader(page)).toHaveAttribute("aria-sort", "ascending");
    await expect(
      page.getByRole("button", { name: "Filters, 1 active", exact: true })
    ).toBeVisible();
    await expectFilteredToError(page);
  });
});

test.describe("MCP Server activity table on a phone @touch @wf:plugins-mcp-activity-table", () => {
  test.use({
    pluginApprovals: [
      {
        pluginId: PLUGIN_ID,
        granted: ["serve", "library:read", "clipboard", "library:write"],
      },
    ],
  });

  test("sorting by Tool and filtering by Result by tapping orders the rows @touch @wf:plugins-mcp-activity-table", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Open navigation menu" }).tap();
    const navigation = page.getByRole("dialog", { name: "Primary navigation" });
    await expect(navigation).toBeVisible();
    const entry = navigation.getByRole("option", { name: new RegExp(`^${PLUGIN_NAME}`) });
    await expect(entry).toBeVisible({ timeout: 20_000 });
    await entry.tap();
    await expect(navigation).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/connect$`));
    await expect(page.getByRole("heading", { name: "Connect an Agent", level: 2 })).toBeVisible();
    await bindAddress(page, ADDRESS_PORT);
    await firstCopyButton(page).tap();
    const key = snippetKey(await copiedSnippetText(page));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    await makeCalls(page, key);

    const grid = activityTable(page);
    await expect(grid).toBeVisible({ timeout: 15_000 });
    await expect(grid.getByRole("row")).toHaveCount(5);
    const tool = toolHeader(page);
    await tool.tap();
    await expect(tool).toHaveAttribute("aria-sort", "ascending");
    await expectSortedByTool(page);

    await filtersButton(page).tap();
    const dialog = filtersDialog(page);
    await expect(dialog).toBeVisible();
    const field = resultFilter(page);
    await field.tap();
    await page.keyboard.type("Error");
    await expect(field).toHaveValue("Error");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expectFilteredToError(page);
  });
});
