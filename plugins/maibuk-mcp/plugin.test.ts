// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { PLUGIN_COMMAND_RUN_REQUEST } from "@/plugin-sdk/protocol";
import { activityEntries } from "./activity";
import { installRandomUuid } from "./crypto-shim";
import { CONNECTION_WRITE_MS } from "./plugin";
import {
  answerHeader,
  connect,
  mcpRequest,
  modernHeaders,
  modernParams,
  startHost,
  type McpAnswer,
} from "./test-support";

function initializeBody(id: unknown = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "mcp-test", version: "0.0.0" },
    },
  };
}

function initializeFrom(name: string, id: unknown = 1) {
  const body = initializeBody(id);
  body.params.clientInfo.name = name;
  return body;
}

function toolsListBody(id: unknown = 2) {
  return { jsonrpc: "2.0", id, method: "tools/list", params: {} };
}

function discoverBody(id: unknown = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "server/discover",
    params: modernParams(),
  };
}

function discoverFrom(name: string, id: unknown = 1) {
  const body = discoverBody(id);
  (body.params._meta as Record<string, unknown>)["io.modelcontextprotocol/clientInfo"] = {
    name,
    version: "1.0.0",
  };
  return body;
}

function gateOf(answer: McpAnswer) {
  return answer.json.result.tools.map((tool: any) => ({
    name: tool.name,
    annotations: tool.annotations,
  }));
}

describe("MCP Server protocol", () => {
  it("answers the legacy initialize handshake with the server name and short Library instructions", async () => {
    const { host, key } = await connect();
    try {
      const answer = await mcpRequest(host, key, initializeBody());
      expect(answer.status).toBe(200);
      expect(answer.json.result.serverInfo.name).toBe("maibuk");
      const instructions = answer.json.result.instructions as string;
      expect(instructions.length).toBeLessThan(500);
      expect(instructions).toContain("Library");
      expect(instructions).toContain("Book");
    } finally {
      await host.stop();
    }
  });

  it("answers tools/list after the legacy handshake", async () => {
    const { host, key } = await connect();
    try {
      await mcpRequest(host, key, initializeBody());
      const notified = await host.endpoint({
        method: "POST",
        path: "/mcp",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      });
      expect(notified.status).toBe(202);
      const answer = await mcpRequest(host, key, toolsListBody());
      expect(answer.status).toBe(200);
      expect(answer.json.result.tools.map((tool: any) => tool.name)).toEqual([
        "list_books",
        "get_book",
        "read_chapter",
        "list_notes",
        "read_note",
        "read_canvas",
        "search_library",
        "edit_chapter",
        "write_chapter",
        "manage_chapter",
        "update_book",
        "edit_note",
        "write_note",
        "delete_note",
        "edit_canvas",
        "create_canvas",
        "rename_canvas",
        "delete_canvas",
      ]);
    } finally {
      await host.stop();
    }
  });

  it("answers a modern server/discover request with versions, short Library instructions, and cache hints", async () => {
    const { host, key } = await connect();
    try {
      const answer = await mcpRequest(host, key, discoverBody(), modernHeaders("server/discover"));
      expect(answer.status).toBe(200);
      expect(answer.json.result.supportedVersions).toContain("2026-07-28");
      const instructions = answer.json.result.instructions as string;
      expect(instructions.length).toBeLessThan(500);
      expect(instructions).toContain("Library");
      expect(instructions).toContain("Book");
      expect(answer.json.result.ttlMs).toBe(0);
      expect(answer.json.result.cacheScope).toBe("private");
    } finally {
      await host.stop();
    }
  });

  it("carries cache hints on a modern tools/list result", async () => {
    const { host, key } = await connect();
    try {
      const answer = await mcpRequest(
        host,
        key,
        { jsonrpc: "2.0", id: 3, method: "tools/list", params: modernParams() },
        modernHeaders("tools/list")
      );
      expect(answer.status).toBe(200);
      expect(answer.json.result.ttlMs).toBe(0);
      expect(answer.json.result.cacheScope).toBe("private");
    } finally {
      await host.stop();
    }
  });

  it("advertises the tools in order with their annotations and without output schemas", async () => {
    const { host, key } = await connect();
    try {
      const answer = await mcpRequest(host, key, toolsListBody());
      expect(answer.status).toBe(200);
      for (const tool of answer.json.result.tools) {
        expect(tool.outputSchema).toBeUndefined();
      }
      expect(gateOf(answer)).toMatchInlineSnapshot(`
        [
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "list_books",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "get_book",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_chapter",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "list_notes",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_note",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_canvas",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "search_library",
          },
          {
            "annotations": {
              "destructiveHint": false,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "edit_chapter",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "write_chapter",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "manage_chapter",
          },
          {
            "annotations": {
              "destructiveHint": false,
              "idempotentHint": true,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "update_book",
          },
          {
            "annotations": {
              "destructiveHint": false,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "edit_note",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "write_note",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "delete_note",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "edit_canvas",
          },
          {
            "annotations": {
              "destructiveHint": false,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "create_canvas",
          },
          {
            "annotations": {
              "destructiveHint": false,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "rename_canvas",
          },
          {
            "annotations": {
              "destructiveHint": true,
              "idempotentHint": false,
              "openWorldHint": false,
              "readOnlyHint": false,
            },
            "name": "delete_canvas",
          },
        ]
      `);

      host.setGranted(["serve", "library:read"]);
      let readonly: McpAnswer | undefined;
      await vi.waitFor(async () => {
        readonly = await mcpRequest(host, key, toolsListBody(3));
        expect(readonly.json.result.tools.map((tool: any) => tool.name)).toEqual([
          "list_books",
          "get_book",
          "read_chapter",
          "list_notes",
          "read_note",
          "read_canvas",
          "search_library",
        ]);
      });
      if (readonly === undefined) throw new Error("The read-only tools/list never arrived");
      for (const tool of readonly.json.result.tools) {
        expect(tool.outputSchema).toBeUndefined();
      }
      expect(gateOf(readonly)).toMatchInlineSnapshot(`
        [
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "list_books",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "get_book",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_chapter",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "list_notes",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_note",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "read_canvas",
          },
          {
            "annotations": {
              "readOnlyHint": true,
            },
            "name": "search_library",
          },
        ]
      `);
    } finally {
      await host.stop();
    }
  });

  it("answers 404 off the /mcp path", async () => {
    const { host, key } = await connect();
    try {
      const answer = await host.endpoint({
        method: "GET",
        path: "/nope",
        headers: { authorization: `Bearer ${key}` },
      });
      expect(answer.status).toBe(404);
    } finally {
      await host.stop();
    }
  });
});

describe("MCP Server Key", () => {
  it("makes a 64-character hex Key when turned on", async () => {
    const { host, key } = await connect();
    try {
      expect(key).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      await host.stop();
    }
  });

  it("refuses a missing Key with a 401 challenge", async () => {
    const { host } = await connect();
    try {
      const answer = await mcpRequest(host, null, initializeBody());
      expect(answer.status).toBe(401);
      expect(answerHeader(answer, "www-authenticate")).toBe("Bearer");
      expect(answer.json).toEqual({
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message:
            "The Key is missing or old; copy the setup snippet from the MCP Server page again.",
        },
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses a wrong Key with a 401 challenge", async () => {
    const { host } = await connect();
    try {
      const answer = await mcpRequest(host, "0".repeat(64), initializeBody());
      expect(answer.status).toBe(401);
      expect(answerHeader(answer, "www-authenticate")).toBe("Bearer");
      expect(answer.json.error.code).toBe(-32001);
    } finally {
      await host.stop();
    }
  });

  it("makes a Key on the first request when none could be stored at start", async () => {
    const { host, storage } = startHost({ libraryUnavailable: true });
    try {
      const unavailable = await mcpRequest(host, null, initializeBody());
      expect(unavailable.status).toBe(503);
      expect(storage.has("key")).toBe(false);
      host.setLibraryAvailable(true);
      const refused = await mcpRequest(host, null, initializeBody());
      expect(refused.status).toBe(401);
      const key = storage.get("key");
      expect(key).toEqual(expect.stringMatching(/^[0-9a-f]{64}$/));
      const accepted = await mcpRequest(host, key as string, initializeBody(2));
      expect(accepted.status).toBe(200);
      expect(accepted.json.result.serverInfo.name).toBe("maibuk");
    } finally {
      await host.stop();
    }
  });

  it("rotates the Key on enable: the old Key fails and the new Key works", async () => {
    const storage = new Map<string, unknown>();
    const first = await connect({ storage });
    try {
      const oldKey = first.key;
      const second = await connect({ storage, startReason: "enable", changedFrom: oldKey });
      try {
        expect(second.key).not.toBe(oldKey);
        const refused = await mcpRequest(second.host, oldKey, initializeBody(11));
        expect(refused.status).toBe(401);
        expect(refused.json.error.code).toBe(-32001);
        const accepted = await mcpRequest(second.host, second.key, initializeBody(12));
        expect(accepted.status).toBe(200);
        expect(accepted.json.result.serverInfo.name).toBe("maibuk");
      } finally {
        await second.host.stop();
      }
    } finally {
      await first.host.stop();
    }
  });

  it("keeps the stored Key on launch", async () => {
    const stored = "a".repeat(64);
    const storage = new Map<string, unknown>([["key", stored]]);
    const { host } = startHost({ storage, startReason: "launch" });
    try {
      const accepted = await mcpRequest(host, stored, initializeBody());
      expect(accepted.status).toBe(200);
      expect(storage.get("key")).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("rotates the Key on enable when init arrives after ensureKey starts", async () => {
    const oldKey = "b".repeat(64);
    const storage = new Map<string, unknown>([["key", oldKey]]);
    const { host, key } = await connect({
      storage,
      startReason: "enable",
      changedFrom: oldKey,
      initDelayMs: 400,
    });
    try {
      expect(key).not.toBe(oldKey);
      const refused = await mcpRequest(host, oldKey, initializeBody(11));
      expect(refused.status).toBe(401);
      const accepted = await mcpRequest(host, key, initializeBody(12));
      expect(accepted.status).toBe(200);
    } finally {
      await host.stop();
    }
  });

  it("makes a new Key on the newKey Command: the old Key fails and the new Key works", async () => {
    const { host, storage, key } = await connect();
    try {
      const oldKey = key;
      await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: "newKey" });
      const fresh = storage.get("key");
      expect(fresh).toEqual(expect.stringMatching(/^[0-9a-f]{64}$/));
      expect(fresh).not.toBe(oldKey);
      const refused = await mcpRequest(host, oldKey, initializeBody(11));
      expect(refused.status).toBe(401);
      expect(refused.json.error.code).toBe(-32001);
      const accepted = await mcpRequest(host, fresh as string, initializeBody(12));
      expect(accepted.status).toBe(200);
      expect(accepted.json.result.serverInfo.name).toBe("maibuk");
    } finally {
      await host.stop();
    }
  });
});

describe("MCP Server Tutorial refusal", () => {
  it("refuses with 503 while the Library is unavailable, then works again", async () => {
    const { host, key } = await connect();
    try {
      const before = await mcpRequest(host, key, toolsListBody());
      expect(before.status).toBe(200);
      host.setLibraryAvailable(false);
      const refused = await mcpRequest(host, key, toolsListBody());
      expect(refused.status).toBe(503);
      expect(refused.json.error.message).toBe(
        "The Library is unavailable while the Tutorial runs; try again when it ends."
      );
      host.setLibraryAvailable(true);
      const after = await mcpRequest(host, key, toolsListBody());
      expect(after.status).toBe(200);
    } finally {
      await host.stop();
    }
  });
});

interface StoredConnection {
  name: string;
  startedAt: number;
  lastActivityAt: number;
}

function connectionsOf(storage: Map<string, unknown>): StoredConnection[] {
  return (storage.get("connections") as StoredConnection[] | undefined) ?? [];
}

function namesOf(storage: Map<string, unknown>): string[] {
  return connectionsOf(storage).map((connection) => connection.name);
}

const MINUTE_MS = 60_000;
const START = Date.UTC(2026, 9, 20, 9, 0, 0);

function freezeClock(at: number): void {
  vi.useFakeTimers({
    now: at,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
}

async function untilWritten(check: () => boolean): Promise<void> {
  for (let turn = 0; turn < 100 && !check(); turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (!check()) throw new Error("The Plugin's storage write did not land");
}

describe("MCP Server Connections", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens a Connection named by the legacy initialize handshake", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      const answer = await mcpRequest(host, key, initializeFrom("Claude Code"));
      expect(answer.status).toBe(200);
      await untilWritten(() => connectionsOf(storage).length === 1);
      expect(connectionsOf(storage)).toEqual([
        { name: "Claude Code", startedAt: START, lastActivityAt: START },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("opens a Connection named by a modern request's clientInfo meta", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      const answer = await mcpRequest(
        host,
        key,
        discoverFrom("Codex"),
        modernHeaders("server/discover")
      );
      expect(answer.status).toBe(200);
      await untilWritten(() => connectionsOf(storage).length === 1);
      expect(connectionsOf(storage)).toEqual([
        { name: "Codex", startedAt: START, lastActivityAt: START },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("ends a Connection after ten minutes without a request", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await untilWritten(() => namesOf(storage).length === 1);
      await vi.advanceTimersByTimeAsync(10 * MINUTE_MS - 1_000);
      expect(namesOf(storage)).toEqual(["Claude Code"]);
      await vi.advanceTimersByTimeAsync(1_001);
      await untilWritten(() => connectionsOf(storage).length === 0);
    } finally {
      await host.stop();
    }
  });

  it("restarts the idle timer on every request", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await untilWritten(() => namesOf(storage).length === 1);
      await vi.advanceTimersByTimeAsync(9 * MINUTE_MS);
      await mcpRequest(host, key, toolsListBody());
      await untilWritten(() => connectionsOf(storage).length === 1);
      expect(connectionsOf(storage)).toEqual([
        { name: "Claude Code", startedAt: START, lastActivityAt: START + 9 * MINUTE_MS },
      ]);
      await vi.advanceTimersByTimeAsync(9 * MINUTE_MS + 59_000);
      expect(namesOf(storage)).toEqual(["Claude Code"]);
      await vi.advanceTimersByTimeAsync(1_001);
      await untilWritten(() => connectionsOf(storage).length === 0);
    } finally {
      await host.stop();
    }
  });

  it("shares one Connection between two Agents reporting the same name, and ends it once", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Codex", 1));
      await untilWritten(() => namesOf(storage).length === 1);
      await vi.advanceTimersByTimeAsync(2 * MINUTE_MS);
      await mcpRequest(host, key, initializeFrom("Codex", 2));
      await untilWritten(() => connectionsOf(storage)[0]?.lastActivityAt === START + 2 * MINUTE_MS);
      expect(connectionsOf(storage)).toEqual([
        { name: "Codex", startedAt: START, lastActivityAt: START + 2 * MINUTE_MS },
      ]);
      await vi.advanceTimersByTimeAsync(10 * MINUTE_MS - 1);
      expect(namesOf(storage)).toEqual(["Codex"]);
      await vi.advanceTimersByTimeAsync(2);
      await untilWritten(() => connectionsOf(storage).length === 0);
    } finally {
      await host.stop();
    }
  });

  it("opens no Connection for a refused request", async () => {
    const { host, storage } = await connect();
    try {
      freezeClock(START);
      await untilWritten(() => storage.has("connections"));
      const refused = await mcpRequest(host, "0".repeat(64), initializeFrom("Mallory"));
      expect(refused.status).toBe(401);
      expect(connectionsOf(storage)).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("keeps the initialize's Connection alive on a legacy follow-up without a name", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await untilWritten(() => namesOf(storage).length === 1);
      await vi.advanceTimersByTimeAsync(9 * MINUTE_MS);
      const followUp = await mcpRequest(host, key, toolsListBody());
      expect(followUp.status).toBe(200);
      await untilWritten(() => connectionsOf(storage).length === 1);
      expect(connectionsOf(storage)).toEqual([
        { name: "Claude Code", startedAt: START, lastActivityAt: START + 9 * MINUTE_MS },
      ]);
      await vi.advanceTimersByTimeAsync(9 * MINUTE_MS + 59_000);
      expect(namesOf(storage)).toEqual(["Claude Code"]);
      await vi.advanceTimersByTimeAsync(1_001);
      await untilWritten(() => connectionsOf(storage).length === 0);
    } finally {
      await host.stop();
    }
  });

  it("credits a legacy follow-up to no Connection once the initialize's one has ended", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await untilWritten(() => namesOf(storage).length === 1);
      await vi.advanceTimersByTimeAsync(10 * MINUTE_MS + 1_000);
      await untilWritten(() => connectionsOf(storage).length === 0);
      await mcpRequest(host, key, toolsListBody());
      expect(connectionsOf(storage)).toEqual([]);
    } finally {
      await host.stop();
    }
  });
});

function toolsCallBody(name: string, args: unknown, id: unknown = 2) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
}

function readOnlyBook() {
  return {
    id: "bookalpha1",
    title: "The Book",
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

function readOnlyChapter(html = "<p>Alpha body.</p>") {
  return {
    id: "chapteralpha",
    bookId: "bookalpha1",
    title: "Chapter chapteralpha",
    order: 1,
    parentId: null,
    chapterType: "chapter" as const,
    wordCount: 10,
    status: "draft" as const,
    updatedAt: Date.UTC(2026, 0, 1),
    content: { html, text: "Alpha body." },
  };
}

function readOnlyLibrary() {
  return { books: [readOnlyBook()], chapters: [readOnlyChapter()] } as any;
}

function refused(answer: McpAnswer): boolean {
  return answer.json?.result?.isError === true || answer.json?.error !== undefined;
}

describe("MCP Server read-only mode", () => {
  it("drops the write tools when library:write is revoked and brings them back on re-grant", async () => {
    const { host, key } = await connect();
    try {
      const full = await mcpRequest(host, key, toolsListBody());
      expect(full.json.result.tools.map((tool: any) => tool.name)).toEqual([
        "list_books",
        "get_book",
        "read_chapter",
        "list_notes",
        "read_note",
        "read_canvas",
        "search_library",
        "edit_chapter",
        "write_chapter",
        "manage_chapter",
        "update_book",
        "edit_note",
        "write_note",
        "delete_note",
        "edit_canvas",
        "create_canvas",
        "rename_canvas",
        "delete_canvas",
      ]);

      host.setGranted(["serve", "library:read"]);
      await vi.waitFor(async () => {
        const readonly = await mcpRequest(host, key, toolsListBody(3));
        expect(readonly.json.result.tools.map((tool: any) => tool.name)).toEqual([
          "list_books",
          "get_book",
          "read_chapter",
          "list_notes",
          "read_note",
          "read_canvas",
          "search_library",
        ]);
      });

      host.setGranted(["serve", "library:read", "library:write"]);
      await vi.waitFor(async () => {
        const back = await mcpRequest(host, key, toolsListBody(4));
        expect(back.json.result.tools.map((tool: any) => tool.name)).toEqual([
          "list_books",
          "get_book",
          "read_chapter",
          "list_notes",
          "read_note",
          "read_canvas",
          "search_library",
          "edit_chapter",
          "write_chapter",
          "manage_chapter",
          "update_book",
          "edit_note",
          "write_note",
          "delete_note",
          "edit_canvas",
          "create_canvas",
          "rename_canvas",
          "delete_canvas",
        ]);
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses a write tool call while read-only, leaving the Chapter and history alone", async () => {
    const library = readOnlyLibrary();
    const { host, key } = await connect({ library });
    try {
      host.setGranted(["serve", "library:read"]);
      await vi.waitFor(async () => {
        const listed = await mcpRequest(host, key, toolsListBody(3));
        expect(listed.json.result.tools.map((tool: any) => tool.name)).toEqual([
          "list_books",
          "get_book",
          "read_chapter",
          "list_notes",
          "read_note",
          "read_canvas",
          "search_library",
        ]);
      });

      const answer = await mcpRequest(
        host,
        key,
        toolsCallBody("edit_chapter", { chapter: "chapteralpha", append: "More." }, 4)
      );
      expect(answer.json).toEqual({
        jsonrpc: "2.0",
        id: 4,
        error: { code: -32602, message: "Tool edit_chapter not found" },
      });
      expect(library.chapters[0].content.html).toBe("<p>Alpha body.</p>");
      expect(host.checkpoints).toEqual([]);

      const reread = await mcpRequest(
        host,
        key,
        toolsCallBody("read_chapter", { chapter: "chapteralpha" }, 5)
      );
      expect(refused(reread)).toBe(false);
      const blocks = reread.json.result.content.map((block: any) => block.text).join("\n");
      expect(blocks).toContain("Alpha body.");
    } finally {
      await host.stop();
    }
  });

  it.each([
    ["write_note", { book: "bookalpha1", title: "Ideas" }],
    ["edit_note", { note: "notealpha1", append: "More." }],
    ["delete_note", { note: "notealpha1" }],
  ])("refuses %s while read-only as an unknown tool", async (tool, args) => {
    const library = readOnlyLibrary();
    const before = JSON.stringify(library);
    const { host, key } = await connect({ library });
    try {
      host.setGranted(["serve", "library:read"]);
      await vi.waitFor(async () => {
        const listed = await mcpRequest(host, key, toolsListBody(3));
        expect(listed.json.result.tools.map((entry: any) => entry.name)).not.toContain(tool);
      });

      const answer = await mcpRequest(host, key, toolsCallBody(tool, args, 4));
      expect(answer.json).toEqual({
        jsonrpc: "2.0",
        id: 4,
        error: { code: -32602, message: `Tool ${tool} not found` },
      });
      expect(JSON.stringify(library)).toBe(before);
      expect(host.checkpoints).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("refuses the write when a revoke races the call, changing nothing", async () => {
    const library = readOnlyLibrary();
    const { host, key } = await connect({ library });
    try {
      const pending = mcpRequest(
        host,
        key,
        toolsCallBody("edit_chapter", { chapter: "chapteralpha", append: "More." }, 2)
      );
      host.setGranted(["serve", "library:read"]);
      const answer = await pending;
      expect(answer.json).toEqual({
        jsonrpc: "2.0",
        id: 2,
        error: { code: -32602, message: "Tool edit_chapter not found" },
      });
      expect(library.chapters[0].content.html).toBe("<p>Alpha body.</p>");
      expect(host.checkpoints).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("advertises listChanged and signals the tool-list change on a listen stream", async () => {
    const { host, key } = await connect();
    try {
      const initialized = await mcpRequest(host, key, initializeBody());
      expect(initialized.json.result.capabilities).toEqual({ tools: { listChanged: true } });
      const discovered = await mcpRequest(
        host,
        key,
        discoverBody(),
        modernHeaders("server/discover")
      );
      expect(discovered.json.result.capabilities).toEqual({ tools: { listChanged: true } });

      const stream = host.endpointStream({
        method: "POST",
        path: "/mcp",
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          authorization: `Bearer ${key}`,
          ...modernHeaders("subscriptions/listen"),
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 10,
          method: "subscriptions/listen",
          params: modernParams({ notifications: { toolsListChanged: true } }),
        }),
      });
      const head = await stream.head;
      expect(head.status).toBe(200);
      await expect(
        stream.waitForText("notifications/subscriptions/acknowledged")
      ).resolves.toContain("notifications/subscriptions/acknowledged");
      await stream.waitForText('"toolsListChanged":true');
      expect(stream.text()).not.toContain("notifications/tools/list_changed");

      host.setGranted(["serve", "library:read"]);
      await stream.waitForText("notifications/tools/list_changed");
      stream.close();
    } finally {
      await host.stop();
    }
  });
});

function withoutGlobalRandomUuid(): () => void {
  const crypto = globalThis.crypto as { randomUUID?: unknown };
  const own = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  Object.defineProperty(crypto, "randomUUID", {
    value: undefined,
    writable: true,
    configurable: true,
  });
  return () => {
    if (own === undefined) delete crypto.randomUUID;
    else Object.defineProperty(crypto, "randomUUID", own);
  };
}

describe("MCP Server in the sandbox Worker", () => {
  it("answers initialize and tools/call when the Worker's crypto has no randomUUID", async () => {
    const restore = withoutGlobalRandomUuid();
    const { host, key } = await connect();
    try {
      expect(installRandomUuid()).toBe(true);

      const initialized = await mcpRequest(host, key, initializeBody());
      expect(initialized.status, initialized.text).toBe(200);
      expect(initialized.json.result.serverInfo.name).toBe("maibuk");

      const listed = await mcpRequest(host, key, toolsCallBody("list_books", {}));
      expect(listed.status, listed.text).toBe(200);
      expect(refused(listed)).toBe(false);
      expect(Array.isArray(listed.json.result.content)).toBe(true);
    } finally {
      await host.stop();
      restore();
    }
  });
});

function canvasText(answer: McpAnswer): string {
  return answer.json.result.content
    .map((block: any) => (typeof block.text === "string" ? block.text : ""))
    .join("\n");
}

function createdCanvasId(text: string): string {
  const match = /its id is ([^.\n]+)\./.exec(text);
  if (match === null) throw new Error(`No created Canvas id in ${JSON.stringify(text)}`);
  return match[1];
}

function lastEditedValue(text: string): string {
  const line = text.split("\n").find((entry) => entry.startsWith("Last Edited: "));
  if (line === undefined) throw new Error(`No Last Edited line in ${JSON.stringify(text)}`);
  return line.slice("Last Edited: ".length);
}

function storedActivity(storage: Map<string, unknown>): unknown[] {
  const value = storage.get("activity");
  return Array.isArray(value) ? value : [];
}

async function untilActivityStored(storage: Map<string, unknown>, count: number): Promise<void> {
  for (let turn = 0; turn < 100 && storedActivity(storage).length !== count; turn += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (storedActivity(storage).length !== count) {
    throw new Error("The Plugin's Activity log was not stored");
  }
}

describe("MCP Server Canvas write tools", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates, edits, renames and deletes a Canvas through the tool flow", async () => {
    const { host, key } = await connect();
    try {
      const created = await mcpRequest(
        host,
        key,
        toolsCallBody("create_canvas", { title: "Flow Board" }, 2)
      );
      expect(refused(created)).toBe(false);
      const createdText = canvasText(created);
      expect(createdText).toContain("Created Canvas Flow Board; its id is canvas-created-1.");
      const id = createdCanvasId(createdText);
      expect(id).toBe("canvas-created-1");
      const createdToken = lastEditedValue(createdText);

      const edited = await mcpRequest(
        host,
        key,
        toolsCallBody(
          "edit_canvas",
          {
            canvas: id,
            action: "add_node",
            expectedLastEdited: createdToken,
            kind: "text",
            text: "First node",
          },
          3
        )
      );
      expect(refused(edited)).toBe(false);
      const editedText = canvasText(edited);
      expect(editedText).toContain("Added Text Box node-cre.");
      const editedToken = lastEditedValue(editedText);

      const renamed = await mcpRequest(
        host,
        key,
        toolsCallBody(
          "rename_canvas",
          { canvas: id, expectedLastEdited: editedToken, title: "Renamed Board" },
          4
        )
      );
      expect(refused(renamed)).toBe(false);
      const renamedText = canvasText(renamed);
      expect(renamedText).toContain("Renamed Canvas Renamed Board.");
      const renamedToken = lastEditedValue(renamedText);

      const deleted = await mcpRequest(
        host,
        key,
        toolsCallBody("delete_canvas", { canvas: id, expectedLastEdited: renamedToken }, 5)
      );
      expect(refused(deleted)).toBe(false);
      const deletedText = canvasText(deleted);
      expect(deletedText).toContain("Canvas canvas-c: Renamed Board");
      expect(deletedText).toContain(`Last Edited: ${renamedToken}`);
      expect(deletedText).toContain("Text Box node-cre  at (0,0)  text: First node");
      expect(deletedText).toContain("A Canvas cannot be restored from Version history.");

      const reread = await mcpRequest(host, key, toolsCallBody("read_canvas", { canvas: id }, 6));
      expect(refused(reread)).toBe(true);
      expect(canvasText(reread)).toBe(
        "No Canvas has the id canvas-created-1; call search_library to find one."
      );
    } finally {
      await host.stop();
    }
  });

  it("creates an Untitled Canvas that read_canvas reaches and search_library finds once titled", async () => {
    const { host, key } = await connect();
    try {
      const created = await mcpRequest(host, key, toolsCallBody("create_canvas", {}, 2));
      expect(refused(created)).toBe(false);
      const createdText = canvasText(created);
      expect(createdText).toContain("Created Canvas Untitled; its id is canvas-created-1.");
      const id = createdCanvasId(createdText);
      const createdToken = lastEditedValue(createdText);

      const read = await mcpRequest(host, key, toolsCallBody("read_canvas", { canvas: id }, 3));
      expect(refused(read)).toBe(false);
      expect(read.json.result.content[0].text).toContain("Canvas canvas-c: Untitled");

      const renamed = await mcpRequest(
        host,
        key,
        toolsCallBody(
          "rename_canvas",
          { canvas: id, expectedLastEdited: createdToken, title: "Searchable Board" },
          4
        )
      );
      expect(refused(renamed)).toBe(false);

      const found = await mcpRequest(
        host,
        key,
        toolsCallBody("search_library", { query: "Searchable Board", kinds: ["canvas"] }, 5)
      );
      expect(refused(found)).toBe(false);
      expect(canvasText(found)).toContain("canvas canvas-c  Searchable Board  1 match");
    } finally {
      await host.stop();
    }
  });

  it("records the Canvas ref, and no title, in the Activity log for create, rename and delete", async () => {
    const { host, storage, key } = await connect();
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));

      const created = await mcpRequest(
        host,
        key,
        toolsCallBody("create_canvas", { title: "Original Sentinel Title" }, 2)
      );
      expect(refused(created)).toBe(false);
      const id = createdCanvasId(canvasText(created));
      const createdToken = lastEditedValue(canvasText(created));

      const edited = await mcpRequest(
        host,
        key,
        toolsCallBody(
          "edit_canvas",
          {
            canvas: id,
            action: "add_node",
            expectedLastEdited: createdToken,
            kind: "text",
            text: "First node",
          },
          3
        )
      );
      expect(refused(edited)).toBe(false);
      const editedToken = lastEditedValue(canvasText(edited));

      const renamed = await mcpRequest(
        host,
        key,
        toolsCallBody(
          "rename_canvas",
          { canvas: id, expectedLastEdited: editedToken, title: "Renamed Sentinel Title" },
          4
        )
      );
      expect(refused(renamed)).toBe(false);
      const renamedToken = lastEditedValue(canvasText(renamed));

      const deleted = await mcpRequest(
        host,
        key,
        toolsCallBody("delete_canvas", { canvas: id, expectedLastEdited: renamedToken }, 5)
      );
      expect(refused(deleted)).toBe(false);

      expect(activityEntries()).toEqual([
        { at: START, agent: "Claude Code", tool: "create_canvas", item: null, result: "ok" },
        {
          at: START,
          agent: "Claude Code",
          tool: "edit_canvas",
          item: "canvas-created-1",
          result: "ok",
        },
        {
          at: START,
          agent: "Claude Code",
          tool: "rename_canvas",
          item: "canvas-created-1",
          result: "ok",
        },
        {
          at: START,
          agent: "Claude Code",
          tool: "delete_canvas",
          item: "canvas-created-1",
          result: "ok",
        },
      ]);

      await vi.advanceTimersByTimeAsync(CONNECTION_WRITE_MS);
      await untilActivityStored(storage, 4);
      for (const serialized of [
        JSON.stringify(activityEntries()),
        JSON.stringify(storedActivity(storage)),
      ]) {
        expect(serialized).toContain("canvas-created-1");
        expect(serialized).toContain("rename_canvas");
        expect(serialized).toContain("delete_canvas");
        expect(serialized).not.toContain("Original Sentinel Title");
        expect(serialized).not.toContain("Renamed Sentinel Title");
        expect(serialized).not.toContain("Sentinel");
      }
    } finally {
      await host.stop();
    }
  });
});
