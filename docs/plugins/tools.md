# Plugin Tools

A **Plugin Tool** is one thing your Plugin lets other callers ask it to do: a name, a short line, a full description, the input it takes, and whether it changes anything. Maibuk lists the tools of every enabled Plugin, checks each call's input before your Plugin runs, starts your Plugin only when a tool is called, and hands back the text your Plugin answers with. The tool runs with your Plugin's own Plugin Permissions, and with nothing more.

This page shows how to add one tool. It covers the host side. An Agent reaching a tool through the MCP Server is one caller among others, and nothing in a tool declaration is specific to MCP.

## Declare the tool

A tool goes in `contributes.tools` in `manifest.json`. Declaring a tool needs no Plugin Permission, and it needs no MCP code.

```json
{
  "manifestVersion": 1,
  "id": "word-tools",
  "name": "Word Tools",
  "description": "Counts the words in text a caller sends.",
  "author": "Your name",
  "version": "0.1.0",
  "apiVersion": "^0.1.29",
  "entry": "index.js",
  "platforms": ["web", "desktop", "android"],
  "lifecycle": "on-demand",
  "defaultLanguage": "en",
  "permissions": { "required": [], "optional": [] },
  "contributes": {
    "tools": [
      {
        "id": "countWords",
        "summary": "Counts the words in a piece of text.",
        "description": "Pass the text in text. Answers with the number of words as a sentence. Changes nothing.",
        "input": {
          "type": "object",
          "properties": { "text": { "type": "string", "maxLength": 50000 } },
          "required": ["text"],
          "additionalProperties": false
        },
        "writes": false
      }
    ]
  }
}
```

Each entry takes these fields:

- `id`: the Plugin-local id. It is camelCase, starts with a lowercase letter, and is at most 48 characters long. `count_words` is refused. The full id is `plugin.<pluginId>.<id>`, here `plugin.word-tools.countWords`. Ids are unique within the Plugin.
- `summary`: one line, at most 120 characters. A list of tools shows it. A line break is refused.
- `description`: everything a caller needs to use the tool. A caller reads it once it has chosen the tool. It must not be empty.
- `input`: a JSON Schema whose `type` is `"object"`. Maibuk checks every call against it before your Plugin runs. Conditional schemas (`if`, `then`, `else`) and any `$ref` that is not a local `#/...` reference are refused when the manifest is checked, which packaging does too. A Plugin declares at most 50 tools.
- `writes`: `true` or `false`. Whether the tool changes anything. This is your word. Maibuk passes it on and does not check it.

Set `"apiVersion": "^0.1.29"`, as the example does. A host older than 0.1.29 then refuses the Plugin with the usual compatibility message, rather than loading it without its tools. See [packaging.md](packaging.md) for how ranges work before 1.0.

## Answer the call

Your Plugin answers host requests through `onHostRequest`. `toolRequests` from `@maibuk/plugin-sdk` takes one handler per tool, keyed by the local id, and hands every other request on.

`plugin.ts` in the Plugin's source folder:

```ts
import { toolRequests, type PluginClient } from "@maibuk/plugin-sdk";

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

export function start(client: PluginClient): void {
  client.onHostRequest(
    toolRequests({
      countWords: ({ text }: { text: string }) => `${countWords(text)} words.`,
    })
  );
}
```

A handler takes the input the host checked, and returns the answer as a string, or a promise of one. Return text only.

The template's `index.tsx` calls `start(client, servePluginUi)`. This Plugin draws no page, so change that call to `start(createPluginClient(port))`. Keep the template's first import, from `@maibuk/plugin-sdk/worker-ui`, above the others. The comment in that file says why.

If the Plugin also draws pages, do not call `onHostRequest` yourself. Pass the handler to `servePluginUi` as its `onHostRequest` option. `onHostRequest` keeps one handler, so a second call replaces the first.

## What happens on a call

When a caller asks for a tool, the host does these steps in order:

1. It finds the tool by its full id. An unknown id is refused.
2. It checks the input against the tool's schema. A mismatch is refused before your Plugin runs, so your handler never sees bad input.
3. It starts your Plugin if the Plugin is not running. The start counts toward the 30 seconds.
4. It sends the call to your Plugin, which runs the handler with your Plugin's own Plugin Permissions.
5. It takes the answer, which must be text of at most 50,000 characters.

Your Plugin does not run at all until step 3, and it runs only for a call. Listing tools starts nothing.

## When a call fails

The caller gets a `PluginApiError` with one of these codes:

| Case | Code | Message |
| --- | --- | --- |
| No tool with that id | `invalid-params` | `No Plugin Tool <id> is available` |
| Input does not match the schema | `invalid-params` | Up to five problems, each as `path: reason`, joined by `; `. A missing field has an empty path. |
| The caller lacks `plugin-tools` | `permission-denied` | `Needs the Plugin Permission plugin-tools` |
| The handler throws | `internal-error` | `<Plugin name> could not run <full id>: <the error message>` |
| The answer is not text | `internal-error` | `... it did not answer with text` |
| The answer is over 50,000 characters | `internal-error` | `... its answer has <n> characters, over the limit of 50000` |
| No answer within 30 seconds, start included | `internal-error` | `... it did not answer within 30 seconds` |
| The Plugin cannot start | `internal-error` | `... it could not start` |
| Your handler reports the Library is unavailable | `library-unavailable` | passed through |

The `...` stands for the `<Plugin name> could not run <full id>:` prefix. Every internal failure uses that prefix, so a caller can tell which tool failed.

## Long answers

The answer is one string of at most 50,000 characters. For more, page it. Take an optional `cursor` in the input, return one page, and end the text with the cursor for the next page.

```ts
// input: { cursor?: number }, a page of 200 rows
const start = input.cursor ?? 0;
const rows = allRows.slice(start, start + 200);
const next = start + 200 < allRows.length ? start + 200 : null;
return rows.join("\n") + (next === null ? "" : `\nNext cursor: ${next}`);
```

Say in `description` how to pass the cursor back.

## The writes flag

`writes` is the Plugin's own word about the tool, and Maibuk shows it to callers. ADR 0098 says the MCP Server hides writing tools from an Agent that has no `library:write`, and the host does not enforce that for you. Set `writes: true` for any tool that changes data, so a caller can tell.

## Testing a tool

In a test, `host.callTool(localId, input)` runs one of the Plugin's own tools and resolves with its text. It throws the same `PluginApiError` codes as the table above. It runs as Maibuk and does not check the `plugin-tools` grant, so a test of the answer needs no grant.

```ts
import { createPluginClient } from "@maibuk/plugin-sdk";
import { createTestHost } from "@maibuk/plugin-test-kit";
import { start } from "./plugin";
import manifest from "./manifest.json";

it("counts three words", async () => {
  const host = createTestHost({ manifest: manifest as unknown as TestManifest });
  try {
    start(createPluginClient(host.port));
    expect(await host.callTool("countWords", { text: "one two three" })).toBe("3 words.");
  } finally {
    await host.stop();
  }
});
```

To test a caller, give the test host a manifest that declares `plugin-tools` and grant it, then call through the Plugin client. `host.connectPlugins(plugins)` sets which other Plugins the caller can reach. Each entry is a `manifest` and a `start()` that returns that Plugin's test host. Calling `connectPlugins` also sends `tools.changed` to the caller. See [testing.md](testing.md#plugin-tools).

## The caller's side

A Plugin that lists or calls tools declares the Plugin Permission in its manifest, and the author grants it in Settings → Plugins:

```json
"permissions": { "required": [], "optional": ["plugin-tools"] }
```

The methods, all on the Plugin client, are:

- `client.tools.list({})`: the tools of every enabled Plugin that runs on this platform, as their manifests declare them. Each item has `id` (the full id), `pluginId`, `pluginName`, `summary`, `description`, `input` (the schema), and `writes`. It starts no Plugin.
- `client.tools.call({ id, input })`: runs one tool and resolves with `{ text }`. Pass the full `id` from `tools.list`. Checks and failures are the ones in the tables above.

The event `tools.changed` arrives with an empty payload when a Plugin is turned on, turned off, updated, or removed. Call `tools.list` again when it arrives. The host sends it only to Plugins that are running, so a Plugin that starts later reads the list when it starts.

```ts
const client = createPluginClient(port);
await client.on("tools.changed", () => refresh());
const tools = await client.tools.list({});
const answer = await client.tools.call({ id: tools[0].id, input: { text: "a b" } });
```

A subscription needs the `plugin-tools` grant. Without it, `client.on("tools.changed", ...)` rejects with `permission-denied` and drops the listener. Once the author grants the Permission, call `client.on` again.

For every method's input and output, see [api-reference.md](api-reference.md).
