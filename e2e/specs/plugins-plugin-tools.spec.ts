import type { Page } from "@playwright/test";
import { tabTo } from "../support/keyboard";
import {
  ADDRESS_PORT,
  AGENT,
  bindAddress,
  directCallBody,
  initializeBody,
  mcpRequest,
  openMcpPage,
  PLUGIN_ID,
  snippetKey,
  snippetTextOf,
  toolText,
  toolsCallBody,
  turnOn,
} from "../support/mcp-server";
import {
  READER_DOCUMENT_TITLE,
  READER_HIGHLIGHT_NOTE,
  READER_HIGHLIGHT_PASSAGES,
  SEED_BOOK,
} from "../support/seed/names";
import type { BuiltInPluginSeed } from "../support/storage";
import { expect, test } from "../support/test";

const READER_ID = "maibuk-reader";
const LIST_DOCUMENTS = `plugin.${READER_ID}.listDocuments`;
const READ_HIGHLIGHTS = `plugin.${READER_ID}.readHighlights`;
const PLUGIN_TOOLS_LABEL = "Use other Plugins' tools · Optional";
const NOT_ALLOWED = "The author has not allowed the MCP Server to use other Plugins' tools.";

const BUILT_IN_PLUGINS = new Set<BuiltInPluginSeed>([{ id: PLUGIN_ID }, { id: READER_ID }]);

test.use({
  library: "readerHighlights",
  plugins: [PLUGIN_ID, READER_ID],
  builtInPlugins: BUILT_IN_PLUGINS,
  pluginApprovals: [
    {
      pluginId: READER_ID,
      granted: ["files:pick", "clipboard", "library:write", "files:save"],
    },
  ],
});

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: PLUGIN_TOOLS_LABEL, exact: true })).toBeVisible();
}

function pluginWorkers(page: Page): number {
  return page.workers().filter((worker) => worker.url().startsWith("blob:")).length;
}

test.describe("Plugin Tools @wf:plugins-plugin-tools @sandbox", () => {
  test("an outside Agent reads Reader's Highlights while Reader is not running", async ({
    page,
  }) => {
    await turnOn(page);
    await page.goto(`/plugin/${PLUGIN_ID}/connect`);
    await expect(page.getByRole("heading", { name: "MCP Server", level: 1 })).toBeVisible();
    await bindAddress(page, ADDRESS_PORT);
    const key = snippetKey(await snippetTextOf(page));
    expect(key).toMatch(/^[0-9a-f]{64}$/);

    const running = pluginWorkers(page);
    const initialized = await mcpRequest(page, key, initializeBody());
    expect(initialized.status, initialized.text).toBe(200);

    const tools = await mcpRequest(page, key, directCallBody("list_tools", {}));
    expect(tools.status, tools.text).toBe(200);
    expect(toolText(tools.json)).toContain(READ_HIGHLIGHTS);
    expect(toolText(tools.json)).toContain(LIST_DOCUMENTS);
    expect(pluginWorkers(page), "listing tools starts no Plugin").toBe(running);

    const described = await mcpRequest(
      page,
      key,
      directCallBody("get_tool", { names: [READ_HIGHLIGHTS] }, 3)
    );
    expect(described.status, described.text).toBe(200);
    expect(toolText(described.json)).toContain('"document"');

    const listed = await mcpRequest(page, key, toolsCallBody(LIST_DOCUMENTS, {}));
    expect(listed.status, listed.text).toBe(200);
    const listing = toolText(listed.json);
    expect(listing).toContain(READER_DOCUMENT_TITLE);
    const documentId = /^(\S+) \| Harbor Notes/m.exec(listing)?.[1];
    expect(documentId, listing).toBeTruthy();
    await expect
      .poll(() => pluginWorkers(page), { message: "the first call starts Reader" })
      .toBe(running + 1);

    const read = await mcpRequest(
      page,
      key,
      toolsCallBody(READ_HIGHLIGHTS, { document: documentId }, 4)
    );
    expect(read.status, read.text).toBe(200);
    const answer = toolText(read.json);
    for (const passage of READER_HIGHLIGHT_PASSAGES) expect(answer).toContain(passage);
    expect(answer).toContain(READER_HIGHLIGHT_NOTE);

    const activity = page.getByRole("grid", { name: "Activity log" });
    const call = activity.getByRole("row", { name: new RegExp(AGENT) }).filter({
      has: page.getByRole("gridcell", { name: READ_HIGHLIGHTS, exact: true }),
    });
    await expect(call).toHaveCount(1);
    await expect(call.getByRole("gridcell", { name: "OK", exact: true })).toBeVisible();
  });

  test("turning off Use other Plugins' tools keeps the MCP Server running and hides Reader's tools", async ({
    page,
  }) => {
    await turnOn(page);
    await openPermissions(page);
    const grant = page.getByRole("checkbox", { name: PLUGIN_TOOLS_LABEL, exact: true });
    await expect(grant).toBeChecked();
    await tabTo(page, grant, { max: 40 });
    await page.keyboard.press("Space");
    await expect(grant).not.toBeChecked();

    await openMcpPage(page);
    await bindAddress(page, ADDRESS_PORT);
    const key = snippetKey(await snippetTextOf(page));

    const initialized = await mcpRequest(page, key, initializeBody());
    expect(initialized.status, initialized.text).toBe(200);

    const books = await mcpRequest(page, key, toolsCallBody("list_books", {}));
    expect(books.status, books.text).toBe(200);
    expect(toolText(books.json)).toContain(SEED_BOOK.title);

    const tools = await mcpRequest(page, key, directCallBody("list_tools", {}));
    expect(tools.status, tools.text).toBe(200);
    expect(toolText(tools.json)).not.toContain(READ_HIGHLIGHTS);
    expect(toolText(tools.json)).toContain(NOT_ALLOWED);
  });
});
