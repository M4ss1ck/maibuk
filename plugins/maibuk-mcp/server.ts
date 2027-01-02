import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { PluginApiMethods, PluginClient } from "@/plugin-sdk";
import type { ActivityRecorder } from "./activity";
import type { WriteGuard } from "./edits";
import {
  LIBRARY_UNAVAILABLE_TEXT,
  READ_ONLY_TEXT,
  errorResult,
  isLibraryUnavailable,
  readOnlyResult,
} from "./library";
import { LIBRARY_TOOLS } from "./library-tools";

const SERVER_INSTRUCTIONS =
  "Maibuk is the author's writing app. Work with their Library (Books, Chapters, Notes, Canvases) and with whatever their Plugins add. Call list_tools to see what is available, get_tool for how to use the ones you need, then call_tool. The list can change: check it before you tell the author something can't be done.";

const LIBRARY_OWNER = "Library";

type JsonSchema = Record<string, unknown>;

interface ListedTool {
  name: string;
  owner: string;
  ownerId: string;
  summary: string;
  description: string;
  schema(): JsonSchema;
  writes: boolean;
  itemOf(input: Record<string, unknown>): string | null;
  run(input: Record<string, unknown>): Promise<CallToolResult>;
}

class InputMismatch extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

function libraryItemOf(input: Record<string, unknown>): string | null {
  for (const key of ["note", "chapter", "book", "canvas"]) {
    const id = input[key];
    if (typeof id === "string" && id !== "") return id;
  }
  return null;
}

function codeOf(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

function libraryTools(client: PluginClient, writeGuard: WriteGuard): ListedTool[] {
  return LIBRARY_TOOLS.map((tool) => ({
    name: tool.name,
    owner: LIBRARY_OWNER,
    ownerId: LIBRARY_OWNER,
    summary: tool.summary,
    description: tool.description,
    schema() {
      const { $schema: _, ...schema } = z.toJSONSchema(tool.input, {
        io: "input",
        override: ({ jsonSchema }) => {
          if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
        },
      });
      return schema;
    },
    writes: tool.writes,
    itemOf: libraryItemOf,
    async run(input) {
      const parsed = tool.input.safeParse(input);
      if (!parsed.success) throw new InputMismatch(describeIssues(parsed.error));
      return tool.run(parsed.data, { client, writeGuard });
    },
  }));
}

function inputRefusal(tool: ListedTool, problem: string): CallToolResult {
  return errorResult(
    `The input for ${tool.name} does not match: ${problem}\ninput schema: ${JSON.stringify(tool.schema())}`
  );
}

function pluginTool(
  client: PluginClient,
  declared: PluginApiMethods["tools.list"]["output"][number]
): ListedTool {
  return {
    name: declared.id,
    owner: declared.pluginName,
    ownerId: declared.pluginId,
    summary: declared.summary,
    description: declared.description,
    schema: () => declared.input,
    writes: declared.writes,
    itemOf: () => null,
    async run(input) {
      try {
        return textResult((await client.tools.call({ id: declared.id, input })).text);
      } catch (error) {
        if (isLibraryUnavailable(error)) return errorResult(LIBRARY_UNAVAILABLE_TEXT);
        const message = error instanceof Error ? error.message : String(error);
        if (codeOf(error) === "invalid-params") throw new InputMismatch(message);
        return errorResult(message);
      }
    },
  };
}

async function pluginTools(client: PluginClient): Promise<ListedTool[] | null> {
  try {
    return (await client.tools.list()).map((declared) => pluginTool(client, declared));
  } catch (error) {
    if (codeOf(error) === "permission-denied") return null;
    throw error;
  }
}

function unknownTool(name: string): string {
  return `No tool is named ${JSON.stringify(name)}; call list_tools to see the available ones.`;
}

function formatList(tools: readonly ListedTool[]): string {
  const groups = new Map<string, string[]>();
  for (const tool of tools) {
    const heading = tool.owner === tool.ownerId ? tool.owner : `${tool.owner} (${tool.ownerId})`;
    const lines = groups.get(heading) ?? [heading];
    lines.push(`- ${tool.name}${tool.writes ? "*" : ""}: ${tool.summary}`);
    groups.set(heading, lines);
  }
  return [...groups.values()].flat().join("\n");
}

function formatTool(tool: ListedTool): string {
  return `${tool.name}${tool.writes ? " (writes)" : ""}\n${tool.description}\ninput schema: ${JSON.stringify(tool.schema())}`;
}

export function buildMcpServer(
  client: PluginClient,
  writeGuard: WriteGuard,
  record: ActivityRecorder,
  canWrite = true
): McpServer {
  const server = new McpServer(
    { name: "maibuk", version: "0.3.0" },
    {
      instructions: SERVER_INSTRUCTIONS,
      capabilities: { tools: { listChanged: true } },
      cacheHints: {
        "tools/list": { ttlMs: 0, cacheScope: "private" },
        "server/discover": { ttlMs: 0, cacheScope: "private" },
      },
    }
  );
  const library = libraryTools(client, writeGuard);

  async function findTools(names: readonly string[]): Promise<Map<string, ListedTool>> {
    const known = new Map(library.map((tool) => [tool.name, tool]));
    if (names.some((name) => !known.has(name))) {
      for (const tool of (await pluginTools(client)) ?? []) known.set(tool.name, tool);
    }
    return known;
  }

  server.registerTool(
    "list_tools",
    {
      description: "List the available tools by owner, one line each. * marks a tool that writes.",
      inputSchema: z.object({ owner: z.string().optional() }),
      annotations: { readOnlyHint: true },
    },
    async ({ owner }) => {
      const fromPlugins = await pluginTools(client);
      const available = [...library, ...(fromPlugins ?? [])].filter(
        (tool) => canWrite || !tool.writes
      );
      const wanted = owner?.trim().toLowerCase() ?? "";
      const listed =
        wanted === ""
          ? available
          : available.filter((tool) =>
              [tool.owner, tool.ownerId].some((name) => name.toLowerCase() === wanted)
            );
      const notes = [
        ...(canWrite ? [] : ["Read-only: the author turned off every tool that writes."]),
        ...(fromPlugins === null
          ? ["The author has not allowed the MCP Server to use other Plugins' tools."]
          : []),
      ];
      if (listed.length === 0) {
        const owners = [...new Set(available.map((tool) => tool.owner))].join(", ");
        const unknownOwner = `No owner is named ${JSON.stringify(owner)}. Owners: ${owners}.`;
        return errorResult([unknownOwner, ...notes].join("\n"));
      }
      return textResult([formatList(listed), ...notes].join("\n"));
    }
  );

  server.registerTool(
    "get_tool",
    {
      description: "Get the full description and input schema of one or more tools.",
      inputSchema: z.object({ names: z.array(z.string()).min(1) }),
      annotations: { readOnlyHint: true },
    },
    async ({ names }) => {
      const wanted = [...new Set(names)];
      const known = await findTools(wanted);
      let found = 0;
      const answers = wanted.map((name) => {
        const tool = known.get(name);
        if (tool === undefined) return unknownTool(name);
        if (tool.writes && !canWrite) return `${name}: ${READ_ONLY_TEXT}`;
        found += 1;
        return formatTool(tool);
      });
      const text = answers.join("\n\n");
      return found === 0 ? errorResult(text) : textResult(text);
    }
  );

  server.registerTool(
    "call_tool",
    {
      description: "Run one tool with the input its schema asks for.",
      inputSchema: z
        .looseObject({ name: z.string(), input: z.unknown().meta({ type: "object" }).optional() })
        .meta({ additionalProperties: false }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ name, input = {}, ...misplaced }) => {
      const tool = (await findTools([name])).get(name);
      if (tool === undefined) return errorResult(unknownTool(name));
      if (tool.writes && !canWrite) return readOnlyResult();
      const stray = Object.keys(misplaced);
      if (stray.length > 0) {
        return inputRefusal(tool, `${stray.join(", ")} must go inside input, not beside name`);
      }
      if (!isRecord(input)) return inputRefusal(tool, "input must be an object");
      const item = tool.itemOf(input);
      try {
        const result = await tool.run(input);
        record({ tool: name, item, result: result.isError === true ? "error" : "ok" });
        return result;
      } catch (error) {
        if (error instanceof InputMismatch) {
          if (!(await findTools([name])).has(name)) return errorResult(unknownTool(name));
          return inputRefusal(tool, error.message);
        }
        record({ tool: name, item, result: "error" });
        throw error;
      }
    }
  );
  return server;
}
