import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import {
  FETCH_BYTES_SCHEMA_DESCRIPTION,
  PLUGIN_API_EVENTS,
  PLUGIN_API_NAMESPACES,
  PLUGIN_API_RESERVED_NAMESPACES,
  PLUGIN_API_TABLE,
  defineApiEvent,
  defineApiRow,
  inputJsonSchema,
  outputJsonSchema,
  payloadJsonSchema,
  projectMcpTools,
} from "@/features/plugins/api-table";
import { BOOK_STATUSES } from "@/features/books/types";
import {
  jsonSchemaToTypeScript,
  renderPluginApiDocs,
  renderPluginApiTypes,
} from "@/features/plugins/api-codegen";
import { createPluginBroker } from "@/features/plugins/broker";
import { PLUGIN_PERMISSION_NAMES } from "@/features/plugins/manifest-validate";
import type { BulkSignal, Change, ChangeEntity } from "@/features/sync/change-feed";
import type {
  PluginApiEventId,
  PluginApiEventRow,
  PluginApiEvents,
  PluginApiHandlers,
  PluginApiMethodId,
  PluginApiRow,
  PluginApiStreamingMethodId,
  PluginApiTable,
  PluginPermissionId,
} from "@/features/plugins/types";
import {
  PLUGIN_API_BLOB_METHODS,
  PLUGIN_API_EVENT_IDS,
  PLUGIN_API_METHODS,
  PLUGIN_API_STREAMING_METHODS,
  type PluginApiEvents as GeneratedEvents,
  type PluginApi,
  type PluginApiMethods,
} from "@/plugin-sdk/api.generated";

const UNGATED = new Set([
  "storage",
  "navigation",
  "language",
  "lookup",
  "appearance",
  "fonts",
  "permissions",
  "toolbar",
  "keys",
]);

describe("PLUGIN_API_TABLE", () => {
  it("names every method <namespace>.<verb> with unique ids", () => {
    const ids = PLUGIN_API_TABLE.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z][a-zA-Z]*(\.[a-z][a-zA-Z]*)+$/);
      expect(PLUGIN_API_NAMESPACES).toContain(id.split(".")[0]);
    }
  });

  it("declares no row in a reserved namespace", () => {
    expect(PLUGIN_API_RESERVED_NAMESPACES).toEqual(["process"]);
    for (const row of PLUGIN_API_TABLE) {
      expect(PLUGIN_API_RESERVED_NAMESPACES).not.toContain(row.id.split(".")[0]);
    }
  });

  it("gates every method by one Plugin Permission, except the ungated namespaces", () => {
    for (const row of PLUGIN_API_TABLE) {
      const namespace = row.id.split(".")[0];
      if (namespace === "notifications") {
        expect(row.permission, row.id).toBe(
          row.id === "notifications.show" ? null : "system-notifications"
        );
      } else if (UNGATED.has(namespace)) {
        expect(row.permission, row.id).toBeNull();
      } else if (namespace === "network") {
        expect(row.permission, row.id).toBe(
          row.id === "network.requestHost" ? "hosts:request" : "network"
        );
      } else {
        expect(PLUGIN_PERMISSION_NAMES, row.id).toContain(row.permission);
      }
    }
  });

  it("puts reads under library:read and writes under library:write", () => {
    for (const row of PLUGIN_API_TABLE.filter((r) => r.id.startsWith("library."))) {
      expect(row.permission, row.id).toBe(row.effect === "read" ? "library:read" : "library:write");
      expect(row.requiresLibrary, row.id).toBe(true);
    }
  });

  it("keeps Echoes read-only: highlights need editor:decorate, never editor:write", () => {
    const highlights = PLUGIN_API_TABLE.find((r) => r.id === "editor.setHighlights");
    expect(highlights?.permission).toBe("editor:decorate");
  });

  it("rate-limits notifications to one per 5 s", () => {
    const show = PLUGIN_API_TABLE.find((r) => r.id === "notifications.show");
    expect(show?.minIntervalMs).toBe(5000);
  });

  it("reads the resolved color scheme and applied E-ink Mode with no permission (#942)", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "appearance.get");
    if (!row) throw new Error("appearance.get is missing from the table");
    expect(row.permission).toBeNull();
    expect(row.effect).toBe("read");
    expect(row.output.safeParse({ colorScheme: "dark", eink: true }).success).toBe(true);
    expect(row.output.safeParse({ colorScheme: "system", eink: true }).success).toBe(false);
    expect(
      row.output.safeParse({ colorScheme: "light", eink: false, motion: "reduce" }).success
    ).toBe(false);
  });

  it("describes every method and takes an object as input", () => {
    for (const row of PLUGIN_API_TABLE) {
      expect(row.description.length, row.id).toBeGreaterThan(10);
      expect(inputJsonSchema(row).type, row.id).toBe("object");
    }
  });

  it("emits JSON Schema for every input and output", () => {
    for (const row of PLUGIN_API_TABLE) {
      expect(() => inputJsonSchema(row)).not.toThrow();
      expect(() => outputJsonSchema(row)).not.toThrow();
    }
  });

  it("streams the network.fetch response body in chunks", () => {
    const streaming = PLUGIN_API_TABLE.filter((row) => "chunk" in row && row.chunk);
    expect(streaming.map((row) => row.id)).toEqual(["network.fetch"]);
  });

  it("carries the Book and Chapter fields the author edits (#588)", () => {
    const bookRow = PLUGIN_API_TABLE.find((row) => row.id === "library.books.list");
    expect(propertyNames(outputJsonSchema(bookRow!))).toEqual(
      expect.arrayContaining(["genre", "status", "targetWordCount"])
    );
    const chapterRow = PLUGIN_API_TABLE.find((row) => row.id === "library.chapters.list");
    expect(propertyNames(outputJsonSchema(chapterRow!))).toEqual(
      expect.arrayContaining(["chapterType", "status"])
    );
  });

  it("takes an optional expectedUpdatedAt on library.chapters.updateContent", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "library.chapters.updateContent");
    const input = inputJsonSchema(row!);
    expect(input.required).toEqual(["chapterId", "content"]);
    const properties = input.properties as Record<string, { type?: string }>;
    expect(properties.expectedUpdatedAt.type).toBe("number");
  });

  it("takes an optional expectedUpdatedAt on library.notes.update", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "library.notes.update");
    const input = inputJsonSchema(row!);
    expect(input.required).toEqual(["noteId"]);
    const properties = input.properties as Record<string, { type?: string }>;
    expect(properties.expectedUpdatedAt.type).toBe("number");
  });

  it("takes optional Tags on library.notes.create", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "library.notes.create");
    const input = inputJsonSchema(row!);
    expect(input.required).toEqual(["title"]);
    const properties = input.properties as Record<string, { type?: string }>;
    expect(properties.tags.type).toBe("array");
  });

  it("takes every Book detail as an optional enum-checked field, with the Book id required", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "library.books.update");
    const input = inputJsonSchema(row!);
    expect(input.required).toEqual(["bookId"]);
    const properties = input.properties as Record<string, { enum?: string[] }>;
    expect(properties.status.enum).toEqual([...BOOK_STATUSES]);
    expect(properties).toHaveProperty("title");
    expect(properties).toHaveProperty("authorName");
    expect(properties).toHaveProperty("genre");
    expect(properties).toHaveProperty("targetWordCount");
  });

  it("gates files.save by files:save, needs the author's action, and takes one blob message", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "files.save");
    if (!row) throw new Error("files.save is missing from the table");

    expect(row.permission).toBe("files:save");
    expect(row.effect).toBe("write");
    expect(row.requiresUserAction).toBe(true);
    expect(row.acceptsBlob).toBe(true);
    expect(inputJsonSchema(row).required).toEqual(["name", "mimeType"]);
  });

  it("returns either saved or cancelled from files.save", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "files.save");
    expect(row?.output.safeParse({ status: "saved" }).success).toBe(true);
    expect(row?.output.safeParse({ status: "cancelled" }).success).toBe(true);
    expect(row?.output.safeParse({ status: "failed" }).success).toBe(false);
  });
});

describe("Canvas write rows (#1457)", () => {
  const row = (id: string) => {
    const found = PLUGIN_API_TABLE.find((entry) => entry.id === id);
    if (!found) throw new Error(`${id} is missing from the table`);
    return found;
  };

  const base = { canvasId: "cv1", expectedUpdatedAt: 1000, position: { x: 1, y: 2 } };
  const validAdds = [
    { ...base, kind: "text", content: { text: "Hi" } },
    { ...base, kind: "reference", source: "note", targetId: "n1" },
    { ...base, kind: "image", bytes: new ArrayBuffer(4) },
    { ...base, kind: "label", text: "Label" },
    { ...base, kind: "widget", html: "<p>Hi</p>", permissions: { network: true } },
  ];

  it("accepts a valid Canvas node add for each kind", () => {
    const add = row("library.canvases.nodes.add");
    for (const input of validAdds) {
      expect(add.input.safeParse(input).success, JSON.stringify(input.kind)).toBe(true);
    }
  });

  it("refuses an unknown Canvas node kind and a non-ArrayBuffer image bytes value", () => {
    const add = row("library.canvases.nodes.add");
    expect(add.input.safeParse({ ...base, kind: "drawing" }).success).toBe(false);
    expect(
      add.input.safeParse({ ...base, kind: "image", bytes: new Uint8Array([1, 2]) }).success
    ).toBe(false);

    const target = { canvasId: base.canvasId, expectedUpdatedAt: base.expectedUpdatedAt };
    const update = row("library.canvases.nodes.update");
    expect(
      update.input.safeParse({ ...target, nodeId: "n1", patch: { kind: "drawing" } }).success
    ).toBe(false);
    expect(
      update.input.safeParse({
        ...target,
        nodeId: "n1",
        patch: { kind: "image", bytes: new Uint8Array([1, 2]) },
      }).success
    ).toBe(false);
  });

  it("requires expectedUpdatedAt on every Canvas write row", () => {
    const target = { canvasId: base.canvasId, expectedUpdatedAt: base.expectedUpdatedAt };
    const inputs: Record<string, Record<string, unknown>> = {
      "library.canvases.nodes.add": validAdds[0],
      "library.canvases.nodes.update": { ...target, nodeId: "n1", patch: { kind: "text" } },
      "library.canvases.nodes.remove": { ...target, nodeId: "n1" },
      "library.canvases.edges.add": { ...target, source: "n1", target: "n2" },
      "library.canvases.edges.update": { ...target, edgeId: "e1", patch: { label: "x" } },
      "library.canvases.edges.remove": { ...target, edgeId: "e1" },
    };
    for (const [id, input] of Object.entries(inputs)) {
      const schema = row(id).input;
      expect(schema.safeParse(input).success, id).toBe(true);
      const { expectedUpdatedAt: _omit, ...withoutTimestamp } = input;
      expect(schema.safeParse(withoutTimestamp).success, `${id} without timestamp`).toBe(false);
    }
  });
});

describe("Canvas create, update, and delete rows (#1483)", () => {
  const row = (id: string) => {
    const found = PLUGIN_API_TABLE.find((entry) => entry.id === id);
    if (!found) throw new Error(`${id} is missing from the table`);
    return found;
  };
  const target = { canvasId: "cv1", expectedUpdatedAt: 1000 };

  it("lists the three rows as library writes", () => {
    for (const id of [
      "library.canvases.create",
      "library.canvases.update",
      "library.canvases.delete",
    ]) {
      const entry = row(id);
      expect(entry.effect, id).toBe("write");
      expect(entry.permission, id).toBe("library:write");
      expect(entry.requiresLibrary, id).toBe(true);
    }
  });

  it("accepts a title-less create and refuses unknown fields", () => {
    const create = row("library.canvases.create");
    expect(create.input.safeParse({}).success).toBe(true);
    expect(create.input.safeParse({ title: "Board" }).success).toBe(true);
    expect(create.input.safeParse({ unknown: true }).success).toBe(false);
    expect(create.output.safeParse({ id: "cv2", updatedAt: 2000 }).success).toBe(true);
    expect(create.output.safeParse({ id: "cv2" }).success).toBe(false);
  });

  it("requires canvasId, expectedUpdatedAt, and title on update, refusing unknown fields", () => {
    const update = row("library.canvases.update");
    expect(update.input.safeParse({ ...target, title: "Renamed" }).success).toBe(true);
    expect(update.input.safeParse({ ...target }).success).toBe(false);
    expect(update.input.safeParse({ canvasId: "cv1", title: "Renamed" }).success).toBe(false);
    expect(update.input.safeParse({ ...target, title: "Renamed", extra: 1 }).success).toBe(false);
    expect(update.output.safeParse({ id: "cv1", updatedAt: 2000 }).success).toBe(true);
    expect(update.output.safeParse({ id: "cv1" }).success).toBe(false);
  });

  it("requires canvasId and expectedUpdatedAt on delete, refusing unknown fields", () => {
    const remove = row("library.canvases.delete");
    expect(remove.input.safeParse(target).success).toBe(true);
    expect(remove.input.safeParse({ canvasId: "cv1" }).success).toBe(false);
    expect(remove.input.safeParse({ expectedUpdatedAt: 1000 }).success).toBe(false);
    expect(remove.input.safeParse({ ...target, extra: 1 }).success).toBe(false);
    expect(remove.output.safeParse(null).success).toBe(true);
    expect(remove.output.safeParse({ ok: true }).success).toBe(false);
  });
});

function propertyNames(schema: unknown): string[] {
  if (typeof schema !== "object" || schema === null) return [];
  const own = Object.keys((schema as { properties?: object }).properties ?? {});
  return [...own, ...Object.values(schema).flatMap(propertyNames)];
}

describe("PLUGIN_API_EVENTS", () => {
  it("lists the events: library, availability, language, appearance, the return target, the endpoint address, permissions, dropped files, the two editor events, and Plugin Tools", () => {
    expect(PLUGIN_API_EVENTS.map((event) => event.id)).toEqual([
      "library.changed",
      "library.availabilityChanged",
      "language.changed",
      "appearance.changed",
      "navigation.returnTargetChanged",
      "endpoint.addressChanged",
      "permissions.changed",
      "files.dropped",
      "editor.contentChanged",
      "editor.focusChanged",
      "tools.changed",
    ]);
  });

  it("gates each event by its namespace's read permission, availability, language, and permissions by none, files by pick, the endpoint by serve, and Plugin Tools by plugin-tools", () => {
    for (const event of PLUGIN_API_EVENTS) {
      const namespace = event.id.split(".")[0];
      expect(PLUGIN_API_NAMESPACES).toContain(namespace);
      const ungated =
        event.id === "library.availabilityChanged" ||
        event.id === "language.changed" ||
        event.id === "appearance.changed" ||
        event.id === "navigation.returnTargetChanged" ||
        event.id === "permissions.changed";
      const expected = ungated
        ? null
        : namespace === "endpoint"
          ? "serve"
          : event.id === "files.dropped"
            ? "files:pick"
            : event.id === "tools.changed"
              ? "plugin-tools"
              : `${namespace}:read`;
      expect(event.permission, event.id).toBe(expected);
    }
  });

  it("carries exactly the resolved scheme and the applied E-ink Mode on appearance.changed (#942)", () => {
    const event = PLUGIN_API_EVENTS.find((entry) => entry.id === "appearance.changed");
    if (!event) throw new Error("appearance.changed is missing from the table");
    expect(event.permission).toBeNull();
    expect(event.replays).toBe(true);
    expect(event.payload.safeParse({ colorScheme: "dark", eink: true }).success).toBe(true);
    expect(event.payload.safeParse({ colorScheme: "system", eink: true }).success).toBe(false);
    expect(
      event.payload.safeParse({ colorScheme: "dark", eink: true, motion: "reduce" }).success
    ).toBe(false);
  });

  it("carries ids only, never content", () => {
    for (const event of PLUGIN_API_EVENTS) {
      const names = propertyNames(payloadJsonSchema(event));
      for (const forbidden of ["content", "text", "html", "title"]) {
        expect(names, event.id).not.toContain(forbidden);
      }
    }
  });
});

describe("projectMcpTools()", () => {
  const tools = projectMcpTools(PLUGIN_API_TABLE);

  it("emits one MCP-style tool per method", () => {
    expect(tools.map((t) => t.name)).toEqual(PLUGIN_API_TABLE.map((r) => r.id));
  });

  it("uses names and schemas an MCP client accepts", () => {
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema).not.toHaveProperty("$schema");
      expect(tool.outputSchema.type).toBe("object");
    }
  });

  it("wraps a non-object output as { result } and keeps object outputs as they are", () => {
    const list = tools.find((t) => t.name === "library.books.list");
    expect(list?.outputSchema.required).toEqual(["result"]);
    expect((list?.outputSchema.properties as any)?.result.type).toBe("array");
    const create = tools.find((t) => t.name === "library.notes.create");
    expect(create?.outputSchema.properties).toHaveProperty("noteId");
  });

  it("marks reads read-only and writes not", () => {
    const books = tools.find((t) => t.name === "library.books.list");
    const update = tools.find((t) => t.name === "library.chapters.updateContent");
    expect(books?.annotations).toEqual({ readOnlyHint: true });
    expect(update?.annotations).toEqual({ readOnlyHint: false });
  });
});

describe("generated SDK files", () => {
  it("api.generated.ts is exactly what the generator emits (run pnpm generate:plugin-api)", () => {
    const committed = readFileSync("src/plugin-sdk/api.generated.ts", "utf8");
    expect(committed).toBe(renderPluginApiTypes(PLUGIN_API_TABLE));
  });

  it("api-reference.md is exactly what the generator emits (run pnpm generate:plugin-api)", () => {
    const committed = readFileSync("docs/plugins/api-reference.md", "utf8");
    expect(committed).toBe(renderPluginApiDocs(PLUGIN_API_TABLE));
  });

  it("lists every table method, streaming method, and event at runtime for the SDK client", () => {
    expect([...PLUGIN_API_METHODS]).toEqual(PLUGIN_API_TABLE.map((r) => r.id));
    expect([...PLUGIN_API_STREAMING_METHODS]).toEqual(["network.fetch"]);
    expect([...PLUGIN_API_BLOB_METHODS]).toEqual(["files.save"]);
    expect([...PLUGIN_API_EVENT_IDS]).toEqual(PLUGIN_API_EVENTS.map((e) => e.id));
  });

  it("gives the SDK input an extra bytes field for a blob method, and names it in the docs", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "files.save")!;
    const types = renderPluginApiTypes(PLUGIN_API_TABLE);
    expect(types).toContain("bytes: Uint8Array | Blob | AsyncIterable<Uint8Array>;");
    expect(types).toContain("name: string;");
    expect(types).toContain("mimeType: string;");
    expect(inputJsonSchema(row).properties).not.toHaveProperty("bytes");

    const docs = renderPluginApiDocs(PLUGIN_API_TABLE);
    expect(docs).toContain("### `files.save`");
    expect(docs).toContain("AsyncIterable<Uint8Array>");
  });

  it("renders the network.fetch bytes chunk as an ArrayBuffer (#1454)", () => {
    const types = renderPluginApiTypes(PLUGIN_API_TABLE);
    expect(types).toContain("bytes: ArrayBuffer;");
    expect(
      jsonSchemaToTypeScript({ type: "object", description: FETCH_BYTES_SCHEMA_DESCRIPTION }, "")
    ).toBe("ArrayBuffer");
  });
});

describe("files.pick folder option (#947)", () => {
  type Grant = { grant: string; name: string; size: number };
  type FilesPick = PluginApi["files"]["pick"];

  type PickResult<Params> = FilesPick extends {
    (params: infer FolderParams): infer FolderResult;
    (params: infer MultipleParams): infer MultipleResult;
    (params: infer FileParams): infer FileResult;
    (params: infer AnyParams): infer AnyResult;
  }
    ? Params extends FolderParams
      ? FolderResult
      : Params extends MultipleParams
        ? MultipleResult
        : Params extends FileParams
          ? FileResult
          : Params extends AnyParams
            ? AnyResult
            : never
    : never;

  type OrderedPickParams = FilesPick extends {
    (params: infer FolderParams): unknown;
    (params: infer MultipleParams): unknown;
    (params: infer FileParams): unknown;
    (params: infer AnyParams): unknown;
  }
    ? [FolderParams, MultipleParams, FileParams, AnyParams]
    : never;

  it("orders the overloads folder, multiple, file, then the general one", () => {
    expectTypeOf<OrderedPickParams>().toEqualTypeOf<
      [
        PluginApiMethods["files.pick"]["input"] & { folder: true },
        PluginApiMethods["files.pick"]["input"] & { multiple: true },
        PluginApiMethods["files.pick"]["input"] & { folder?: false; multiple?: false },
        PluginApiMethods["files.pick"]["input"],
      ]
    >();
  });

  it("keeps a file pick's output a File Grant, so an existing caller still typechecks", () => {
    expectTypeOf<PickResult<{ extensions: string[] }>>().resolves.toEqualTypeOf<Grant | null>();
    expectTypeOf<
      PickResult<{ extensions: string[]; folder: false }>
    >().resolves.toEqualTypeOf<Grant | null>();
  });

  it("types a folder pick's output as the folder's name and its grants", () => {
    expectTypeOf<PickResult<{ extensions: string[]; folder: true }>>().resolves.toEqualTypeOf<{
      folder: string;
      grants: Grant[];
    } | null>();
  });

  it("keeps the general overload last: the table's input in, the table's output out", () => {
    expectTypeOf<Parameters<FilesPick>[0]>().toEqualTypeOf<
      PluginApiMethods["files.pick"]["input"]
    >();
    expectTypeOf<ReturnType<FilesPick>>().toEqualTypeOf<
      Promise<PluginApiMethods["files.pick"]["output"]>
    >();
  });

  it("types a multiple pick's output as one grant list, and a folder pick still wins", () => {
    expectTypeOf<PickResult<{ extensions: string[]; multiple: true }>>().resolves.toEqualTypeOf<{
      grants: Grant[];
    } | null>();
    expectTypeOf<
      PickResult<{ extensions: string[]; multiple: true; folder: true }>
    >().resolves.toEqualTypeOf<{
      folder: string;
      grants: Grant[];
    } | null>();
  });

  it("accepts multiple: true on the wire, and a grants list as its output", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "files.pick")!;
    const grant = { grant: "g", name: "a.pdf", size: 1 };
    expect(row.input.safeParse({ extensions: ["pdf"], multiple: true }).success).toBe(true);
    expect(row.output.safeParse({ grants: [grant, { ...grant, grant: "h" }] }).success).toBe(true);
    expect(row.output.safeParse({ grants: [grant], extra: 1 }).success).toBe(false);
  });

  it("accepts both shapes on the wire, and refuses a folder pick missing its grants", () => {
    const row = PLUGIN_API_TABLE.find((entry) => entry.id === "files.pick")!;
    const grant = { grant: "g", name: "a.pdf", size: 1 };
    expect(row.output.safeParse(grant).success).toBe(true);
    expect(row.output.safeParse({ folder: "Books", grants: [grant] }).success).toBe(true);
    expect(row.output.safeParse(null).success).toBe(true);
    expect(row.output.safeParse({ folder: "Books" }).success).toBe(false);
    expect(row.input.safeParse({ extensions: ["pdf"], folder: true }).success).toBe(true);
  });
});

describe("SDK entry point", () => {
  const BUNDLED_DEPENDENCIES = [
    "react",
    "react-dom",
    "@remote-dom/core",
    "@remote-dom/react",
    "@quilted/threads",
  ];

  it("imports nothing outside src/plugin-sdk/ and its bundled libraries", () => {
    for (const file of readdirSync("src/plugin-sdk")) {
      const source = readFileSync(`src/plugin-sdk/${file}`, "utf8");
      const specifiers = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
      for (const specifier of specifiers) {
        const allowed =
          specifier.startsWith("@/plugin-sdk/") ||
          BUNDLED_DEPENDENCIES.some(
            (dependency) => specifier === dependency || specifier.startsWith(`${dependency}/`)
          );
        expect(allowed, `${file} imports ${specifier}`).toBe(true);
      }
    }
  });
});

describe("adding a row", () => {
  const extra: PluginApiRow = defineApiRow({
    id: "library.books.countWords",
    description: "Counts the words in one Book.",
    input: z.strictObject({ bookId: z.string() }),
    output: z.strictObject({ words: z.int() }),
    permission: "library:read",
    effect: "read",
    requiresLibrary: true,
  });
  const table = [...PLUGIN_API_TABLE, extra];

  it("reaches the SDK types, the docs stub, and the MCP list with no other change", () => {
    const types = renderPluginApiTypes(table);
    expect(types).toContain('"library.books.countWords"');
    expect(types).toMatch(/countWords\(params: PluginApiMethods\["library\.books\.countWords"\]/);
    expect(renderPluginApiDocs(table)).toContain("### `library.books.countWords`");
    expect(projectMcpTools(table).map((t) => t.name)).toContain("library.books.countWords");
  });

  it("reaches the broker's Plugin Permission and schema checks with no other change", async () => {
    const channel = new MessageChannel();
    const granted = new Set<PluginPermissionId>(["library:read"]);
    createPluginBroker({
      pluginId: "fixture",
      port: channel.port1,
      declared: ["library:read"],
      granted: () => granted,
      table,
      handlers: { "library.books.countWords": async () => ({ words: 3 }) } as PluginApiHandlers,
    });
    const send = (id: number, params: unknown) =>
      new Promise<unknown>((resolve) => {
        channel.port2.onmessage = (event) => resolve(event.data);
        channel.port2.postMessage(
          JSON.stringify({ kind: "call", id, method: "library.books.countWords", params })
        );
      });
    try {
      expect(await send(1, { bookId: "b1" })).toEqual({
        kind: "result",
        id: 1,
        ok: true,
        result: { words: 3 },
      });
      expect(await send(2, {})).toMatchObject({ ok: false, error: { code: "invalid-params" } });
      granted.clear();
      expect(await send(3, { bookId: "b1" })).toMatchObject({
        ok: false,
        error: { code: "permission-denied", permission: "library:read" },
      });
    } finally {
      channel.port1.close();
      channel.port2.close();
    }
  });
});

describe("adding an event", () => {
  const extra: PluginApiEventRow = defineApiEvent({
    id: "library.bookOpened",
    description: "A Book was opened in the editor.",
    payload: z.strictObject({ bookId: z.string() }),
    permission: "library:read",
  });
  const events = [...PLUGIN_API_EVENTS, extra];

  it("reaches the SDK types and the docs stub with no other change", () => {
    const types = renderPluginApiTypes(PLUGIN_API_TABLE, events);
    expect(types).toContain('"library.bookOpened": {\n    bookId: string;\n  };');
    expect(renderPluginApiDocs(PLUGIN_API_TABLE, events)).toContain("### `library.bookOpened`");
  });

  it("reaches the broker's subscription and Plugin Permission checks with no other change", async () => {
    const channel = new MessageChannel();
    const granted = new Set<PluginPermissionId>(["library:read"]);
    const broker = createPluginBroker({
      pluginId: "fixture",
      port: channel.port1,
      declared: ["library:read"],
      granted: () => granted,
      events,
    });
    const next = () =>
      new Promise<unknown>((resolve) => {
        channel.port2.onmessage = (message) => resolve(message.data);
      });
    const send = (id: number, event: string) => {
      const reply = next();
      channel.port2.postMessage(JSON.stringify({ kind: "subscribe", id, event }));
      return reply;
    };
    const emit = broker.emit as (event: string, payload: unknown) => boolean;
    try {
      expect(await send(1, "library.bookOpened")).toMatchObject({ id: 1, ok: true });
      const delivered = next();
      expect(emit("library.bookOpened", { bookId: "b1" })).toBe(true);
      expect(await delivered).toEqual({
        kind: "event",
        event: "library.bookOpened",
        payload: { bookId: "b1" },
      });
      granted.clear();
      expect(emit("library.bookOpened", { bookId: "b1" })).toBe(false);
      expect(await send(2, "library.bookOpened")).toMatchObject({
        ok: false,
        error: { code: "permission-denied", permission: "library:read" },
      });
    } finally {
      channel.port1.close();
      channel.port2.close();
    }
  });
});

describe("jsonSchemaToTypeScript()", () => {
  const ts = (schema: z.ZodType) =>
    jsonSchemaToTypeScript(z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>, "");

  it("maps primitives, literals, enums, and null", () => {
    expect(ts(z.string())).toBe("string");
    expect(ts(z.int())).toBe("number");
    expect(ts(z.number())).toBe("number");
    expect(ts(z.boolean())).toBe("boolean");
    expect(ts(z.null())).toBe("null");
    expect(ts(z.literal("ok"))).toBe('"ok"');
    expect(ts(z.enum(["a", "b"]))).toBe('"a" | "b"');
    expect(ts(z.unknown())).toBe("unknown");
  });

  it("maps arrays, records, unions, and nullable values", () => {
    expect(ts(z.array(z.string()))).toBe("string[]");
    expect(ts(z.array(z.union([z.string(), z.number()])))).toBe("(string | number)[]");
    expect(ts(z.record(z.string(), z.string()))).toBe("Record<string, string>");
    expect(ts(z.string().nullable())).toBe("string | null");
    expect(jsonSchemaToTypeScript({ type: ["integer", "null"] }, "")).toBe("number | null");
  });

  it("parenthesizes an array of a union of objects, so only the array binds", () => {
    const out = ts(
      z.array(z.union([z.strictObject({ a: z.string() }), z.strictObject({ b: z.number() })]))
    );
    expect(out.startsWith("(")).toBe(true);
    expect(out.endsWith(")[]")).toBe(true);
  });

  it("maps objects with optional keys and descriptions as doc comments", () => {
    const out = ts(z.strictObject({ a: z.string().describe("The a."), b: z.int().optional() }));
    expect(out).toBe("{\n  /** The a. */\n  a: string;\n  b?: number;\n}");
    expect(ts(z.strictObject({}))).toBe("Record<string, never>");
  });

  it("refuses a keyword it does not translate, so a new row cannot silently lose types", () => {
    expect(() => jsonSchemaToTypeScript({ $ref: "#/$defs/x" }, "")).toThrow(/\$ref/);
    expect(() => jsonSchemaToTypeScript({ type: "string", pattern: "^a" }, "")).not.toThrow();
    expect(() => jsonSchemaToTypeScript({ allOf: [] }, "")).toThrow(/allOf/);
  });
});

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type RowOf<M extends PluginApiMethodId> = Extract<PluginApiTable[number], { id: M }>;
type BlobMethodId = (typeof PLUGIN_API_BLOB_METHODS)[number];
type SdkInput<M extends PluginApiMethodId> = M extends BlobMethodId
  ? z.input<RowOf<M>["input"]> & { bytes: Uint8Array | Blob | AsyncIterable<Uint8Array> }
  : z.input<RowOf<M>["input"]>;

type InputMismatch = {
  [M in PluginApiMethodId]: Same<PluginApiMethods[M]["input"], SdkInput<M>> extends true
    ? never
    : M;
}[PluginApiMethodId];
type OutputMismatch = {
  [M in PluginApiMethodId]: Same<
    PluginApiMethods[M]["output"],
    z.output<RowOf<M>["output"]>
  > extends true
    ? never
    : M;
}[PluginApiMethodId];

type ChunkMismatch = {
  [M in PluginApiStreamingMethodId]: Same<
    PluginApiMethods[M] extends { chunk: infer C } ? C : never,
    z.output<NonNullable<RowOf<M>["chunk"]>>
  > extends true
    ? never
    : M;
}[PluginApiStreamingMethodId];
type EventMismatch = {
  [E in PluginApiEventId]: Same<GeneratedEvents[E], PluginApiEventPayloadOf<E>> extends true
    ? never
    : E;
}[PluginApiEventId];
type PluginApiEventPayloadOf<E extends PluginApiEventId> = z.output<
  Extract<PluginApiEvents[number], { id: E }>["payload"]
>;

describe("generated types", () => {
  it("match the Zod rows for every method's input, output, and chunk, and every event", () => {
    expectTypeOf<InputMismatch>().toEqualTypeOf<never>();
    expectTypeOf<OutputMismatch>().toEqualTypeOf<never>();
    expectTypeOf<ChunkMismatch>().toEqualTypeOf<never>();
    expectTypeOf<EventMismatch>().toEqualTypeOf<never>();
    expectTypeOf<PluginApiStreamingMethodId>().toEqualTypeOf<"network.fetch">();
    expectTypeOf<BlobMethodId>().toEqualTypeOf<"files.save">();
  });

  it("pass the Change Feed's own shapes through library.changed, so they cannot drift", () => {
    expectTypeOf<PluginApiEventPayloadOf<"library.changed">>().toEqualTypeOf<
      | {
          [K in keyof Change]: K extends "entity"
            ? Exclude<ChangeEntity, "presentation">
            : Change[K];
        }
      | BulkSignal
    >();
  });
});
