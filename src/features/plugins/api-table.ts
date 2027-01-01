import { z } from "zod";
import { BOOK_STATUSES } from "@/features/books/types";
import { CHAPTER_STATUSES, CHAPTER_TYPES } from "@/features/chapters/types";
import { COMPATIBILITY_SEVERITIES } from "@/features/import/types";
import type { McpToolProjection, PluginApiEventRow, PluginApiRow } from "@/features/plugins/types";
import { FILE_READ_MAX_BYTES } from "@/plugin-sdk/protocol";

export const PLUGIN_API_VERSION = "0.1.29";

export const PLUGIN_API_NAMESPACES = [
  "library",
  "editor",
  "navigation",
  "language",
  "lookup",
  "appearance",
  "fonts",
  "endpoint",
  "permissions",
  "secrets",
  "network",
  "clipboard",
  "notifications",
  "storage",
  "toolbar",
  "files",
  "keys",
  "tools",
] as const;

export const PLUGIN_API_RESERVED_NAMESPACES = ["process"] as const;

export function defineApiRow<
  const Id extends string,
  Input extends z.ZodType,
  Output extends z.ZodType,
  Chunk extends z.ZodType | undefined = undefined,
>(row: PluginApiRow<Id, Input, Output, Chunk>): PluginApiRow<Id, Input, Output, Chunk> {
  return row;
}

export function defineApiEvent<const Id extends string, Payload extends z.ZodType>(
  row: PluginApiEventRow<Id, Payload>
): PluginApiEventRow<Id, Payload> {
  return row;
}

const id = z.string().min(1).max(128);
const timestamp = z.number().describe("Milliseconds since the Unix epoch.");
const none = z.strictObject({});
const ok = z.null();
const pickedFileGrant = z.strictObject({
  grant: z.string().min(1),
  name: z.string(),
  size: z.int(),
});
const pickedFolder = z.strictObject({
  folder: z.string().describe("The picked folder's own name, never its path."),
  grants: z.array(pickedFileGrant).describe("One File Grant per matching file, each once."),
});
const pickedFiles = z.strictObject({
  grants: z
    .array(pickedFileGrant)
    .describe("One File Grant per picked file, in the order the dialog returned them, each once."),
});
const systemNotificationPermission = z.enum(["granted", "denied", "default"]);

export const ARRAY_BUFFER_SCHEMA_DESCRIPTION =
  "ArrayBuffer of the requested bytes; shorter than asked at the end of the file.";

const arrayBuffer = z
  .custom<ArrayBuffer>((value) => value instanceof ArrayBuffer, "ArrayBuffer")
  .describe(ARRAY_BUFFER_SCHEMA_DESCRIPTION);

export const FETCH_BYTES_SCHEMA_DESCRIPTION =
  "ArrayBuffer of the next piece of the response body, at most 64 KB.";

const fetchBytes = z
  .custom<ArrayBuffer>((value) => value instanceof ArrayBuffer, "ArrayBuffer")
  .describe(FETCH_BYTES_SCHEMA_DESCRIPTION);

export const UINT8_ARRAY_SCHEMA_DESCRIPTION = "Uint8Array of the font file's bytes.";

const uint8Array = z
  .custom<Uint8Array>((value) => value instanceof Uint8Array, "Uint8Array")
  .describe(UINT8_ARRAY_SCHEMA_DESCRIPTION);

export const BLOB_BYTES_SCHEMA_DESCRIPTION =
  "The file's bytes: a Uint8Array, a Blob, or an AsyncIterable of Uint8Array pieces. The SDK folds them into one Blob and sends it right after the call (ADR 0040).";

const content = z.strictObject({
  text: z.string().describe("Plain text."),
  html: z.string().describe("Sanitized HTML."),
});

const compatibilityReport = z.strictObject({
  issues: z.array(
    z.strictObject({
      severity: z.enum(COMPATIBILITY_SEVERITIES),
      code: z.string(),
      message: z.string(),
      href: z.string().optional(),
    })
  ),
  summary: z.strictObject({
    blocking: z.int().min(0),
    lossy: z.int().min(0),
    converted: z.int().min(0),
    info: z.int().min(0),
  }),
});

const book = z.strictObject({
  id,
  title: z.string(),
  subtitle: z.string().nullable(),
  authorName: z.string(),
  genre: z.string().nullable().describe("Null when the Book has no Genre."),
  language: z.string(),
  wordCount: z.int(),
  targetWordCount: z.int().nullable().describe("Null when the Book has no Target Word Count."),
  status: z.enum(BOOK_STATUSES),
  updatedAt: timestamp,
});

const chapterSummary = z.strictObject({
  id,
  bookId: id,
  title: z.string(),
  order: z.int(),
  parentId: id.nullable(),
  chapterType: z.enum(CHAPTER_TYPES),
  wordCount: z.int(),
  status: z.enum(CHAPTER_STATUSES),
  updatedAt: timestamp,
});

const noteSummary = z.strictObject({
  id,
  bookId: id.nullable(),
  title: z.string(),
  language: z.string().nullable(),
  tags: z.array(z.string()),
  wordCount: z.int(),
  updatedAt: timestamp,
});

const canvasSummary = z.strictObject({
  id,
  bookId: id.nullable().describe("Always null: a Canvas belongs to no Book."),
  title: z.string(),
  updatedAt: timestamp,
});

const canvasPosition = z.strictObject({ x: z.number(), y: z.number() });

const canvasNodeBase = {
  id,
  position: canvasPosition,
  locked: z.boolean().describe("False unless the node is locked."),
};

const canvasPermissions = z.strictObject({
  network: z.boolean(),
  forms: z.boolean(),
  modals: z.boolean(),
  popups: z.boolean(),
  downloads: z.boolean(),
});

const canvasPermissionsPatch = canvasPermissions.partial();

const canvasFitLimits = z.strictObject({
  minWidth: z.number(),
  maxWidth: z.number(),
  minHeight: z.number(),
  maxHeight: z.number(),
});

const canvasLabelWeight = z.enum(["normal", "bold"]);
const canvasLabelAlign = z.enum(["left", "center", "right"]);
const canvasLabelSizing = z.enum(["auto", "fixed"]);

const canvasNode = z.union([
  z.strictObject({
    ...canvasNodeBase,
    kind: z.literal("text"),
    text: z.string().describe("Plain text."),
    html: z.string().describe("Sanitized HTML."),
    textColor: z.string().optional(),
    backgroundColor: z.string().optional(),
    width: z.number().optional(),
  }),
  z.strictObject({
    ...canvasNodeBase,
    kind: z.literal("reference"),
    source: z.string(),
    targetId: z.string(),
    label: z.string().optional(),
  }),
  z.strictObject({
    ...canvasNodeBase,
    kind: z.literal("image"),
    width: z.number(),
    height: z.number(),
    alt: z.string().optional(),
    fileName: z.string().optional(),
    src: z
      .string()
      .optional()
      .describe("The image's data URL. Present only when includeImageSrc is true."),
  }),
  z.strictObject({
    ...canvasNodeBase,
    kind: z.literal("label"),
    text: z.string(),
    font: z.string(),
    size: z.number(),
    color: z.string().optional(),
    weight: canvasLabelWeight,
    align: canvasLabelAlign,
    sizing: canvasLabelSizing,
    width: z.number(),
    bend: z.number(),
    rotation: z.number(),
  }),
  z.strictObject({
    ...canvasNodeBase,
    kind: z.literal("widget"),
    html: z.string().describe("Raw HTML as stored, not sanitized; treat it as untrusted code."),
    width: z.number(),
    height: z.number(),
    live: z.boolean(),
    permissions: canvasPermissions,
    fitLimits: canvasFitLimits.optional(),
  }),
]);

const canvasEdgeWidth = z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(6)]);
const canvasEdgeLineStyle = z.enum(["solid", "dashed", "dotted"]);

const canvasEdge = z.strictObject({
  id,
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
  label: z.string().optional(),
  directed: z.boolean().optional(),
  color: z.string().optional(),
  width: canvasEdgeWidth.optional(),
  lineStyle: canvasEdgeLineStyle.optional(),
});

const canvasDetail = z.strictObject({
  ...canvasSummary.shape,
  nodes: z
    .array(canvasNode)
    .describe(
      "The Canvas's Text Boxes, Canvas References, Canvas Images, Canvas Labels, and Canvas Widgets."
    ),
  edges: z.array(canvasEdge).describe("The Canvas's Connections."),
});

const range = z.strictObject({
  from: z.int().min(0),
  to: z.int().min(0),
});

const searchSnippet = z.strictObject({
  text: z.string(),
  highlights: z.array(range).describe("[from, to) ranges inside text, in order."),
});

const searchResultBase = {
  title: z.string(),
  snippet: searchSnippet,
  firstMatchOffset: z
    .int()
    .min(0)
    .describe("The first match's offset inside the block the snippet came from."),
  matchCount: z.int().min(1).describe("Total matches across every block of the item."),
};

const searchResult = z.union([
  z.strictObject({
    kind: z.literal("book"),
    bookId: id.describe("Pass to library.books.get."),
    ...searchResultBase,
  }),
  z.strictObject({
    kind: z.literal("chapter"),
    chapterId: id.describe("Pass to library.chapters.get."),
    bookId: id,
    ...searchResultBase,
  }),
  z.strictObject({
    kind: z.literal("note"),
    noteId: id.describe("Pass to library.notes.get."),
    bookId: id.nullable().describe("Null when the Note is Unfiled."),
    ...searchResultBase,
  }),
  z.strictObject({
    kind: z.literal("canvas"),
    canvasId: id.describe("Pass to library.canvases.get."),
    cardId: id
      .optional()
      .describe(
        "The node the snippet came from, matching a node id in library.canvases.get; absent for a title hit."
      ),
    ...searchResultBase,
  }),
]);

const fragment = z
  .union([
    z.strictObject({ text: z.string() }),
    z.strictObject({ html: z.string().describe("Sanitized by the host before it lands.") }),
  ])
  .describe("Plain text, or an HTML fragment the host sanitizes.");

const canvasWriteTarget = {
  canvasId: id,
  expectedUpdatedAt: timestamp.describe(
    "Milliseconds since the Unix epoch: the updatedAt the Plugin read. The write is refused with code conflict if the Canvas changed since, including by the author's typing flushed just before the write."
  ),
};

const canvasNodeWriteTarget = {
  canvasId: id,
  expectedUpdatedAt: timestamp.describe(
    "Milliseconds since the Unix epoch: the updatedAt the Plugin read. The write is refused with code conflict if the Canvas changed since, including by the author's typing flushed just before the write; also refused with conflict when the node is locked."
  ),
};

const canvasNodeAddInput = z
  .union([
    z.strictObject({
      ...canvasWriteTarget,
      position: canvasPosition,
      kind: z.literal("text"),
      content: fragment,
      textColor: z.string().optional(),
      backgroundColor: z.string().optional(),
      width: z.number().optional(),
    }),
    z.strictObject({
      ...canvasWriteTarget,
      position: canvasPosition,
      kind: z.literal("reference"),
      source: z.string(),
      targetId: z.string(),
      label: z.string().optional(),
    }),
    z.strictObject({
      ...canvasWriteTarget,
      position: canvasPosition,
      kind: z.literal("image"),
      bytes: arrayBuffer,
      alt: z.string().optional(),
      fileName: z.string().optional(),
    }),
    z.strictObject({
      ...canvasWriteTarget,
      position: canvasPosition,
      kind: z.literal("label"),
      text: z.string(),
      font: z.string().optional(),
      size: z.number().optional(),
      color: z.string().optional(),
      weight: canvasLabelWeight.optional(),
      align: canvasLabelAlign.optional(),
      sizing: canvasLabelSizing.optional(),
      width: z.number().optional(),
      bend: z.number().optional(),
      rotation: z.number().optional(),
    }),
    z.strictObject({
      ...canvasWriteTarget,
      position: canvasPosition,
      kind: z.literal("widget"),
      html: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
      live: z.boolean().optional(),
      permissions: canvasPermissionsPatch.optional(),
      fitLimits: canvasFitLimits.optional(),
    }),
  ])
  .meta({ type: "object" });

const canvasNodePatchInput = z.union([
  z.strictObject({
    position: canvasPosition.optional(),
    kind: z.literal("text"),
    content: fragment.optional(),
    textColor: z.string().optional(),
    backgroundColor: z.string().optional(),
    width: z.number().optional(),
  }),
  z.strictObject({
    position: canvasPosition.optional(),
    kind: z.literal("reference"),
    source: z.string().optional(),
    targetId: z.string().optional(),
    label: z.string().optional(),
  }),
  z.strictObject({
    position: canvasPosition.optional(),
    kind: z.literal("image"),
    bytes: arrayBuffer.optional(),
    alt: z.string().optional(),
    fileName: z.string().optional(),
  }),
  z.strictObject({
    position: canvasPosition.optional(),
    kind: z.literal("label"),
    text: z.string().optional(),
    font: z.string().optional(),
    size: z.number().optional(),
    color: z.string().optional(),
    weight: canvasLabelWeight.optional(),
    align: canvasLabelAlign.optional(),
    sizing: canvasLabelSizing.optional(),
    width: z.number().optional(),
    bend: z.number().optional(),
    rotation: z.number().optional(),
  }),
  z.strictObject({
    position: canvasPosition.optional(),
    kind: z.literal("widget"),
    html: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    live: z.boolean().optional(),
    permissions: canvasPermissionsPatch.optional(),
    fitLimits: canvasFitLimits.optional(),
  }),
]);

const canvasNodeUpdateInput = z.strictObject({
  ...canvasNodeWriteTarget,
  nodeId: id,
  patch: canvasNodePatchInput,
});

const canvasNodeRemoveInput = z.strictObject({
  ...canvasNodeWriteTarget,
  nodeId: id,
});

const canvasEdgeFields = {
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
  label: z.string().optional(),
  directed: z.boolean().optional(),
  color: z.string().optional(),
  width: canvasEdgeWidth.optional(),
  lineStyle: canvasEdgeLineStyle.optional(),
};

const canvasEdgeAddInput = z.strictObject({
  ...canvasWriteTarget,
  ...canvasEdgeFields,
});

const canvasEdgeUpdateInput = z.strictObject({
  ...canvasWriteTarget,
  edgeId: id,
  patch: z.strictObject(canvasEdgeFields).partial(),
});

const canvasEdgeRemoveInput = z.strictObject({
  ...canvasWriteTarget,
  edgeId: id,
});

const noTarget = z.strictObject({ status: z.literal("no-target") });
const applied = z.union([z.strictObject({ status: z.literal("applied") }), noTarget]);

const entityRef = z.strictObject({
  kind: z.enum(["book", "chapter", "note", "canvas"]),
  id,
});

const editorEntityRef = z.strictObject({
  kind: z.enum(["book", "chapter", "note", "canvas", "ephemeral"]),
  id,
});

const libraryRead = { permission: "library:read", effect: "read", requiresLibrary: true } as const;
const libraryWrite = {
  permission: "library:write",
  effect: "write",
  requiresLibrary: true,
} as const;

export const PLUGIN_API_TABLE = [
  defineApiRow({
    id: "library.books.list",
    description: "Lists every Book in the Library.",
    input: none,
    output: z.array(book),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.books.get",
    description: "Reads one Book's details, or null when it does not exist.",
    input: z.strictObject({ bookId: id }),
    output: book.nullable(),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.chapters.list",
    description: "Lists a Book's Chapters in order, without their content.",
    input: z.strictObject({ bookId: id }),
    output: z.array(chapterSummary),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.chapters.get",
    description: "Reads one Chapter with its content as plain text and sanitized HTML.",
    input: z.strictObject({ chapterId: id }),
    output: z.strictObject({ ...chapterSummary.shape, content }).nullable(),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.notes.list",
    description: "Lists Notes, all of them or one Book's, without their content.",
    input: z.strictObject({ bookId: id.optional() }),
    output: z.array(noteSummary),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.notes.get",
    description: "Reads one Note with its content as plain text and sanitized HTML.",
    input: z.strictObject({ noteId: id }),
    output: z.strictObject({ ...noteSummary.shape, content }).nullable(),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.canvases.list",
    description:
      "Lists Canvases with their metadata. Read a Canvas's nodes and Connections with library.canvases.get.",
    input: z.strictObject({
      bookId: id
        .optional()
        .describe("Canvases belong to no Book, so giving one returns an empty list."),
    }),
    output: z.array(canvasSummary),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.canvases.get",
    description:
      "Reads one Canvas with its nodes and Connections, or null when it does not exist. Image src is omitted unless includeImageSrc is true.",
    input: z.strictObject({
      canvasId: id,
      includeImageSrc: z
        .boolean()
        .optional()
        .describe("Include each Canvas Image's src data URL when true."),
    }),
    output: canvasDetail.nullable(),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.canvases.create",
    description:
      "Creates an empty Canvas (untitled when no title is given) through the Canvas write path and returns its id and updatedAt to use as expectedUpdatedAt for a node write.",
    input: z.strictObject({
      title: z.string().optional().describe("The Canvas title; empty when omitted."),
    }),
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.update",
    description:
      "Changes a Canvas's title through the Canvas write path; title is the only field for now. A stale expectedUpdatedAt is refused with code conflict.",
    input: z.strictObject({
      ...canvasWriteTarget,
      title: z.string(),
    }),
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.delete",
    description:
      "Deletes a Canvas through the normal Delete path, so a Synced Item leaves a Tombstone and Deletion Review lists it. A stale expectedUpdatedAt is refused with code conflict.",
    input: z.strictObject(canvasWriteTarget),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.nodes.add",
    description:
      "Adds one Text Box, Canvas Reference, Canvas Image, Canvas Label, or Canvas Widget to a Canvas through the Canvas write path and returns the id the host generates. Reference targets are not validated. Setting a Canvas Widget Network permission needs a network: Plugin Permission, otherwise permission-denied. Image bytes are encoded like an image the author adds.",
    input: canvasNodeAddInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.nodes.update",
    description:
      "Updates one Canvas node through the Canvas write path with a patch of its own kind. Reference targets are not validated. Setting a Canvas Widget Network permission needs a network: Plugin Permission, otherwise permission-denied.",
    input: canvasNodeUpdateInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.nodes.remove",
    description: "Removes one Canvas node and its Connections through the Canvas write path.",
    input: canvasNodeRemoveInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.edges.add",
    description:
      "Adds a Connection between two Canvas nodes through the Canvas write path and returns the id the host generates.",
    input: canvasEdgeAddInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.edges.update",
    description:
      "Updates a Connection's endpoints, direction, caption, color, thickness, or line style through the Canvas write path.",
    input: canvasEdgeUpdateInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.canvases.edges.remove",
    description: "Removes a Connection from a Canvas through the Canvas write path.",
    input: canvasEdgeRemoveInput,
    output: z.strictObject({ id, updatedAt: timestamp }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.search",
    description:
      "Searches the Library's text with the same query and switches as Library Search: one row per matching item with a snippet, match counts, and a cursor for the next page. An invalid Regex comes back as an invalid-regex error, never a refusal. When bookId is given, only that Book's items come back and a page may hold fewer than limit results; follow nextCursor until it is absent. Canvases carry no Book, so a bookId filter never returns one.",
    input: z.strictObject({
      query: z.string().min(1).max(500),
      matchCase: z.boolean().optional(),
      wholeWord: z.boolean().optional(),
      regex: z.boolean().optional(),
      kinds: z
        .array(z.enum(["book", "chapter", "note", "canvas"]))
        .min(1)
        .max(4)
        .optional(),
      bookId: id.optional(),
      limit: z.int().min(1).max(50).optional(),
      cursor: z.string().min(1).max(4096).nullable().optional(),
    }),
    output: z.union([
      z.strictObject({
        results: z.array(searchResult),
        nextCursor: z
          .string()
          .optional()
          .describe("Pass as cursor for the next page; absent when done."),
      }),
      z.strictObject({
        error: z.literal("invalid-regex"),
        message: z.string(),
      }),
    ]),
    ...libraryRead,
  }),
  defineApiRow({
    id: "library.books.update",
    description:
      "Updates a Book's title, Author Name, Genre, Book Status, or Target Word Count through the Book write path; give at least one. A null Genre or Target Word Count clears it.",
    input: z.strictObject({
      bookId: id,
      title: z.string().min(1).max(500).optional(),
      authorName: z.string().max(500).optional(),
      genre: z.string().max(200).nullable().optional(),
      status: z.enum(BOOK_STATUSES).optional(),
      targetWordCount: z.int().min(0).nullable().optional(),
    }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.books.create",
    description:
      "Creates an empty Book through the Book write path and returns its id. Fill it with library.chapters.create. An omitted language uses the language Maibuk runs in.",
    input: z.strictObject({
      title: z.string().min(1).max(500),
      authorName: z.string().max(500).optional(),
      genre: z.string().max(200).optional(),
      language: z
        .string()
        .min(2)
        .max(35)
        .optional()
        .describe("A BCP 47 language tag such as en or es-AR."),
    }),
    output: z.strictObject({ bookId: id }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.books.importEpub",
    description:
      "Imports an EPUB the Plugin holds a File Grant for through Maibuk's own EPUB Import and returns the Compatibility Report. Nothing is written when the report blocks the import, or when it has warnings and acknowledgeWarnings is not true; read the report, show it to the author, and call again with acknowledgeWarnings to import.",
    input: z.strictObject({
      grant: z.string().min(1),
      acknowledgeWarnings: z.boolean().optional(),
    }),
    output: z.union([
      z.strictObject({ status: z.literal("imported"), bookId: id, report: compatibilityReport }),
      z.strictObject({ status: z.literal("needs-acknowledgement"), report: compatibilityReport }),
      z.strictObject({ status: z.literal("blocked"), report: compatibilityReport }),
    ]),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.books.checkpoint",
    description:
      "Takes a Checkpoint of a Book through the normal Version path, named by the label, and returns its id; null when the Book is unchanged since its last Version.",
    input: z.strictObject({
      bookId: id,
      label: z.string().trim().min(1).max(200).describe("The Version's name."),
    }),
    output: z.strictObject({ versionId: id.nullable() }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.chapters.updateContent",
    description: "Replaces a Chapter's content through the Chapter write path.",
    input: z.strictObject({
      chapterId: id,
      content: fragment,
      expectedUpdatedAt: timestamp
        .optional()
        .describe(
          "Milliseconds since the Unix epoch: the updatedAt the Plugin read. When given, the write is refused with code conflict if the Chapter changed since, including by the author's typing flushed just before the write."
        ),
    }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.chapters.create",
    description:
      "Creates a Chapter in a Book through the Chapter write path, at a 0-based position among its Chapters (omitted appends) and with optional content, and returns its id.",
    input: z.strictObject({
      bookId: id,
      title: z.string().min(1).max(500),
      position: z
        .int()
        .min(0)
        .optional()
        .describe("0-based index among the Book's Chapters; omitted appends at the end."),
      content: fragment.optional(),
    }),
    output: z.strictObject({ chapterId: id }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.chapters.delete",
    description:
      "Deletes a Chapter through the normal Delete path, so sync and Deletion Review carry it the way they carry a delete the author made.",
    input: z.strictObject({ chapterId: id }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.chapters.reorder",
    description:
      "Reorders a Book's Chapters to the given ids, which must be exactly the Book's Chapters: no missing, extra, or duplicate id.",
    input: z.strictObject({ bookId: id, chapterIds: z.array(id) }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.chapters.update",
    description:
      "Updates a Chapter's title, Chapter Type, or Chapter Status through the Chapter write path; give at least one.",
    input: z.strictObject({
      chapterId: id,
      title: z.string().min(1).max(500).optional(),
      chapterType: z.enum(CHAPTER_TYPES).optional(),
      status: z.enum(CHAPTER_STATUSES).optional(),
    }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.notes.create",
    description:
      "Creates a Note through the Note write path and returns its id; Tags are trimmed and deduplicated like the Note tags field.",
    input: z.strictObject({
      title: z.string().max(500),
      bookId: id.nullable().optional(),
      content: fragment.optional(),
      tags: z.array(z.string()).optional(),
    }),
    output: z.strictObject({ noteId: id }),
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.notes.update",
    description:
      "Updates a Note's title, content, Tags, or Book through the Note write path; Tags are trimmed and deduplicated like the Note tags field, and a null bookId moves it to Unfiled.",
    input: z.strictObject({
      noteId: id,
      title: z.string().max(500).optional(),
      content: fragment.optional(),
      tags: z.array(z.string()).optional(),
      bookId: id.nullable().optional().describe("Null moves the Note to Unfiled."),
      expectedUpdatedAt: timestamp
        .optional()
        .describe(
          "Milliseconds since the Unix epoch: the updatedAt the Plugin read. When given, the write is refused with code conflict if the Note changed since, including by the author's typing flushed just before the write."
        ),
    }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "library.notes.delete",
    description:
      "Deletes a Note through the normal Delete path, so sync and Deletion Review carry it the way they carry a delete the author made.",
    input: z.strictObject({ noteId: id }),
    output: ok,
    ...libraryWrite,
  }),
  defineApiRow({
    id: "editor.getContent",
    description:
      "Reads the target editor's content and language. The target is the rich-text editor that last took focus, else the only one on screen; no-target when there is none.",
    input: none,
    output: z.union([
      z.strictObject({
        status: z.literal("ok"),
        entity: editorEntityRef,
        language: z
          .string()
          .describe(
            "The language the text is written in: a Note's own, else its Book's; a Chapter's Book's; else the editor's Spell Check language (the Ephemeral's)."
          ),
        content,
      }),
      noTarget,
    ]),
    permission: "editor:read",
    effect: "read",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "editor.getSelection",
    description: "Reads the target editor's selection as plain-text offsets.",
    input: none,
    output: z.union([
      z.strictObject({ status: z.literal("ok"), entity: editorEntityRef, range, text: z.string() }),
      noTarget,
    ]),
    permission: "editor:read",
    effect: "read",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "editor.reveal",
    description: "Scrolls the target editor to a range and places the caret there.",
    input: z.strictObject({ range }),
    output: applied,
    permission: "editor:read",
    effect: "read",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "editor.setHighlights",
    description:
      "Replaces this Plugin's highlights of one kind in the target editor; empty ranges clear that kind. Never changes text.",
    input: z.strictObject({
      kind: z.enum(["info", "warning", "repetition"]),
      ranges: z.array(
        z.strictObject({
          ...range.shape,
          label: z.string().max(200).optional(),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb")
            .optional(),
        })
      ),
    }),
    output: applied,
    permission: "editor:decorate",
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "editor.insert",
    description: "Inserts text or an HTML fragment at the caret as one undoable step.",
    input: z.strictObject({ content: fragment }),
    output: applied,
    permission: "editor:write",
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "editor.replace",
    description: "Replaces a range with text or an HTML fragment as one undoable step.",
    input: z.strictObject({ range, content: fragment }),
    output: applied,
    permission: "editor:write",
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "navigation.openEntity",
    description:
      "Opens a Book, Chapter, Note, or Canvas, optionally revealing a range. Resolves after the target's rich-text editor has mounted, bounded by a host timeout; a Canvas resolves without one.",
    input: z.strictObject({ entity: entityRef, reveal: range.optional() }),
    output: ok,
    permission: null,
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "navigation.openPage",
    description: "Opens a Plugin page by its page id, in this Plugin or another installed one.",
    input: z.strictObject({ pageId: id, pluginId: id.optional() }),
    output: z.union([
      z.strictObject({ status: z.literal("opened") }),
      z.strictObject({ status: z.literal("not-found") }),
    ]),
    permission: null,
    effect: "write",
    requiresLibrary: false,
  }),
  defineApiRow({
    id: "navigation.return",
    description:
      "Returns from this Plugin's page on screen to the place that opened it (its return target). Reports none when the page has no return target.",
    input: none,
    output: z.union([
      z.strictObject({ status: z.literal("returned") }),
      z.strictObject({ status: z.literal("none") }),
    ]),
    permission: null,
    effect: "write",
    requiresLibrary: false,
  }),
  defineApiRow({
    id: "language.get",
    description: "Reads the language Maibuk runs in. No permission is required.",
    input: none,
    output: z.strictObject({ language: z.string() }),
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "lookup.word",
    description:
      "Looks up a word's definition with Word Lookup, the editor's dictionary: Wiktionary for the language's base language (es-MX looks up es), English when the tag names none. The host fetches and caches it, so no Plugin Permission is required. definition is sanitized HTML, null when the dictionary has no entry; url is the word's Wiktionary page either way.",
    input: z.strictObject({
      word: z.string().min(1).max(200),
      language: z.string().min(1).max(64).describe("A language tag, such as pt-BR."),
    }),
    output: z.strictObject({ definition: z.string().nullable(), url: z.string() }),
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "lookup.openPage",
    description:
      "Opens a word's Wiktionary page, the url lookup.word answers, in the system browser, as the editor's View on Wiktionary does. It opens only that page, so no Plugin Permission is required.",
    input: z.strictObject({
      word: z.string().min(1).max(200),
      language: z.string().min(1).max(64).describe("A language tag, such as pt-BR."),
    }),
    output: z.null(),
    permission: null,
    effect: "write",
  }),
  defineApiRow({
    id: "appearance.get",
    description:
      "Reads the appearance Maibuk draws with: the resolved color scheme and whether E-ink Mode is applied. No permission is required.",
    input: none,
    output: z.strictObject({ colorScheme: z.enum(["light", "dark"]), eink: z.boolean() }),
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "fonts.list",
    description:
      "Lists the PDF Fonts installed on this device, in catalog order, each with the id fonts.read takes and the family name it draws in. No permission is required.",
    input: none,
    output: z.array(z.strictObject({ id: z.string(), family: z.string() })),
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "fonts.read",
    description:
      "Reads an installed PDF Font's regular style file as bytes, so a Plugin can draw in the font the author installed. An id that names no installed PDF Font is refused with invalid-params. No permission is required.",
    input: z.strictObject({ id: z.string().min(1).max(64) }),
    output: uint8Array,
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "endpoint.address",
    description:
      "Reads this Plugin's own base URL on the Plugin Endpoint, http://127.0.0.1:<port>/plugin/<pluginId>/, or null while the Plugin Endpoint is not listening. Compare it with the URL you last showed to notice a move.",
    input: none,
    output: z.strictObject({ url: z.string().nullable() }),
    permission: "serve",
    effect: "read",
    requiresLibrary: false,
  }),
  defineApiRow({
    id: "permissions.granted",
    description:
      "Lists the Plugin Permissions this Plugin holds right now. No permission is required.",
    input: none,
    output: z.strictObject({ permissions: z.array(z.string()) }),
    permission: null,
    effect: "read",
  }),
  defineApiRow({
    id: "secrets.set",
    description: "Stores a secret by name. Secrets are never read back into the Plugin.",
    input: z.strictObject({ name: z.string().min(1).max(64), value: z.string().max(4096) }),
    output: ok,
    permission: "secrets",
    effect: "write",
  }),
  defineApiRow({
    id: "secrets.delete",
    description: "Deletes a stored secret by name.",
    input: z.strictObject({ name: z.string().min(1).max(64) }),
    output: ok,
    permission: "secrets",
    effect: "write",
  }),
  defineApiRow({
    id: "secrets.listNames",
    description: "Lists the names of this Plugin's stored secrets, never their values.",
    input: none,
    output: z.array(z.string()),
    permission: "secrets",
    effect: "read",
  }),
  defineApiRow({
    id: "network.fetch",
    description:
      'Fetches a URL on a granted host. A header can name a stored secret the host injects. A placeholder can name a stored secret the host substitutes into the URL path and query and into the body. With responseType "arrayBuffer", the response body arrives as raw bytes. A redirect is refused in both modes, because following one would send an injected secret header to a host the broker never approved.',
    input: z.strictObject({
      url: z.string().max(8192),
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]).optional(),
      headers: z.record(z.string(), z.string()).optional(),
      secretHeaders: z
        .record(z.string(), z.string())
        .optional()
        .describe("Header name to secret name; the host fills in the value."),
      secretPlaceholders: z
        .record(z.string(), z.string())
        .optional()
        .describe(
          "Placeholder text to secret name; the host replaces each placeholder in the URL path and query and in the body. A secret sent in the URL lands in the host's access logs, and a host that echoes the request in its response body shows the value to the Plugin."
        ),
      body: z.string().optional(),
      responseType: z
        .enum(["text", "arrayBuffer"])
        .optional()
        .describe(
          'How the response body is read: "text" (the default) decodes it as UTF-8; "arrayBuffer" streams the body as raw bytes.'
        ),
    }),
    output: z
      .strictObject({
        status: z.int(),
        statusText: z.string(),
        headers: z.record(z.string(), z.string()),
      })
      .describe("The response head; the body follows as streamed chunks."),
    chunk: z.union([
      z.strictObject({
        text: z
          .string()
          .describe(
            "The next piece of the response body, decoded as UTF-8. A chunk is at most 64 KB."
          ),
      }),
      z.strictObject({ bytes: fetchBytes }),
    ]),
    permission: "network",
    effect: "write",
  }),
  defineApiRow({
    id: "network.requestHost",
    description:
      "Asks the author to allow one more host for network.fetch, when the manifest cannot name it in advance. Resolves approved true without asking when the host is already held, and false when the author declines or when the manifest declares the host and the author revoked it. Give one hostname only, not a scheme, port, path, or wildcard. A Plugin holds at most 20 runtime hosts; asking for one more is refused with conflict. Refused with user-action-required unless the author's own click, key press, or Command run caused the call.",
    input: z.strictObject({ host: z.string().min(1).max(253) }),
    output: z.strictObject({ approved: z.boolean() }),
    permission: "hosts:request",
    effect: "write",
    requiresUserAction: true,
    minIntervalMs: 2000,
  }),
  defineApiRow({
    id: "clipboard.readText",
    description: "Reads plain text from the clipboard.",
    input: none,
    output: z.string(),
    permission: "clipboard",
    effect: "read",
  }),
  defineApiRow({
    id: "clipboard.writeText",
    description: "Writes plain text to the clipboard.",
    input: z.strictObject({ text: z.string() }),
    output: ok,
    permission: "clipboard",
    effect: "write",
  }),
  defineApiRow({
    id: "notifications.show",
    description:
      "Shows a toast naming this Plugin. At most one every 5 seconds, except while answering the author's own Command run.",
    input: z.strictObject({
      variant: z.enum(["info", "success", "warning", "error"]),
      message: z.string().min(1).max(500),
    }),
    output: ok,
    permission: null,
    effect: "write",
    minIntervalMs: 5000,
  }),
  defineApiRow({
    id: "notifications.system",
    description:
      "Shows a System Notification naming this Plugin, now or at `at`. The same id replaces this Plugin's earlier one, shown or scheduled, and Maibuk allows at most one immediate one per second, queueing extras so none is dropped. A Plugin may have at most 20 scheduled ones pending; one more returns the limit error, and a replace by id does not count as new. Android holds a scheduled one even after Maibuk closes; desktop and the web hold it only while Maibuk runs and forget it on restart, so send it again when your Plugin starts. When the device has not allowed notifications, or cannot show one, Maibuk's toast shows it instead.",
    input: z.strictObject({
      id: z
        .string()
        .min(1)
        .max(128)
        .describe(
          "This Plugin's own id: sending the same id again replaces the earlier notification."
        ),
      title: z.string().min(1).max(200),
      body: z.string().max(1000),
      at: z
        .int()
        .min(0)
        .optional()
        .describe(
          "When to show it, in milliseconds since the epoch (Date.now() + delay). A time already past shows it now."
        ),
    }),
    output: z.union([
      ok,
      z.strictObject({
        error: z.literal("limit"),
        message: z.string(),
      }),
    ]),
    permission: "system-notifications",
    effect: "write",
  }),
  defineApiRow({
    id: "notifications.cancel",
    description:
      "Withdraws this Plugin's System Notification with that id, shown or scheduled. An id that is not showing or pending is not an error.",
    input: z.strictObject({ id: z.string().min(1).max(128) }),
    output: ok,
    permission: "system-notifications",
    effect: "write",
  }),
  defineApiRow({
    id: "notifications.systemStatus",
    description:
      "Reads whether this device allows System Notifications, whether it shows a scheduled one while Maibuk is closed (Android), and whether a scheduled one fires on time. exactTiming is false on Android until the author allows alarms and reminders, and then one can fire minutes late.",
    input: none,
    output: z.strictObject({
      permission: systemNotificationPermission,
      canScheduleWhileClosed: z.boolean(),
      exactTiming: z.boolean(),
    }),
    permission: "system-notifications",
    effect: "read",
  }),
  defineApiRow({
    id: "notifications.requestSystemPermission",
    description:
      "Asks the device for permission to show System Notifications and returns its answer. On Android, once notifications are allowed, it also opens the alarms and reminders setting when exact timing is off. Refused with user-action-required unless the author's own click, key press, or Command run caused the call.",
    input: none,
    output: z.strictObject({ permission: systemNotificationPermission }),
    permission: "system-notifications",
    effect: "write",
    requiresUserAction: true,
  }),
  defineApiRow({
    id: "toolbar.setPressed",
    description:
      "Sets whether one of this Plugin's Toggle Buttons shows as on. Only a toolbar button the manifest declares with toggle: true.",
    input: z.strictObject({
      button: z.string().min(1).max(64),
      pressed: z.boolean(),
    }),
    output: ok,
    permission: null,
    effect: "write",
  }),
  defineApiRow({
    id: "keys.claimVolume",
    description:
      "Claims the volume keys for this Plugin's page on screen: on Android, volume up runs Command `up` and volume down runs Command `down` instead of changing the volume. The claim ends when that page leaves the screen, and the keys change the volume while the app is in the background. Other platforms record the claim and do nothing. `claimed` is false when no page of this Plugin is on screen. `delivered` is true when this device sends the claimed keys to the Commands (Android); it is false on desktop, on web (Android browsers included), and when `claimed` is false.",
    input: z.strictObject({
      up: z.string().min(1).max(64).describe("A Command this Plugin's manifest declares."),
      down: z.string().min(1).max(64).describe("A Command this Plugin's manifest declares."),
    }),
    output: z.strictObject({ claimed: z.boolean(), delivered: z.boolean() }),
    permission: null,
    effect: "write",
  }),
  defineApiRow({
    id: "keys.releaseVolume",
    description:
      "Ends this Plugin's volume-key claim, if it holds one, so the volume keys change the volume again.",
    input: none,
    output: ok,
    permission: null,
    effect: "write",
  }),
  defineApiRow({
    id: "storage.get",
    description: "Reads a JSON value from this Plugin's storage, or null when the key is unset.",
    input: z.strictObject({ key: z.string().min(1).max(256) }),
    output: z.unknown(),
    permission: null,
    effect: "read",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "storage.set",
    description: "Stores a JSON value in this Plugin's storage.",
    input: z.strictObject({ key: z.string().min(1).max(256), value: z.unknown() }),
    output: ok,
    permission: null,
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "storage.delete",
    description: "Deletes a key from this Plugin's storage.",
    input: z.strictObject({ key: z.string().min(1).max(256) }),
    output: ok,
    permission: null,
    effect: "write",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "storage.keys",
    description: "Lists every key in this Plugin's storage.",
    input: none,
    output: z.array(z.string()),
    permission: null,
    effect: "read",
    requiresLibrary: true,
  }),
  defineApiRow({
    id: "files.pick",
    description:
      "Shows Maibuk's file dialog filtered to these file types and returns the picked file's File Grant, or null when the author cancels. With folder: true it shows the folder dialog instead and returns the folder's name and one File Grant per file in it and its subfolders of one of these file types, ignoring case, exactly as if each were picked; symbolic links are not followed and nothing about the folder is kept. With multiple: true the author can pick several files at once, and it returns one File Grant per picked file, each once, in a grants list; folder: true wins over multiple. Refused with user-action-required unless the author's own click, key press, or Command run caused the call. Picking a file this Plugin already holds a grant for returns the same grant id.",
    input: z.strictObject({
      extensions: z
        .array(z.string().regex(/^[a-z0-9]{1,16}$/))
        .min(1)
        .max(32)
        .describe("Lowercase extensions without a dot, such as pdf or epub."),
      multiple: z
        .boolean()
        .optional()
        .describe("true lets the author pick several files in one dialog."),
      folder: z
        .boolean()
        .optional()
        .describe(
          "true picks a folder: every matching file in it and its subfolders, read once, now."
        ),
    }),
    output: z
      .union([pickedFileGrant, pickedFolder, pickedFiles])
      .nullable()
      .describe(
        "The picked File Grant, the folder's name and grants for a folder pick, the grants of a multiple pick, or null when the author cancelled or picked nothing."
      ),
    outputByFlag: {
      flags: [
        { flag: "folder", set: pickedFolder.nullable() },
        { flag: "multiple", set: pickedFiles.nullable() },
      ],
      unset: pickedFileGrant.nullable(),
    },
    permission: "files:pick",
    effect: "read",
    requiresUserAction: true,
  }),
  defineApiRow({
    id: "files.save",
    description:
      "Saves a file under the name and MIME type you give: Maibuk asks the author where to save it and writes the bytes you send right after this call. Maibuk keeps only the base name (no folders, no leading dots, at most 255 bytes) and refuses a name that names no file type or one an executable uses. Refused with user-action-required unless the author's own click, key press, or Command run caused the call, and not-implemented on a device that cannot save yet.",
    input: z.strictObject({
      name: z.string().describe("The file name the dialog is prefilled with, such as map.png."),
      mimeType: z.string().describe("The file's MIME type, such as image/png."),
    }),
    output: z
      .union([
        z.strictObject({ status: z.literal("saved") }),
        z.strictObject({ status: z.literal("cancelled") }),
      ])
      .describe("saved once Maibuk wrote the file; cancelled when the author closed the dialog."),
    permission: "files:save",
    effect: "write",
    requiresUserAction: true,
    acceptsBlob: true,
  }),
  defineApiRow({
    id: "files.read",
    description:
      "Reads a byte range from a File Grant. A range past the end of the file returns the bytes that exist: shorter than asked, and empty at or past the end. Refused with file-missing when the file is gone or unreadable, or file-needs-permission on the web when the browser must ask the author again.",
    input: z.strictObject({
      grant: z.string().min(1),
      offset: z.int().min(0),
      length: z.int().min(1).max(FILE_READ_MAX_BYTES),
    }),
    output: arrayBuffer,
    permission: "files:pick",
    effect: "read",
  }),
  defineApiRow({
    id: "files.stat",
    description:
      "Reads a File Grant's name, size, and last-modified time without reading its bytes, so a Plugin can mark a missing file.",
    input: z.strictObject({ grant: z.string().min(1) }),
    output: z.strictObject({ name: z.string(), size: z.int(), modified: timestamp }),
    permission: "files:pick",
    effect: "read",
  }),
  defineApiRow({
    id: "files.requestAccess",
    description:
      "Asks for read access to a File Grant again, inside the author's click or Command run. On the web the browser asks the author; on desktop it always returns true.",
    input: z.strictObject({ grant: z.string().min(1) }),
    output: z.boolean(),
    permission: "files:pick",
    effect: "read",
    requiresUserAction: true,
  }),
  defineApiRow({
    id: "files.release",
    description: "Ends a File Grant. The author's file itself is never deleted or changed.",
    input: z.strictObject({ grant: z.string().min(1) }),
    output: ok,
    permission: "files:pick",
    effect: "write",
  }),
  defineApiRow({
    id: "files.list",
    description: "Lists this Plugin's live File Grants on this device.",
    input: none,
    output: z.array(z.strictObject({ grant: z.string().min(1), name: z.string(), size: z.int() })),
    permission: "files:pick",
    effect: "read",
  }),
  defineApiRow({
    id: "tools.list",
    description:
      "Lists the Plugin Tools of every enabled Plugin that runs on this platform, as their manifests declare them. It starts no Plugin.",
    input: none,
    output: z.array(
      z.strictObject({
        id: z.string().describe("The full id, plugin.<pluginId>.<localId>; pass to tools.call."),
        pluginId: z.string(),
        pluginName: z.string(),
        summary: z.string().describe("One short line for a list."),
        description: z.string().describe("Everything a caller needs to use the tool."),
        input: z.record(z.string(), z.unknown()).describe("The input's JSON Schema."),
        writes: z
          .boolean()
          .describe("Whether the tool changes anything, as its Plugin declares; not verified."),
      })
    ),
    permission: "plugin-tools",
    effect: "read",
  }),
  defineApiRow({
    id: "tools.call",
    description:
      "Runs a Plugin Tool and returns its text. Maibuk checks the input against the tool's schema and refuses a mismatch with invalid-params before the Plugin runs, then starts the Plugin if it is not running. The tool runs with its own Plugin's Permissions. A call ends with internal-error when the Plugin fails, answers more than 50,000 characters, or takes more than 30 seconds, its start included.",
    input: z.strictObject({
      id: z.string().min(1).max(256).describe("A full id from tools.list."),
      input: z.record(z.string(), z.unknown()),
    }),
    output: z.strictObject({ text: z.string() }),
    permission: "plugin-tools",
    effect: "write",
  }),
] as const;

export const PLUGIN_API_EVENTS = [
  defineApiEvent({
    id: "library.changed",
    description:
      "A Book, Note, or Canvas was saved (Chapter edits arrive as their Book), or a bulk operation replaced the Library.",
    payload: z.union([
      z.strictObject({
        entity: z.enum(["book", "note", "canvas"]),
        id,
        origin: z.enum(["local", "remote"]),
        kind: z.enum(["content", "metadata"]),
      }),
      z.strictObject({
        scope: z.literal("all"),
        reason: z.enum(["restore", "resetLibrary", "databaseLoad"]),
      }),
    ]),
    permission: "library:read",
  }),
  defineApiEvent({
    id: "library.availabilityChanged",
    description: "The Library became available or unavailable (the Tutorial makes it unavailable).",
    payload: z.strictObject({
      available: z.boolean(),
      reason: z
        .literal("tutorial")
        .optional()
        .describe("Why availability changed; the Tutorial is the only reason today."),
    }),
    permission: null,
  }),
  defineApiEvent({
    id: "language.changed",
    description:
      "Maibuk's language changed. The current value is delivered on subscription, so a Plugin that starts after a change never misses it.",
    payload: z.strictObject({ language: z.string() }),
    permission: null,
    replays: true,
  }),
  defineApiEvent({
    id: "appearance.changed",
    description:
      "Maibuk's appearance changed: the resolved color scheme, whether E-ink Mode is applied, or both. The current value is delivered on subscription, so a Plugin that starts after a change never misses it.",
    payload: z.strictObject({ colorScheme: z.enum(["light", "dark"]), eink: z.boolean() }),
    permission: null,
    replays: true,
  }),
  defineApiEvent({
    id: "navigation.returnTargetChanged",
    description:
      "The return target of this Plugin's page on screen changed: label is the place Back returns to, or null when there is none. A page that declares hideBack draws its own Back from it and calls navigation.return. The current value is delivered on subscription.",
    payload: z.strictObject({ label: z.string().nullable() }),
    permission: null,
    replays: true,
  }),
  defineApiEvent({
    id: "endpoint.addressChanged",
    description:
      "This Plugin's Plugin Endpoint address changed: the listener moved to another port or stopped. The current address is delivered on subscription, so a Plugin that starts after a change never misses it.",
    payload: z.strictObject({ url: z.string().nullable() }),
    permission: "serve",
    replays: true,
  }),
  defineApiEvent({
    id: "permissions.changed",
    description:
      "This Plugin's Plugin Permissions changed: one was granted or revoked. The current list is delivered on subscription, so a Plugin that starts after a change never misses it.",
    payload: z.strictObject({ permissions: z.array(z.string()) }),
    permission: null,
    replays: true,
  }),
  defineApiEvent({
    id: "files.dropped",
    description:
      "The author dropped files on one of this Plugin's pages. Every dropped file arrives as a File Grant whatever its type, with the same shape and dedupe as files.pick, so release the ones you cannot use. Only drops on this Plugin's own pages are delivered; `page` names the page that received them.",
    payload: z.strictObject({
      page: z.string().min(1).describe("The id of the Plugin's page that received the drop."),
      grants: z
        .array(z.strictObject({ grant: z.string().min(1), name: z.string(), size: z.int() }))
        .describe("One File Grant per dropped file, in the order they were dropped."),
    }),
    permission: "files:pick",
  }),
  defineApiEvent({
    id: "editor.contentChanged",
    description: "The target editor's content or language changed; sent once per typing burst.",
    payload: z.strictObject({ entity: editorEntityRef }),
    permission: "editor:read",
  }),
  defineApiEvent({
    id: "editor.focusChanged",
    description:
      "The target editor changed: another took focus, or the only one on screen mounted or unmounted (entity is null when there is none).",
    payload: z.strictObject({ entity: editorEntityRef.nullable() }),
    permission: "editor:read",
  }),
  defineApiEvent({
    id: "tools.changed",
    description:
      "The available Plugin Tools changed: a Plugin was turned on, turned off, updated, or removed. Call tools.list again.",
    payload: z.strictObject({}),
    permission: "plugin-tools",
  }),
] as const;

type JsonSchema = Record<string, unknown>;

function toJsonSchema(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: (ctx) =>
      ctx.zodSchema._zod.def.type === "custom" ? { type: "object" } : "throw",
  }) as JsonSchema;
  return rest;
}

export function inputJsonSchema(row: PluginApiRow): JsonSchema {
  return toJsonSchema(row.input, "input");
}

export function outputJsonSchema(row: PluginApiRow): JsonSchema {
  return toJsonSchema(row.output, "output");
}

export function outputSchemaOf(schema: z.ZodType): JsonSchema {
  return toJsonSchema(schema, "output");
}

export function chunkJsonSchema(row: PluginApiRow): JsonSchema | null {
  return row.chunk ? toJsonSchema(row.chunk, "output") : null;
}

export function payloadJsonSchema(event: PluginApiEventRow): JsonSchema {
  return toJsonSchema(event.payload, "output");
}

function mcpOutputSchema(schema: JsonSchema): JsonSchema {
  if (schema.type === "object") return schema;
  return { type: "object", properties: { result: schema }, required: ["result"] };
}

export function projectMcpTools(table: readonly PluginApiRow[]): McpToolProjection[] {
  return table.map((row) => ({
    name: row.id,
    description: row.description,
    inputSchema: inputJsonSchema(row),
    outputSchema: mcpOutputSchema(outputJsonSchema(row)),
    annotations: { readOnlyHint: row.effect === "read" },
  }));
}
