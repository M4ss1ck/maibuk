// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
const openExternal = vi.hoisted(() => vi.fn(async (_url: string) => {}));
vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  openExternal,
}));

import { createPluginBroker } from "@/features/plugins/broker";
import { createPluginHandlers } from "@/features/plugins/handlers";
import { PLUGIN_API_TABLE } from "@/features/plugins/api-table";
import { clearWordLookupCache, lookupWord } from "@/lib/dictionary";
import { createPluginClient } from "@/plugin-sdk";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

const channels: MessageChannel[] = [];

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
  vi.unstubAllGlobals();
  clearWordLookupCache();
});

/** Wiktionary answering `text` for every parse, or no entry when `text` is null. */
function stubWiktionary(text: string | null) {
  const fetch = vi.fn(async (_input: RequestInfo | URL) => ({
    ok: true,
    json: async () => (text === null ? { error: { code: "missingtitle" } } : { parse: { text } }),
  }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

/** A Plugin with no Plugin Permissions, talking to the real `lookup.word` handler. */
function plugin() {
  const channel = new MessageChannel();
  channels.push(channel);
  const handlers = createPluginHandlers(PLUGIN_MANIFEST);
  const handler = handlers["lookup.word"];
  if (!handler) throw new Error("lookup.word is not wired");
  createPluginBroker({
    pluginId: "fixture",
    port: channel.port1,
    declared: [],
    granted: () => new Set(),
    now: () => 0,
    onStop: vi.fn(),
    handlers: { "lookup.word": handler, "lookup.openPage": handlers["lookup.openPage"] },
  });
  return createPluginClient(channel.port2);
}

describe("lookup.word", () => {
  it("needs no Plugin Permission, network included", () => {
    for (const id of ["lookup.word", "lookup.openPage"]) {
      expect(PLUGIN_API_TABLE.find((entry) => entry.id === id)?.permission, id).toBeNull();
    }
  });

  it("lookup.openPage opens only the word's Wiktionary page in the system browser", async () => {
    const client = plugin();
    await expect(client.lookup.openPage({ word: " casa ", language: "es-MX" })).resolves.toBeNull();
    expect(openExternal).toHaveBeenCalledWith("https://es.wiktionary.org/wiki/casa");
  });

  it("returns the sanitized definition and the word's Wiktionary page", async () => {
    stubWiktionary(
      "<div class='mw-parser-output'><p style='color:red'>a dwelling</p><script>x()</script></div>"
    );
    const client = plugin();
    await expect(client.lookup.word({ word: "casa", language: "pt-BR" })).resolves.toEqual({
      definition: "<p>a dwelling</p>",
      url: "https://pt.wiktionary.org/wiki/casa",
    });
  });

  it("answers null when the dictionary has no entry, still with the page", async () => {
    stubWiktionary(null);
    const client = plugin();
    await expect(client.lookup.word({ word: "qwzx", language: "en" })).resolves.toEqual({
      definition: null,
      url: "https://en.wiktionary.org/wiki/qwzx",
    });
  });

  it("reuses the editor's Word Lookup cache: a word the editor looked up is not fetched again", async () => {
    const fetch = stubWiktionary("<div class='mw-parser-output'><p>house</p></div>");
    await lookupWord("casa", "es");
    const client = plugin();
    await expect(client.lookup.word({ word: "casa", language: "es-MX" })).resolves.toMatchObject({
      definition: "<p>house</p>",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed request instead of caching the failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline")))
    );
    const client = plugin();
    await expect(client.lookup.word({ word: "casa", language: "es" })).rejects.toBeDefined();
    const fetch = stubWiktionary("<div class='mw-parser-output'><p>house</p></div>");
    await expect(client.lookup.word({ word: "casa", language: "es" })).resolves.toMatchObject({
      definition: "<p>house</p>",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refuses an empty word at the broker", async () => {
    stubWiktionary(null);
    const client = plugin();
    await expect(client.lookup.word({ word: "", language: "en" })).rejects.toMatchObject({
      code: "invalid-params",
    });
  });
});
