import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { isClipboardWriteRace, readClipboard } from "../support/clipboard";
import { dispatchEndpoint, setEndpointAddress } from "../support/endpoint";
import { expectFocusWithin, isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { arrowToOption, runPaletteCommand } from "../support/palette";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "MCP Server";
const PLUGIN_ID = "maibuk-mcp";
const ADDRESS_PORT = 41000;
const MOVED_PORT = 41234;
const MCP_PATH = `/plugin/${PLUGIN_ID}/mcp`;
const CHAPTER = SEED_CHAPTERS[0].title;
const AGENT = "Claude Code";
const APPENDED = "The Agent appended this line.";

const DESCRIPTION =
  "Let outside AI tools read and change the Library through the Model Context Protocol.";

const REQUIRED_LABELS = [
  "Answer requests from apps on this computer · Required to enable this Plugin",
  "Read your Library · Required to enable this Plugin",
  "Use the clipboard · Required to enable this Plugin",
] as const;
const WRITE_LABEL = "Change your Library · Optional";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${PLUGIN_NAME}`, exact: true });
const cardTrigger = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) });
const snippets = (page: Page) => page.getByRole("code");
const firstSnippet = (page: Page) => snippets(page).first();

async function openPluginsSection(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tree = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
  const pluginsEntry = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
  await expect(tree).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if (await isFocusWithin(tree)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expectFocusWithin(tree);
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function turnOn(page: Page): Promise<void> {
  await openPluginsSection(page);
  const trigger = cardTrigger(page);
  await expect(trigger).toBeVisible();
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(page.getByText(DESCRIPTION)).toBeVisible();
  const toggle = enableSwitch(page);
  await tabTo(page, toggle, { max: 12 });
  await page.keyboard.press("Space");
  await expect(toggle).toBeChecked();
  await expect(page.getByRole("dialog", { name: "Review access" })).toHaveCount(0);
  await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 20_000 });
}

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

async function openMcpPage(page: Page): Promise<void> {
  await runPaletteCommand(page, "Open MCP Server");
  await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/connect$`));
  await expect(page.getByRole("heading", { name: PLUGIN_NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connect an Agent", level: 2 })).toBeVisible();
}

async function bindAddress(page: Page, port: number): Promise<void> {
  await setEndpointAddress(page, port);
  await expect(snippets(page)).toHaveCount(4);
  await expect(snippets(page).first()).toContainText(`http://127.0.0.1:${port}/`);
}

async function copyFirstSnippet(page: Page): Promise<string> {
  const copy = page.getByRole("button", { name: "Copy", exact: true }).first();
  await tabTo(page, copy, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
  await expect.poll(async () => clipboardText(page), { timeout: 10_000 }).not.toBe("");
  return clipboardText(page);
}

async function clipboardText(page: Page): Promise<string> {
  try {
    return (await readClipboard(page)).text;
  } catch (error) {
    if (isClipboardWriteRace(error)) return "";
    throw error;
  }
}

function snippetKey(snippetText: string): string | null {
  return /Bearer ([0-9a-f]{64})/.exec(snippetText)?.[1] ?? null;
}

async function snippetTextOf(page: Page): Promise<string> {
  return (await firstSnippet(page).textContent()) ?? "";
}

async function mcpRequest(
  page: Page,
  key: string | null,
  body: unknown
): Promise<{ status: number; json: any; text: string }> {
  const headers: [string, string][] = [
    ["content-type", "application/json"],
    ["accept", "application/json, text/event-stream"],
  ];
  if (key !== null) headers.push(["authorization", `Bearer ${key}`]);
  const answer = await dispatchEndpoint(page, PLUGIN_ID, MCP_PATH, "POST", {
    headers,
    body: JSON.stringify(body),
  });
  const frames = answer.text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"));
  const payload =
    frames.length > 0 ? frames[frames.length - 1].slice("data:".length).trim() : answer.text.trim();
  let json: any = null;
  try {
    json = payload === "" ? null : JSON.parse(payload);
  } catch {
    json = null;
  }
  return { status: answer.status, json, text: answer.text };
}

function initializeBody(id = 1): unknown {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: AGENT, version: "1.0.0" },
    },
  };
}

function toolsCallBody(name: string, args: unknown, id = 2): unknown {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
}

function toolText(json: any): string {
  const content = json?.result?.content;
  if (!Array.isArray(content)) throw new Error(`no tool content in ${JSON.stringify(json)}`);
  return content.map((item: { text?: string }) => item.text ?? "").join("");
}

function firstBookId(listText: string): string {
  const match = /^(\S+)\s{2}/m.exec(listText);
  if (match === null) throw new Error(`no Book id in ${listText}`);
  return match[1];
}

function chapterIdOf(bookText: string, title: string): string {
  const pattern = new RegExp(`^\\d+\\.\\s+(\\S+)\\s{2}${title}\\b`, "m");
  const match = pattern.exec(bookText);
  if (match === null) throw new Error(`no ${title} id in ${bookText}`);
  return match[1];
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
    for (const label of REQUIRED_LABELS) {
      const grant = page.getByRole("checkbox", { name: label, exact: true });
      await expect(grant).toBeChecked();
      await expect(grant).toBeDisabled();
    }
    const writeGrant = page.getByRole("checkbox", { name: WRITE_LABEL, exact: true });
    await expect(writeGrant).toBeChecked();
    await expect(writeGrant).toBeEnabled();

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

    const activity = page.getByRole("table", { name: "Activity log" });
    const call = activity.getByRole("row", { name: new RegExp(AGENT) }).filter({
      has: page.getByRole("cell", { name: "list_books", exact: true }),
    });
    await expect(call).toHaveCount(1);
    await expect(call.getByRole("cell", { name: "OK", exact: true })).toBeVisible();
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

    const activity = page.getByRole("table", { name: "Activity log" });
    await expect(activity.getByRole("cell", { name: "edit_chapter", exact: true })).toBeVisible({
      timeout: 10_000,
    });
    await expect(activity.getByRole("cell", { name: APPENDED })).toHaveCount(0);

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
      await expect.poll(async () => clipboardText(page), { timeout: 10_000 }).toContain(marker);
      const text = await clipboardText(page);
      expect(text).toContain(marker);
      expect(text).toContain(`http://127.0.0.1:${ADDRESS_PORT}/plugin/${PLUGIN_ID}/mcp`);
      expect(text).toContain(`Bearer ${newKey}`);
      expect(text).not.toContain(oldKey);
    }
  });
});
