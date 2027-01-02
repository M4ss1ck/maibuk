import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { clipboardText } from "../support/clipboard";
import { setEndpointAddress } from "../support/endpoint";
import { tabTo } from "../support/keyboard";
import {
  ADDRESS_PORT,
  AGENT,
  bindAddress,
  chapterIdOf,
  copyFirstSnippet,
  firstBookId,
  firstSnippet,
  initializeBody,
  mcpRequest,
  MOVED_PORT,
  openMcpPage,
  PLUGIN_ID,
  snippetKey,
  snippetTextOf,
  snippets,
  toolText,
  toolsCallBody,
  turnOn,
} from "../support/mcp-server";
import { arrowToOption, runPaletteCommand } from "../support/palette";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

const CHAPTER = SEED_CHAPTERS[0].title;
const APPENDED = "The Agent appended this line.";

const REQUIRED_LABELS = [
  "Answer requests from apps on this computer · Required to enable this Plugin",
  "Read your Library · Required to enable this Plugin",
  "Use the clipboard · Required to enable this Plugin",
] as const;
const WRITE_LABEL = "Change your Library · Optional";
const PLUGIN_TOOLS_LABEL = "Use other Plugins' tools · Optional";

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: REQUIRED_LABELS[0], exact: true })).toBeVisible();
}

async function openPalette(page: Page): Promise<Locator> {
  await page.keyboard.press("F1");
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.use({
  library: "oneBookThreeChapters",
  plugins: [PLUGIN_ID],
  builtInPlugins: [{ id: PLUGIN_ID }],
  permissions: ["clipboard-read", "clipboard-write"],
});

test.describe("MCP Server page @wf:plugins-mcp-server @chromium-only", () => {
  test("turning it on pre-grants every permission, and a copied snippet carries the address and Key @sc:plugin.maibuk-mcp.openConnect", async ({
    page,
  }) => {
    await turnOn(page);
    await capture(page, "mcp-settings-card");

    await openPermissions(page);
    const writeGrant = page.getByRole("checkbox", { name: WRITE_LABEL, exact: true });
    await writeGrant.scrollIntoViewIfNeeded();
    await capture(page, "mcp-permissions");
    for (const label of REQUIRED_LABELS) {
      const grant = page.getByRole("checkbox", { name: label, exact: true });
      await expect(grant).toBeChecked();
      await expect(grant).toBeDisabled();
    }
    await expect(writeGrant).toBeChecked();
    await expect(writeGrant).toBeEnabled();
    const toolsGrant = page.getByRole("checkbox", { name: PLUGIN_TOOLS_LABEL, exact: true });
    await expect(toolsGrant).toBeChecked();
    await expect(toolsGrant).toBeEnabled();

    await openMcpPage(page);
    await expect(
      page.getByText(
        "The Plugin Endpoint is not available, so there is no address to connect to yet."
      )
    ).toBeVisible();
    await bindAddress(page, ADDRESS_PORT);
    await capture(page, "mcp-page-snippets");

    const snippetText = await copyFirstSnippet(page);
    const key = snippetKey(snippetText);
    expect(snippetText).toContain(`http://127.0.0.1:${ADDRESS_PORT}/plugin/${PLUGIN_ID}/mcp`);
    expect(snippetText).toContain(`claude mcp add --transport http maibuk`);
    await expect(firstSnippet(page)).toHaveText(snippetText);
    await expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  test("an Agent that connects appears in Live Connections, the indicator says connected, and the Activity log holds its call", async ({
    page,
  }) => {
    await turnOn(page);
    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);
    await expect(page.getByText("No Agents connected", { exact: true })).toBeVisible();

    const key = snippetKey(await copyFirstSnippet(page));
    const initialized = await mcpRequest(page, key, initializeBody());
    expect(initialized.status, initialized.text).toBe(200);
    expect(initialized.json.result.serverInfo.name).toBe("maibuk");

    const listed = await mcpRequest(page, key, toolsCallBody("list_books", {}));
    expect(listed.status, listed.text).toBe(200);
    expect(toolText(listed.json)).toContain(SEED_BOOK.title);

    const connections = page.getByRole("table", { name: "Live Connections" });
    await expect(connections.getByRole("cell", { name: AGENT, exact: true })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Connected: 1 Agent", { exact: true })).toBeVisible();

    const activity = page.getByRole("grid", { name: "Activity log" });
    const call = activity.getByRole("row", { name: new RegExp(AGENT) }).filter({
      has: page.getByRole("gridcell", { name: "list_books", exact: true }),
    });
    await expect(call).toHaveCount(1);
    await expect(call.getByRole("gridcell", { name: "OK", exact: true })).toBeVisible();
    await connections.scrollIntoViewIfNeeded();
    await capture(page, "mcp-page-live");
  });

  test("a write through the Endpoint changes the Library, and the open Chapter shows it", async ({
    page,
  }) => {
    await turnOn(page);
    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);
    const key = snippetKey(await copyFirstSnippet(page));

    const initialized = await mcpRequest(page, key, initializeBody());
    expect(initialized.status, initialized.text).toBe(200);

    const listed = await mcpRequest(page, key, toolsCallBody("list_books", {}));
    expect(listed.status, listed.text).toBe(200);
    const bookId = firstBookId(toolText(listed.json));

    const book = await mcpRequest(page, key, toolsCallBody("get_book", { book: bookId }));
    expect(book.status, book.text).toBe(200);
    const chapterId = chapterIdOf(toolText(book.json), CHAPTER);

    const edited = await mcpRequest(
      page,
      key,
      toolsCallBody("edit_chapter", { chapter: chapterId, append: APPENDED }, 3)
    );
    expect(edited.status, edited.text).toBe(200);
    expect(edited.json.result.isError).not.toBe(true);

    const activity = page.getByRole("grid", { name: "Activity log" });
    await expect(activity.getByRole("gridcell", { name: "edit_chapter", exact: true })).toBeVisible(
      {
        timeout: 10_000,
      }
    );
    await expect(activity.getByRole("gridcell", { name: APPENDED })).toHaveCount(0);

    const dialog = await openPalette(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(CHAPTER);
    const option = dialog.getByRole("option", { name: new RegExp(CHAPTER) }).first();
    await expect(option).toBeVisible();
    await arrowToOption(page, dialog, option);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[^/]+$/);
    const chapterText = page.getByRole("textbox", { name: `Text of ${CHAPTER}` });
    await expect(chapterText).toContainText(SEED_CHAPTERS[0].text);
    await expect(chapterText).toContainText(APPENDED);
  });

  test("a moved address raises the reconnect notice with refreshed snippets, and Done dismisses it", async ({
    page,
  }) => {
    await turnOn(page);
    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);

    const before = await copyFirstSnippet(page);
    expect(before).toContain(`:${ADDRESS_PORT}/`);

    await setEndpointAddress(page, MOVED_PORT);
    const notice = page.getByText(
      "Maibuk's address changed. Copy the refreshed snippet into each Agent to reconnect.",
      { exact: true }
    );
    await expect(notice).toBeVisible();
    await capture(page, "mcp-reconnect-notice");
    for (const text of await snippets(page).allTextContents()) {
      expect(text).toContain(`http://127.0.0.1:${MOVED_PORT}/`);
      expect(text).toContain(snippetKey(before));
    }

    const done = page.getByRole("button", { name: "Done", exact: true });
    await tabTo(page, done, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(notice).toBeHidden();
    await expect(firstSnippet(page)).toContainText(`http://127.0.0.1:${MOVED_PORT}/`);
  });

  test("the Plugin Commands make a new Key that refuses the old one, copy each Agent's snippet @sc:plugin.maibuk-mcp.newKey @sc:plugin.maibuk-mcp.copyClaudeCode @sc:plugin.maibuk-mcp.copyCodex @sc:plugin.maibuk-mcp.copyOpenCode @sc:plugin.maibuk-mcp.copyCursor", async ({
    page,
  }) => {
    await turnOn(page);
    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);

    const first = await copyFirstSnippet(page);
    const oldKey = snippetKey(first);
    expect(oldKey).toMatch(/^[0-9a-f]{64}$/);
    const firstSnippets = await snippets(page).allTextContents();

    await runPaletteCommand(page, "Make a New MCP Server Key");
    await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/connect$`));
    await expect.poll(async () => snippetKey(await snippetTextOf(page))).not.toBe(oldKey);
    const newKey = snippetKey(await snippetTextOf(page));
    expect(newKey).toMatch(/^[0-9a-f]{64}$/);
    expect(newKey).not.toBe(oldKey);
    const rotated = await snippets(page).allTextContents();
    expect(rotated).toHaveLength(firstSnippets.length);
    for (const text of rotated) {
      expect(text).not.toContain(oldKey);
      expect(text).toContain(`Bearer ${newKey}`);
    }

    const refused = await mcpRequest(page, oldKey, initializeBody(11));
    expect(refused.status).toBe(401);
    expect(refused.json.error.message).toContain("The Key is missing or old");
    expect((await mcpRequest(page, newKey, initializeBody(12))).status).toBe(200);

    const copies: { command: string; marker: string }[] = [
      {
        command: "Copy the Claude Code setup snippet",
        marker: "claude mcp add --transport http maibuk",
      },
      { command: "Copy the Codex setup snippet", marker: "[mcp_servers.maibuk]" },
      {
        command: "Copy the OpenCode setup snippet",
        marker: '"$schema": "https://opencode.ai/config.json"',
      },
      { command: "Copy the Cursor setup snippet", marker: '"mcpServers"' },
    ];
    for (const { command, marker } of copies) {
      await runPaletteCommand(page, command);
      let text = "";
      await expect
        .poll(
          async () => {
            text = await clipboardText(page);
            return text;
          },
          { timeout: 10_000 }
        )
        .toContain(marker);
      expect(text).toContain(marker);
      expect(text).toContain(`http://127.0.0.1:${ADDRESS_PORT}/plugin/${PLUGIN_ID}/mcp`);
      expect(text).toContain(`Bearer ${newKey}`);
      expect(text).not.toContain(oldKey);
    }
  });
});
