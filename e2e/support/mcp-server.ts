import { expect, type Page } from "@playwright/test";
import { clipboardText } from "./clipboard";
import { dispatchEndpoint, setEndpointAddress } from "./endpoint";
import { expectFocusWithin, isFocusWithin, pressUntilFocused, tabTo } from "./keyboard";
import { runPaletteCommand } from "./palette";

export const PLUGIN_NAME = "MCP Server";
export const PLUGIN_ID = "maibuk-mcp";
export const ADDRESS_PORT = 41000;
export const MOVED_PORT = 41234;
export const MCP_PATH = `/plugin/${PLUGIN_ID}/mcp`;
export const AGENT = "Claude Code";

export const DESCRIPTION =
  "Let outside AI tools read and change the Library through the Model Context Protocol.";

export const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
export const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
export const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${PLUGIN_NAME}`, exact: true });
export const cardTrigger = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) });
export const snippets = (page: Page) => page.getByRole("code");
export const firstSnippet = (page: Page) => snippets(page).first();
export const firstCopyButton = (page: Page) =>
  page.getByRole("button", { name: "Copy", exact: true }).first();

export async function openPluginsSection(page: Page): Promise<void> {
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

export async function turnOn(page: Page): Promise<void> {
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

export async function openMcpPage(page: Page): Promise<void> {
  await runPaletteCommand(page, "Open MCP Server");
  await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/connect$`));
  await expect(page.getByRole("heading", { name: PLUGIN_NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connect an Agent", level: 2 })).toBeVisible();
}

export async function bindAddress(page: Page, port: number): Promise<void> {
  await setEndpointAddress(page, port);
  await expect(snippets(page)).toHaveCount(4);
  await expect(snippets(page).first()).toContainText(`http://127.0.0.1:${port}/`);
}

export async function copiedSnippetText(page: Page): Promise<string> {
  await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
  let copied = "";
  await expect
    .poll(
      async () => {
        copied = await clipboardText(page);
        return copied;
      },
      { timeout: 10_000 }
    )
    .not.toBe("");
  return copied;
}

export async function copyFirstSnippet(page: Page): Promise<string> {
  const copy = firstCopyButton(page);
  await tabTo(page, copy, { max: 60 });
  await page.keyboard.press("Enter");
  return copiedSnippetText(page);
}

export function snippetKey(snippetText: string): string | null {
  return /Bearer ([0-9a-f]{64})/.exec(snippetText)?.[1] ?? null;
}

export async function snippetTextOf(page: Page): Promise<string> {
  return (await firstSnippet(page).textContent()) ?? "";
}

export async function mcpRequest(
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

export function initializeBody(id = 1): unknown {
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

export function directCallBody(name: string, args: unknown, id = 2): unknown {
  return {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  };
}

export function toolsCallBody(name: string, input: unknown, id = 2): unknown {
  return directCallBody("call_tool", { name, input }, id);
}

export function toolText(json: any): string {
  const content = json?.result?.content;
  if (!Array.isArray(content)) throw new Error(`no tool content in ${JSON.stringify(json)}`);
  return content.map((item: { text?: string }) => item.text ?? "").join("");
}

export function firstBookId(listText: string): string {
  const match = /^(\S+)\s{2}/m.exec(listText);
  if (match === null) throw new Error(`no Book id in ${listText}`);
  return match[1];
}

export function chapterIdOf(bookText: string, title: string): string {
  const pattern = new RegExp(`^\\d+\\.\\s+(\\S+)\\s{2}${title}\\b`, "m");
  const match = pattern.exec(bookText);
  if (match === null) throw new Error(`no ${title} id in ${bookText}`);
  return match[1];
}
