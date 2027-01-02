// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { PLUGIN_TOOL_MAX_TEXT, PLUGIN_TOOL_TIMEOUT_MS } from "@/features/plugins/tools";
import type {
  PluginManifest,
  PluginPermissionId,
  TestConnectedPlugin,
  TestHost,
} from "@/features/plugins/types";
import { createPluginClient, toolRequests, type PluginToolHandler } from "@/plugin-sdk";

const ECHO = "plugin.fixture-owner.echo";

const hosts: TestHost[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(hosts.splice(0).map((host) => host.stop()));
});

function manifestOf(
  id: string,
  required: PluginPermissionId[],
  contributes: PluginManifest["contributes"] = {}
): PluginManifest {
  return {
    manifestVersion: 1,
    id,
    name: id,
    description: "A fixture.",
    author: "Tests",
    version: "1.0.0",
    apiVersion: "^0.1.29",
    entry: "index.js",
    platforms: ["desktop"],
    lifecycle: "on-demand",
    defaultLanguage: "en",
    permissions: { required, optional: [] },
    contributes,
  };
}

function owner(echo: PluginToolHandler): { plugin: TestConnectedPlugin; start: () => number } {
  const manifest = manifestOf("fixture-owner", [], {
    tools: [
      {
        id: "echo",
        summary: "Say a word back",
        description: "Answers the word it was given.",
        input: {
          type: "object",
          properties: { word: { type: "string", minLength: 1 } },
          required: ["word"],
          additionalProperties: false,
        },
        writes: false,
      },
    ],
  });
  let starts = 0;
  return {
    start: () => starts,
    plugin: {
      manifest,
      start() {
        starts += 1;
        const host = createTestHost({ manifest });
        hosts.push(host);
        createPluginClient(host.port).onHostRequest(toolRequests({ echo }));
        return host;
      },
    },
  };
}

function caller(permissions: PluginPermissionId[] = ["plugin-tools"]) {
  const host = createTestHost({
    manifest: manifestOf("fixture-caller", ["plugin-tools"]),
    permissions,
  });
  hosts.push(host);
  return { host, client: createPluginClient(host.port) };
}

describe("Plugin Tools through the broker", () => {
  it("lists a connected Plugin's tools as declared, without starting it", async () => {
    const { host, client } = caller();
    const fixture = owner(() => "");
    host.connectPlugins([fixture.plugin]);

    expect(await client.tools.list()).toEqual([
      {
        id: ECHO,
        pluginId: "fixture-owner",
        pluginName: "fixture-owner",
        summary: "Say a word back",
        description: "Answers the word it was given.",
        input: fixture.plugin.manifest.contributes?.tools?.[0].input,
        writes: false,
      },
    ]);
    expect(fixture.start()).toBe(0);
  });

  it("starts a sleeping Plugin once and answers its text", async () => {
    const { host, client } = caller();
    const fixture = owner(({ word }) => `you said ${word}`);
    host.connectPlugins([fixture.plugin]);

    expect(await client.tools.call({ id: ECHO, input: { word: "reef" } })).toEqual({
      text: "you said reef",
    });
    expect(await client.tools.call({ id: ECHO, input: { word: "bell" } })).toEqual({
      text: "you said bell",
    });
    expect(fixture.start()).toBe(1);
  });

  it("refuses input that does not match before the Plugin starts, and says why", async () => {
    const { host, client } = caller();
    const fixture = owner(() => "ran");
    host.connectPlugins([fixture.plugin]);

    await expect(
      client.tools.call({ id: ECHO, input: { word: 7, extra: true } })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: expect.stringMatching(/word: .*string.*extra/su),
    });
    expect(fixture.start()).toBe(0);
  });

  it("refuses an unknown tool and one whose Plugin is no longer available", async () => {
    const { host, client } = caller();
    host.connectPlugins([owner(() => "ran").plugin]);
    await expect(
      client.tools.call({ id: "plugin.fixture-owner.nope", input: {} })
    ).rejects.toMatchObject({ code: "invalid-params" });

    host.connectPlugins([]);
    await expect(client.tools.call({ id: ECHO, input: { word: "a" } })).rejects.toMatchObject({
      code: "invalid-params",
      message: `No Plugin Tool ${ECHO} is available`,
    });
  });

  it("refuses an answer over the limit instead of cutting it, and passes one at the limit", async () => {
    const { host, client } = caller();
    host.connectPlugins([owner(({ word }) => "x".repeat(Number(word))).plugin]);

    const fits = await client.tools.call({
      id: ECHO,
      input: { word: String(PLUGIN_TOOL_MAX_TEXT) },
    });
    expect(fits.text).toHaveLength(PLUGIN_TOOL_MAX_TEXT);
    await expect(
      client.tools.call({ id: ECHO, input: { word: String(PLUGIN_TOOL_MAX_TEXT + 1) } })
    ).rejects.toMatchObject({ code: "internal-error", message: expect.stringContaining("50001") });
  });

  it("reports a tool's own failure and an answer that is not text", async () => {
    const { host, client } = caller();
    const fixture = owner(({ word }) => {
      if (word === "throw") throw new Error("the lamp is out");
      return 7 as unknown as string;
    });
    host.connectPlugins([fixture.plugin]);

    await expect(client.tools.call({ id: ECHO, input: { word: "throw" } })).rejects.toMatchObject({
      code: "internal-error",
      message: expect.stringContaining("the lamp is out"),
    });
    await expect(client.tools.call({ id: ECHO, input: { word: "seven" } })).rejects.toMatchObject({
      message: expect.stringContaining("did not answer with text"),
    });
  });

  it.each([
    ["never starts", true],
    ["never answers", false],
  ])("gives up after 25 seconds on a Plugin that %s", async (_name, stuckStart) => {
    const { host, client } = caller();
    const fixture = owner(() => new Promise<string>(() => {}));
    host.connectPlugins([
      stuckStart
        ? { ...fixture.plugin, start: () => new Promise<TestHost>(() => {}) }
        : fixture.plugin,
    ]);
    await client.tools.list();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const call = client.tools.call({ id: ECHO, input: { word: "a" } });
    const refused = expect(call).rejects.toMatchObject({
      code: "internal-error",
      message: expect.stringContaining("within 25 seconds"),
    });
    await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(PLUGIN_TOOL_TIMEOUT_MS);
    await refused;
  });

  it("needs the plugin-tools Permission to list, call, and hear of changes", async () => {
    const { client } = caller([]);
    const denied = { code: "permission-denied", permission: "plugin-tools" };

    await expect(client.tools.list()).rejects.toMatchObject(denied);
    await expect(client.tools.call({ id: ECHO, input: {} })).rejects.toMatchObject(denied);
    await expect(client.on("tools.changed", () => {})).rejects.toMatchObject(denied);
  });

  it("tells a subscriber when the available tools change", async () => {
    const { host, client } = caller();
    const changed = vi.fn();
    await client.on("tools.changed", changed);

    host.connectPlugins([owner(() => "").plugin]);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  });

  it("lets a Plugin author call their own tool on the test host", async () => {
    const host = await owner(({ word }) => word.toUpperCase()).plugin.start();

    expect(await host.callTool("echo", { word: "reef" })).toBe("REEF");
    await expect(host.callTool("echo")).rejects.toMatchObject({ code: "invalid-params" });
  });
});

describe("PLUGIN_TOOL_TIMEOUT_MS", () => {
  it("ends before the Plugin Endpoint gives up, so an Agent gets the tool's own error", () => {
    const endpoint = readFileSync(join(process.cwd(), "src-tauri/src/plugins/endpoint.rs"), "utf8");
    const seconds = /ANSWER_TIMEOUT: Duration = Duration::from_secs\((\d+)\)/.exec(endpoint)?.[1];
    expect(Number(seconds) * 1_000 - PLUGIN_TOOL_TIMEOUT_MS).toBeGreaterThanOrEqual(5_000);
  });
});
