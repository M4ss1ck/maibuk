// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import type {
  PluginManifest,
  PluginPermissionId,
  TestConnectedPlugin,
  TestHost,
} from "@/features/plugins/types";
import { createPluginClient, toolRequests } from "@/plugin-sdk";
import { activityEntries } from "./activity";
import { READ_ONLY_TEXT } from "./library";
import { connect, makeNote, mcpManifest, mcpRequest } from "./test-support";

const ALL = [...mcpManifest().permissions.required, ...mcpManifest().permissions.optional];
const READ_ONLY = ALL.filter((permission) => permission !== "library:write");
const LIBRARY_ONLY = ALL.filter((permission) => permission !== "plugin-tools");

const NOTE = makeNote("11111111-aaaa-4aaa-8aaa-000000000001", null, "Tides");

const hosts: TestHost[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(hosts.splice(0).map((host) => host.stop()));
});

function gardenPlugin() {
  const manifest: PluginManifest = {
    manifestVersion: 1,
    id: "garden",
    name: "Garden",
    description: "A fixture.",
    author: "Tests",
    version: "1.0.0",
    apiVersion: "^0.1.29",
    entry: "index.js",
    platforms: ["desktop"],
    lifecycle: "on-demand",
    defaultLanguage: "en",
    permissions: { required: [], optional: [] },
    contributes: {
      tools: [
        {
          id: "listBeds",
          summary: "List the beds",
          description: "Lists every bed, one line each.",
          input: {
            type: "object",
            properties: { season: { type: "string", enum: ["spring", "autumn"] } },
            additionalProperties: false,
          },
          writes: false,
        },
        {
          id: "plant",
          summary: "Plant a seed",
          description: "Plants one seed in a bed.",
          input: { type: "object", properties: {} },
          writes: true,
        },
      ],
    },
  };
  const ran: { tool: string; input: unknown }[] = [];
  let answer: () => string | Promise<string> = () => "North bed";
  const plugin: TestConnectedPlugin = {
    manifest,
    start: vi.fn(() => {
      const host = createTestHost({ manifest });
      hosts.push(host);
      createPluginClient(host.port).onHostRequest(
        toolRequests({
          listBeds: (input) => {
            ran.push({ tool: "listBeds", input });
            return answer();
          },
          plant: (input) => {
            ran.push({ tool: "plant", input });
            return "planted";
          },
        })
      );
      return host;
    }),
  };
  return {
    plugin,
    ran,
    answerWith(next: () => string | Promise<string>) {
      answer = next;
    },
  };
}

const LIST_BEDS = "plugin.garden.listBeds";
const PLANT = "plugin.garden.plant";

async function agent(permissions: readonly PluginPermissionId[] = ALL) {
  const { host, key } = await connect({
    library: { notes: [NOTE] },
  });
  host.setGranted(permissions);
  hosts.push(host);
  const garden = gardenPlugin();
  host.connectPlugins([garden.plugin]);
  let id = 0;
  async function rpc(method: string, params: unknown) {
    id += 1;
    return (await mcpRequest(host, key, { jsonrpc: "2.0", id, method, params })).json.result;
  }
  async function use(name: string, args: Record<string, unknown> = {}) {
    const result = await rpc("tools/call", { name, arguments: args });
    return { text: result.content[0].text as string, isError: result.isError === true };
  }
  return {
    host,
    key,
    garden,
    rpc,
    use,
    list: (owner?: string) => use("list_tools", owner === undefined ? {} : { owner }),
    get: (...names: string[]) => use("get_tool", { names }),
    call: (name: string, input?: Record<string, unknown>) =>
      use("call_tool", input === undefined ? { name } : { name, input }),
  };
}

async function listen(host: TestHost, key: string) {
  const stream = host.endpointStream({
    method: "POST",
    path: "/mcp",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": "subscriptions/listen",
      "mcp-protocol-version": "2026-07-28",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 90,
      method: "subscriptions/listen",
      params: {
        notifications: { toolsListChanged: true },
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "probe", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  await stream.head;
  await stream.waitForText("notifications/subscriptions/acknowledged");
  return stream;
}

describe("what an Agent always loads", () => {
  it.each([
    ["read-write", ALL],
    ["read-only", READ_ONLY],
  ])("stays under 1,500 tokens in %s mode and names no Plugin", async (_mode, permissions) => {
    const { rpc } = await agent(permissions);
    const { instructions } = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "probe", version: "1" },
    });
    const { tools } = await rpc("tools/list", {});
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual([
      "list_tools",
      "get_tool",
      "call_tool",
    ]);
    const loaded = `${instructions}${JSON.stringify(tools)}`;
    expect(Math.ceil(loaded.length / 4)).toBeLessThanOrEqual(1_500);
    expect(loaded).not.toMatch(/garden|reader|highlight/iu);
  });
});

describe("list_tools", () => {
  it("groups every available tool by owner, marks the ones that write, and starts no Plugin", async () => {
    const { list, garden } = await agent();
    const { text } = await list();

    const lines = text.split("\n");
    expect(lines[0]).toBe("Library");
    expect(lines).toContain("- list_books: List Books");
    expect(lines).toContain("- delete_canvas*: Delete a Canvas");
    expect(lines.slice(-3)).toEqual([
      "Garden (garden)",
      `- ${LIST_BEDS}: List the beds`,
      `- ${PLANT}*: Plant a seed`,
    ]);
    expect(garden.plugin.start).not.toHaveBeenCalled();
  });

  it.each(["garden", "Garden", " GARDEN "])("filters by the owner %j", async (owner) => {
    const { list } = await agent();
    const { text } = await list(owner);
    expect(text).toBe(`Garden (garden)\n- ${LIST_BEDS}: List the beds\n- ${PLANT}*: Plant a seed`);
  });

  it("names the owners when the one asked for does not exist", async () => {
    const { list } = await agent();
    expect(await list("Attic")).toEqual({
      isError: true,
      text: 'No owner is named "Attic". Owners: Library, Garden.',
    });
  });

  it("leaves out a Plugin that is turned off, and tells the Agent the tools changed", async () => {
    const { list, call, host, key } = await agent();
    await list();
    const stream = await listen(host, key);
    host.connectPlugins([]);
    await stream.waitForText("notifications/tools/list_changed");
    stream.close();

    expect((await list()).text).not.toContain("Garden");
    expect((await call(LIST_BEDS)).text).toContain("call list_tools");
  });

  it("tells the Agent about changed tools again once a revoked Permission is given back", async () => {
    const { host, key, garden, list } = await agent();
    await list();
    host.setGranted(LIBRARY_ONLY);
    host.setGranted(ALL);
    await list();
    const stream = await listen(host, key);
    expect(stream.text()).not.toContain("notifications/tools/list_changed");
    host.connectPlugins([garden.plugin]);
    await stream.waitForText("notifications/tools/list_changed");
    stream.close();
  });

  it("offers only the Library, and says why, without the plugin-tools Permission", async () => {
    const { list, get, call, garden } = await agent(LIBRARY_ONLY);
    const { text } = await list();
    expect(text).toContain("- write_note*");
    expect(text).not.toContain("garden");
    expect(text).toContain("has not allowed the MCP Server to use other Plugins' tools");
    expect((await list("garden")).text).toContain("has not allowed the MCP Server");
    expect((await get(LIST_BEDS)).isError).toBe(true);
    expect((await call(LIST_BEDS)).isError).toBe(true);
    expect(garden.plugin.start).not.toHaveBeenCalled();
  });

  it("follows the Permission when the author revokes it and gives it back", async () => {
    const { list, call, host } = await agent();
    expect((await call(LIST_BEDS)).text).toBe("North bed");
    host.setGranted(LIBRARY_ONLY);
    expect((await call(LIST_BEDS)).isError).toBe(true);
    expect((await call("list_notes")).text).toContain("Tides");
    host.setGranted(ALL);
    expect((await list()).text).toContain(LIST_BEDS);
  });
});

describe("get_tool", () => {
  it("answers several tools of both kinds with their description and schema", async () => {
    const { get } = await agent();
    const { text, isError } = await get("read_note", LIST_BEDS, "read_note");

    expect(isError).toBe(false);
    const [note, beds, ...rest] = text.split("\n\n");
    expect(rest).toEqual([]);
    expect(note).toMatch(/^read_note\nRead one Note's content/u);
    expect(JSON.parse(note.split("input schema: ")[1])).toMatchObject({
      type: "object",
      properties: { note: { type: "string", minLength: 8 } },
      required: ["note"],
    });
    expect(note).toContain("An id may be a prefix of 8 or more characters.");
    expect(note).toContain("Pass the returned next offset as offset to continue.");
    expect(note).not.toContain(String(Number.MAX_SAFE_INTEGER));
    expect(beds).toContain("Lists every bed, one line each.");
    expect(JSON.parse(beds.split("input schema: ")[1]).properties.season.enum).toEqual([
      "spring",
      "autumn",
    ]);
  });

  it("answers the known tools beside an unknown name, and fails when none is known", async () => {
    const { get } = await agent();
    const mixed = await get("read_note", "read_mind");
    expect(mixed.isError).toBe(false);
    expect(mixed.text).toContain('No tool is named "read_mind"; call list_tools');
    expect((await get("read_mind")).isError).toBe(true);
  });
});

describe("call_tool", () => {
  it("runs a Plugin Tool and records its real name", async () => {
    const { call, garden } = await agent();
    const before = activityEntries().length;

    expect(await call(LIST_BEDS, { season: "spring" })).toEqual({
      isError: false,
      text: "North bed",
    });
    expect(garden.ran).toEqual([{ tool: "listBeds", input: { season: "spring" } }]);
    await call("list_notes");
    expect(
      activityEntries()
        .slice(before)
        .map(({ tool, result }) => [tool, result])
    ).toEqual([
      [LIST_BEDS, "ok"],
      ["list_notes", "ok"],
    ]);
  });

  it.each([
    [LIST_BEDS, { season: "winter" }, "season", "spring"],
    ["read_note", { note: "short" }, "note", "minLength"],
  ])(
    "answers wrong input for %s with the reason and its schema",
    async (name, input, field, schema) => {
      const { call, garden } = await agent();
      const before = activityEntries().length;
      const { text, isError } = await call(name, input);

      expect(isError).toBe(true);
      const [reason, shown] = text.split("\ninput schema: ");
      expect(reason).toContain(`The input for ${name} does not match`);
      expect(reason).toContain(field);
      expect(shown).toContain(schema);
      expect(garden.plugin.start).not.toHaveBeenCalled();
      expect(activityEntries()).toHaveLength(before);
    }
  );

  it.each([
    ["a JSON string", { name: LIST_BEDS, input: '{"season":"spring"}' }, "must be an object"],
    ["null", { name: LIST_BEDS, input: null }, "must be an object"],
    ["a list", { name: LIST_BEDS, input: [] }, "must be an object"],
    ["fields beside name", { name: LIST_BEDS, season: "spring" }, "season must go inside input"],
  ])("answers input sent as %s with the reason and the schema", async (_case, args, reason) => {
    const { use, garden } = await agent();
    const { text, isError } = await use("call_tool", args);
    expect(isError).toBe(true);
    expect(text).toContain(reason);
    expect(text).toContain('"enum":["spring","autumn"]');
    expect(garden.plugin.start).not.toHaveBeenCalled();
  });

  it("points to the list when the Plugin is turned off while its tool is being called", async () => {
    const { call, host, garden } = await agent();
    host.connectPlugins([
      {
        ...garden.plugin,
        get manifest() {
          queueMicrotask(() => host.connectPlugins([]));
          return garden.plugin.manifest;
        },
      },
    ]);
    const { text, isError } = await call(LIST_BEDS);
    expect(isError).toBe(true);
    expect(text).toContain("call list_tools");
    expect(text).not.toContain("input schema");
    expect(garden.ran).toEqual([]);
  });

  it("does not record looking at tools or a name that does not exist", async () => {
    const { list, get, call } = await agent();
    const before = activityEntries().length;
    await list();
    await get("read_note");
    const unknown = await call("my secret chapter text");
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toContain("call list_tools");
    expect(activityEntries()).toHaveLength(before);
  });

  it("keeps a Plugin Tool's input out of the Activity log", async () => {
    const { call } = await agent();
    await call(PLANT, { note: "a secret the author wrote", book: "The Lighthouse" });
    expect(activityEntries().at(-1)).toMatchObject({ tool: PLANT, item: null, result: "ok" });
  });

  it("reports a Plugin's failure and records it as an error", async () => {
    const { call, garden } = await agent();
    garden.answerWith(() => {
      throw new Error("the gate is locked");
    });
    const { text, isError } = await call(LIST_BEDS);
    expect(isError).toBe(true);
    expect(text).toContain("the gate is locked");
    expect(activityEntries().at(-1)).toMatchObject({ tool: LIST_BEDS, result: "error" });
  });

  it("answers an error instead of hanging or cutting when a Plugin is stuck or says too much", async () => {
    const { call, garden } = await agent();
    garden.answerWith(() => "x".repeat(50_001));
    const long = await call(LIST_BEDS);
    expect(long.isError).toBe(true);
    expect(long.text).toContain("over the limit of 50000");

    garden.answerWith(() => new Promise<string>(() => {}));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stuck = call(LIST_BEDS);
    await vi.waitFor(() => expect(garden.ran).toHaveLength(2));
    await vi.advanceTimersByTimeAsync(25_000);
    expect((await stuck).text).toContain("within 25 seconds");
  });
});

describe("read-only mode", () => {
  it("hides and refuses every tool that writes, whichever Plugin owns it", async () => {
    const { list, get, call, garden, host } = await agent(READ_ONLY);
    const { text } = await list();
    expect(text).not.toContain("*");
    expect(text).toContain(`- ${LIST_BEDS}: List the beds`);
    expect(text).toContain("Read-only");

    for (const name of [PLANT, "write_note"]) {
      const details = await get(name);
      expect(details.isError).toBe(true);
      expect(details.text).toContain(READ_ONLY_TEXT);
      expect(await call(name, {})).toEqual({ isError: true, text: READ_ONLY_TEXT });
    }
    expect(garden.ran).toEqual([]);
    expect((await call(LIST_BEDS)).text).toBe("North bed");

    host.setGranted(ALL);
    await vi.waitFor(async () => expect((await call(PLANT)).text).toBe("planted"));
  });
});
