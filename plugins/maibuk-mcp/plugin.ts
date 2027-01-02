import type { ComponentType } from "react";
import {
  CLIENT_INFO_META_KEY,
  createMcpHandler,
  type McpHttpHandler,
  type McpRequestContext,
} from "@modelcontextprotocol/server";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  type HostRequestHandler,
  type PluginClient,
  type PluginEndpointAnswer,
  type PluginEndpointRequest,
} from "@/plugin-sdk";
import { recordActivity, startActivityLog, type ActivityRecorder } from "./activity";
import { isLibraryUnavailable, LIBRARY_UNAVAILABLE_TEXT } from "./books";
import type { WriteGuard } from "./edits";
import { errorResult, isWritePermissionDenied, readOnlyResult } from "./library";
import { publishConnections, type ConnectionRecord } from "./live";
import { CONNECT_PAGE_ID, createConnectPage, createConnectStore } from "./page";
import { buildMcpServer } from "./server";
import { mcpUrl, snippet, type SnippetKind } from "./snippets";

const KEY_STORAGE_KEY = "key";

const CONNECTIONS_STORAGE_KEY = "connections";

export const CONNECTION_IDLE_MS = 600_000;

export const CONNECTION_WRITE_MS = 60_000;

const MCP_PATH = "/plugin/maibuk-mcp/mcp";

export const OPEN_CONNECT = "openConnect";
export const NEW_KEY = "newKey";
export const COPY_CLAUDE_CODE = "copyClaudeCode";
export const COPY_CODEX = "copyCodex";
export const COPY_OPEN_CODE = "copyOpenCode";
export const COPY_CURSOR = "copyCursor";

export const COPY_COMMAND_SNIPPETS: Readonly<Record<string, SnippetKind>> = {
  [COPY_CLAUDE_CODE]: "claudeCode",
  [COPY_CODEX]: "codex",
  [COPY_OPEN_CODE]: "openCode",
  [COPY_CURSOR]: "cursor",
};

export type McpServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

const CALLER_HEADER = "x-maibuk-caller";

const KEY_REFUSED_MESSAGE =
  "The Key is missing or old; copy the setup snippet from the MCP Server page again.";

function makeKey(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function storeFreshKey(client: PluginClient): Promise<string | null> {
  const fresh = makeKey();
  try {
    await client.storage.set({ key: KEY_STORAGE_KEY, value: fresh });
  } catch (error) {
    if (!isLibraryUnavailable(error)) throw error;
    return null;
  }
  return fresh;
}

async function ensureKey(client: PluginClient): Promise<string | null> {
  await client.activated;
  let stored: unknown;
  try {
    stored = await client.storage.get({ key: KEY_STORAGE_KEY });
  } catch (error) {
    if (!isLibraryUnavailable(error)) throw error;
    return null;
  }
  if (client.activation?.startReason === "enable" || typeof stored !== "string" || stored === "") {
    return storeFreshKey(client);
  }
  return stored;
}

function bearerKey(request: PluginEndpointRequest): string | null {
  for (const [name, value] of request.headers) {
    if (name.toLowerCase() !== "authorization") continue;
    const prefix = "Bearer ";
    if (!value.startsWith(prefix)) return null;
    return value.slice(prefix.length);
  }
  return null;
}

function keysMatch(candidate: string | null, stored: string): boolean {
  if (candidate === null || candidate.length !== stored.length) return false;
  let difference = 0;
  for (let index = 0; index < stored.length; index += 1) {
    difference |= candidate.charCodeAt(index) ^ stored.charCodeAt(index);
  }
  return difference === 0;
}

function keyRefusal(): PluginEndpointAnswer {
  return {
    status: 401,
    headers: { "WWW-Authenticate": "Bearer", "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32001, message: KEY_REFUSED_MESSAGE },
    }),
  };
}

function tutorialRefusal(): PluginEndpointAnswer {
  return {
    status: 503,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32603, message: LIBRARY_UNAVAILABLE_TEXT },
    }),
  };
}

function toWebRequest(request: PluginEndpointRequest, caller: string | null): Request {
  const headers = new Headers();
  for (const [name, value] of request.headers) headers.append(name, value);
  headers.delete(CALLER_HEADER);
  if (caller !== null) headers.set(CALLER_HEADER, caller);
  const init: RequestInit = { method: request.method, headers };
  if (request.method !== "GET" && request.method !== "HEAD" && request.body.length > 0) {
    init.body = request.text();
  }
  return new Request(`http://127.0.0.1${request.path}`, init);
}

function fromWebResponse(response: Response): PluginEndpointAnswer {
  const headers: [string, string][] = [];
  response.headers.forEach((value, name) => {
    headers.push([name, value]);
  });
  if (response.body === null) return { status: response.status, headers };
  return { status: response.status, headers, body: streamBody(response.body) };
}

async function* streamBody(body: ReadableStream<Uint8Array>): AsyncIterable<Uint8Array> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

interface Connection extends ConnectionRecord {
  writtenAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Caller {
  name: string | null;
  initialize: boolean;
  legacy: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function reportedName(value: unknown): string | null {
  if (!isRecord(value) || typeof value.name !== "string") return null;
  const name = value.name.trim();
  return name === "" ? null : name;
}

function readCaller(body: string): Caller | null {
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(message)) return null;
  const params = isRecord(message.params) ? message.params : {};
  const meta = isRecord(params._meta) ? params._meta : null;
  const name =
    reportedName(params.clientInfo) ??
    (meta === null ? null : reportedName(meta[CLIENT_INFO_META_KEY]));
  return { name, initialize: message.method === "initialize", legacy: meta === null };
}

function createConnections(client: PluginClient): {
  count: (caller: Caller | null) => void;
  resolve: (caller: Caller | null) => string | null;
  needsCheckpoint: (name: string | null, bookId: string) => boolean;
  markCheckpointed: (name: string | null, bookId: string) => void;
  endAll: () => void;
} {
  const live = new Map<string, Connection>();
  let borrowed: string | null = null;
  const checkpointed = new Map<string, Set<string>>();
  const anonymousCheckpointed = new Set<string>();
  let anonymousTimer: ReturnType<typeof setTimeout> | null = null;
  let writes: Promise<unknown> = Promise.resolve();

  function records(): ConnectionRecord[] {
    return [...live.values()]
      .map(({ name, startedAt, lastActivityAt }) => ({ name, startedAt, lastActivityAt }))
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  }

  function write(): void {
    const value = records();
    publishConnections(value);
    for (const connection of live.values()) connection.writtenAt = connection.lastActivityAt;
    writes = writes
      .then(() => client.storage.set({ key: CONNECTIONS_STORAGE_KEY, value }))
      .catch(() => {});
  }

  function end(name: string): void {
    const connection = live.get(name);
    if (connection === undefined) return;
    if (connection.timer !== null) clearTimeout(connection.timer);
    live.delete(name);
    checkpointed.delete(name);
    if (borrowed === name) borrowed = null;
    write();
  }

  function arm(connection: Connection): void {
    if (connection.timer !== null) clearTimeout(connection.timer);
    connection.timer = setTimeout(() => end(connection.name), CONNECTION_IDLE_MS);
  }

  function endAll(): void {
    for (const connection of live.values()) {
      if (connection.timer !== null) clearTimeout(connection.timer);
    }
    live.clear();
    checkpointed.clear();
    borrowed = null;
    write();
  }

  function armAnonymous(): void {
    if (anonymousTimer !== null) clearTimeout(anonymousTimer);
    anonymousTimer = setTimeout(() => {
      anonymousTimer = null;
      anonymousCheckpointed.clear();
    }, CONNECTION_IDLE_MS);
  }

  function touch(name: string): void {
    const now = Date.now();
    const connection = live.get(name);
    if (connection === undefined) {
      const started: Connection = {
        name,
        startedAt: now,
        lastActivityAt: now,
        writtenAt: now,
        timer: null,
      };
      live.set(name, started);
      arm(started);
      write();
      return;
    }
    connection.lastActivityAt = now;
    arm(connection);
    if (now - connection.writtenAt >= CONNECTION_WRITE_MS) write();
    else publishConnections(records());
  }

  write();

  function resolve(caller: Caller | null): string | null {
    if (caller === null) return null;
    return (
      caller.name ?? (caller.legacy && borrowed !== null && live.has(borrowed) ? borrowed : null)
    );
  }

  return {
    resolve,
    endAll,
    count(caller: Caller | null): void {
      if (caller === null) return;
      const name = resolve(caller);
      if (name === null) {
        armAnonymous();
        return;
      }
      if (caller.initialize) borrowed = name;
      touch(name);
    },
    needsCheckpoint(name: string | null, bookId: string): boolean {
      if (name === null) return !anonymousCheckpointed.has(bookId);
      return !checkpointed.get(name)?.has(bookId);
    },
    markCheckpointed(name: string | null, bookId: string): void {
      if (name === null) {
        anonymousCheckpointed.add(bookId);
        return;
      }
      if (!live.has(name)) return;
      const books = checkpointed.get(name);
      if (books === undefined) checkpointed.set(name, new Set([bookId]));
      else books.add(bookId);
    },
  };
}

export function startMcp(client: PluginClient, serve?: McpServe): void {
  const connections = createConnections(client);
  const connect = createConnectStore();

  function writeGuardFor(caller: string | null): WriteGuard {
    const agentName = caller ?? "an Agent";
    return {
      async ensureCheckpoint(bookId: string) {
        if (!connections.needsCheckpoint(caller, bookId)) return null;
        try {
          await client.library.books.checkpoint({ bookId, label: `Before ${agentName} edits` });
        } catch (error) {
          if (isLibraryUnavailable(error)) throw error;
          if (isWritePermissionDenied(error)) return readOnlyResult();
          return errorResult(
            "Could not take a Checkpoint of the Book before writing, so nothing changed; try again."
          );
        }
        connections.markCheckpointed(caller, bookId);
        return null;
      },
    };
  }

  function callerOf(context: McpRequestContext): string | null {
    const name = context.requestInfo?.headers.get(CALLER_HEADER)?.trim();
    return name === undefined || name === "" ? null : name;
  }

  function recorderFor(agent: string | null): ActivityRecorder {
    return (call) => {
      recordActivity({ at: Date.now(), agent, ...call });
    };
  }

  let canWrite: boolean | null = null;
  let lastPermissions: readonly string[] | null = null;

  const handler: McpHttpHandler = createMcpHandler(
    (context) => {
      const caller = callerOf(context);
      return buildMcpServer(client, writeGuardFor(caller), recorderFor(caller), canWrite ?? false);
    },
    {
      legacy: "stateless",
    }
  );

  function samePermissions(left: readonly string[], right: readonly string[]): boolean {
    return left.length === right.length && left.every((permission) => right.includes(permission));
  }

  void client
    .on("permissions.changed", (payload) => {
      const next = [...payload.permissions];
      const first = canWrite === null;
      const changed = lastPermissions === null || !samePermissions(lastPermissions, next);
      lastPermissions = next;
      canWrite = next.includes("library:write");
      if (next.includes("plugin-tools")) followPluginTools();
      if (!first && changed) handler.notify.toolsChanged();
    })
    .catch(() => {});
  let followingTools = false;

  function followPluginTools(): void {
    if (followingTools) return;
    followingTools = true;
    client
      .on("tools.changed", () => handler.notify.toolsChanged())
      .catch(() => {
        followingTools = false;
      });
  }

  let libraryAvailable = true;
  void client
    .on("library.availabilityChanged", (payload) => {
      libraryAvailable = payload.available;
    })
    .catch(() => {});
  const ready = Promise.all([ensureKey(client), startActivityLog(client, CONNECTION_WRITE_MS)]);
  void ready
    .then(([key]) => {
      if (key !== null) connect.setKey(key);
      else connect.setKeyUnavailable();
    })
    .catch(() => {
      connect.setKeyUnavailable();
    });

  void client.endpoint
    .address()
    .then(({ url }) => connect.setAddress(url))
    .catch(() => {});
  void client.on("endpoint.addressChanged", ({ url }) => connect.setAddress(url)).catch(() => {});

  async function makeNewKey(): Promise<void> {
    const fresh = await storeFreshKey(client);
    if (fresh === null) return;
    connections.endAll();
    connect.setKey(fresh);
  }

  async function copyCurrentSnippet(kind: SnippetKind): Promise<void> {
    let { address, key } = connect.get();
    if (address === null) {
      try {
        address = (await client.endpoint.address()).url;
      } catch {
        return;
      }
    }
    if (key === null) {
      try {
        const stored = await client.storage.get({ key: KEY_STORAGE_KEY });
        if (typeof stored === "string" && stored !== "") key = stored;
      } catch {
        return;
      }
    }
    if (address === null || key === null) return;
    await client.clipboard.writeText({ text: snippet(kind, { url: mcpUrl(address), key }) });
  }

  async function runCommand(params: unknown): Promise<null> {
    const { id } = (params ?? {}) as { id?: string };
    if (id === OPEN_CONNECT) {
      await client.navigation.openPage({ pageId: CONNECT_PAGE_ID });
      return null;
    }
    if (id === NEW_KEY) {
      await makeNewKey();
      await client.navigation.openPage({ pageId: CONNECT_PAGE_ID });
      return null;
    }
    const kind = id === undefined ? undefined : COPY_COMMAND_SNIPPETS[id];
    if (kind !== undefined) await copyCurrentSnippet(kind);
    return null;
  }

  function handleHostRequest(method: string, params: unknown): unknown {
    if (method === "health.check") return "pong";
    if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(params);
    throw new Error(`No handler for ${method}`);
  }

  if (serve === undefined) {
    client.onHostRequest(handleHostRequest);
  } else {
    serve(client, {
      pages: {
        [CONNECT_PAGE_ID]: createConnectPage(client, connect, {
          makeNewKey,
          copy: copyCurrentSnippet,
        }),
      },
      onHostRequest: handleHostRequest,
    });
  }

  client.onEndpointRequest(async (request: PluginEndpointRequest) => {
    await ready;
    const pathname = request.path.split("?", 1)[0];
    if (pathname !== MCP_PATH) {
      return { status: 404, headers: { "content-type": "text/plain" }, body: "Not found" };
    }
    const body = request.text();
    let stored: unknown;
    try {
      stored = await client.storage.get({ key: KEY_STORAGE_KEY });
      libraryAvailable = true;
    } catch (error) {
      if (!isLibraryUnavailable(error)) throw error;
      libraryAvailable = false;
      return tutorialRefusal();
    }
    if (typeof stored !== "string" || stored === "") {
      await makeNewKey();
      return keyRefusal();
    }
    connect.setKey(stored);
    if (!keysMatch(bearerKey(request), stored)) {
      return keyRefusal();
    }
    if (!libraryAvailable) {
      return tutorialRefusal();
    }
    const caller = readCaller(body);
    connections.count(caller);
    if (canWrite === null) {
      try {
        const granted = await client.permissions.granted();
        lastPermissions = [...granted.permissions];
        canWrite = granted.permissions.includes("library:write");
      } catch {
        canWrite = false;
      }
    }
    return fromWebResponse(await handler.fetch(toWebRequest(request, connections.resolve(caller))));
  });
}
