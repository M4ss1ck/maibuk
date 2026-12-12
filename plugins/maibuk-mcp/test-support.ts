import { readFileSync } from "node:fs";
import { join } from "node:path";
import type userEvent from "@testing-library/user-event";
import { createTestHost } from "@/features/plugins/test-kit";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import type {
  PluginManifest,
  TestHost,
  TestHostOptions,
  TestEndpointAnswer,
  TestLibrary,
} from "@/features/plugins/types";
import { createPluginClient, isPluginInitMessage, type PluginMessagePort } from "@/plugin-sdk";
import { startMcp } from "./plugin";

function fixtureBook(id: string, title: string) {
  return {
    id,
    title,
    subtitle: null,
    authorName: "Author",
    genre: null,
    language: "en",
    wordCount: 100,
    targetWordCount: null,
    status: "draft" as const,
    updatedAt: 1000,
  };
}

export function makeNote(
  id: string,
  bookId: string | null,
  title = `Note ${id}`,
  content = { text: "Old body.", html: "<p>Old body.</p>" },
  updatedAt = Date.UTC(2026, 0, 1),
  tags: string[] = []
) {
  return {
    id,
    bookId,
    title,
    language: "en",
    tags,
    wordCount: 10,
    updatedAt,
    content,
  };
}

export function noteWithBody(
  id: string,
  bookId: string | null,
  title: string,
  text: string,
  tags: string[] = []
) {
  return makeNote(id, bookId, title, { text, html: `<p>${text}</p>` }, Date.UTC(2026, 0, 1), tags);
}

export function noteLibrary() {
  const books = [fixtureBook("bookalpha1", "The Book"), fixtureBook("bookbeta12", "Other Book")];
  const notes = [makeNote("notealpha1", "bookalpha1", "The Note")];
  return { books, notes };
}

export type User = ReturnType<typeof userEvent.setup>;

export async function tabTo(user: User, element: HTMLElement, max = 40): Promise<void> {
  for (let i = 0; i < max && document.activeElement !== element; i++) await user.tab();
}

export function mcpManifest(): PluginManifest {
  const result = parsePluginManifest(
    readFileSync(join(import.meta.dirname, "manifest.json"), "utf8"),
    {
      builtIn: true,
    }
  );
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

export interface ConnectOptions {
  storage?: Map<string, unknown>;
  startReason?: TestHostOptions["startReason"];
  changedFrom?: string;
  libraryUnavailable?: boolean;
  checkpointError?: string;
  library?: TestLibrary;
  initDelayMs?: number;
}

function delayedInitPort(port: PluginMessagePort, delayMs: number): PluginMessagePort {
  let handler: ((event: MessageEvent) => void) | null = null;
  return {
    get onmessage() {
      return handler;
    },
    set onmessage(next) {
      handler = next;
      port.onmessage = (event) => {
        if (!isPluginInitMessage(event.data)) {
          next?.(event);
          return;
        }
        setTimeout(() => next?.(event), delayMs);
      };
    },
    postMessage(message, transfer) {
      port.postMessage(message, transfer);
    },
  };
}

async function waitForKey(storage: Map<string, unknown>, changedFrom?: string): Promise<string> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const value = storage.get("key");
    if (typeof value === "string" && value !== "" && value !== changedFrom) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("The MCP Key was not stored");
}

export function waitForStoredKey(storage: Map<string, unknown>): Promise<string> {
  return waitForKey(storage);
}

export function startHost(options: ConnectOptions = {}): {
  host: TestHost;
  storage: Map<string, unknown>;
} {
  const storage = options.storage ?? new Map<string, unknown>();
  const host = createTestHost({
    manifest: mcpManifest(),
    ...(options.startReason !== undefined ? { startReason: options.startReason } : {}),
    storage,
    ...(options.library !== undefined ? { library: options.library } : {}),
    ...(options.checkpointError ? { checkpointError: options.checkpointError } : {}),
  });
  if (options.libraryUnavailable === true) host.setLibraryAvailable(false);
  const port =
    options.initDelayMs === undefined ? host.port : delayedInitPort(host.port, options.initDelayMs);
  startMcp(createPluginClient(port));
  return { host, storage };
}

export async function connect(options: ConnectOptions = {}): Promise<{
  host: TestHost;
  storage: Map<string, unknown>;
  key: string;
}> {
  const { host, storage } = startHost(options);
  return { host, storage, key: await waitForKey(storage, options.changedFrom) };
}

export interface McpAnswer {
  status: number;
  headers: [string, string][];
  text: string;
  json: any;
}

function parseMcpBody(text: string): any {
  const frames = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"));
  const payload =
    frames.length > 0 ? frames[frames.length - 1].slice("data:".length).trim() : text.trim();
  return payload === "" ? null : JSON.parse(payload);
}

export function answerHeader(answer: McpAnswer | TestEndpointAnswer, name: string): string | null {
  for (const [headerName, value] of answer.headers) {
    if (headerName.toLowerCase() === name) return value;
  }
  return null;
}

export async function mcpRequest(
  host: TestHost,
  key: string | null,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): Promise<McpAnswer> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...extraHeaders,
  };
  if (key !== null) headers.authorization = `Bearer ${key}`;
  const answer = await host.endpoint({
    method: "POST",
    path: "/mcp",
    headers,
    body: JSON.stringify(body),
  });
  const text = answer.text();
  return { status: answer.status, headers: answer.headers, text, json: parseMcpBody(text) };
}

export function modernHeaders(
  method: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  return { "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...extra };
}

export function modernParams(params: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...params,
    _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  };
}
