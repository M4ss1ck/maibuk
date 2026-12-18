import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { PluginClient } from "@/plugin-sdk";
import type { ActivityRecorder } from "./activity";
import { listBooks, getBook } from "./books";
import { readCanvas } from "./canvas";
import { createCanvas, deleteCanvas, editCanvas, renameCanvas } from "./canvas-edit";
import { readChapter } from "./chapters";
import { editChapter, writeChapter, type WriteGuard } from "./edits";
import { deleteNote, editNote, listNotes, readNote, writeNote } from "./notes";
import { searchLibrary } from "./search";
import {
  BOOK_STATUSES,
  CHAPTER_STATUSES,
  CHAPTER_TYPES,
  manageChapter,
  updateBook,
} from "./structure";

const SERVER_INSTRUCTIONS =
  "Maibuk MCP Server. The Library holds the author's Books; each Book holds ordered Chapters and Notes with Tags. To find a word, name, or passage, call search_library first and read its hits, instead of reading every Chapter. Tools take a Book, Chapter, or Note id, or an 8+ character prefix of one; an ambiguous prefix answers with its candidates. Lists are plain-text lines with a cursor and a total. Reads come in windows of characters; pass the returned next offset to continue.";

function itemOf(args: unknown): string | null {
  if (typeof args !== "object" || args === null) return null;
  const named = args as Record<string, unknown>;
  for (const key of ["note", "chapter", "book", "canvas"]) {
    const id = named[key];
    if (typeof id === "string" && id !== "") return id;
  }
  return null;
}

function recorded(
  record: ActivityRecorder,
  tool: string,
  run: (args: any) => Promise<CallToolResult>
): (args: any) => Promise<CallToolResult> {
  return async (args: any) => {
    const item = itemOf(args);
    try {
      const result = await run(args);
      record({ tool, item, result: result.isError === true ? "error" : "ok" });
      return result;
    } catch (error) {
      record({ tool, item, result: "error" });
      throw error;
    }
  };
}

export function buildMcpServer(
  client: PluginClient,
  writeGuard: WriteGuard,
  record: ActivityRecorder,
  canWrite = true
): McpServer {
  const server = new McpServer(
    { name: "maibuk", version: "0.2.0" },
    {
      instructions: SERVER_INSTRUCTIONS,
      capabilities: { tools: { listChanged: true } },
      cacheHints: {
        "tools/list": { ttlMs: 0, cacheScope: "private" },
        "server/discover": { ttlMs: 0, cacheScope: "private" },
      },
    }
  );
  server.registerTool(
    "list_books",
    {
      title: "List books",
      description:
        "List Books in the Library, optionally filtered by Book Status, at most 50 per page.",
      inputSchema: z.object({
        status: z.enum(BOOK_STATUSES).optional(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).optional(),
        detail: z.enum(["titles", "excerpts"]).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "list_books", async (args) => listBooks(client, args as any))
  );
  server.registerTool(
    "get_book",
    {
      title: "Get book",
      description: "Read one Book with its ordered Chapter list and its Note titles.",
      inputSchema: z.object({
        book: z.string().min(8),
        detail: z.enum(["titles", "excerpts"]).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "get_book", async (args) => getBook(client, args as any))
  );
  server.registerTool(
    "read_chapter",
    {
      title: "Read chapter",
      description:
        "Read one Chapter's content as text or HTML, in windows of at most 50,000 characters, with its Last Edited and where to continue.",
      inputSchema: z.object({
        chapter: z.string().min(8),
        format: z.enum(["text", "html"]).optional(),
        offset: z.number().int().min(0).optional(),
        length: z.number().int().min(1).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "read_chapter", async (args) => readChapter(client, args as any))
  );
  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "List Notes, optionally only one Book's or the Unfiled ones and only those with a Tag, at most 50 per page.",
      inputSchema: z.object({
        book: z.string().optional(),
        tag: z.string().optional(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).optional(),
        detail: z.enum(["titles", "excerpts"]).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "list_notes", async (args) => listNotes(client, args as any))
  );
  server.registerTool(
    "read_note",
    {
      title: "Read note",
      description:
        "Read one Note's content as text or HTML with its Tags, in windows of at most 50,000 characters, with its Last Edited and where to continue.",
      inputSchema: z.object({
        note: z.string().min(8),
        format: z.enum(["text", "html"]).optional(),
        offset: z.number().int().min(0).optional(),
        length: z.number().int().min(1).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "read_note", async (args) => readNote(client, args as any))
  );
  server.registerTool(
    "read_canvas",
    {
      title: "Read canvas",
      description:
        "Read one Canvas's nodes and Connections, with its Last Edited and where to continue, in windows of at most 50,000 characters. Canvas Widget HTML and Canvas Image src are opt-in and withheld unless asked for.",
      inputSchema: z.object({
        canvas: z.string().min(8),
        includeWidgetHtml: z.boolean().optional(),
        includeImageSrc: z.boolean().optional(),
        offset: z.number().int().min(0).optional(),
        length: z.number().int().min(1).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "read_canvas", async (args) => readCanvas(client, args as any))
  );
  server.registerTool(
    "search_library",
    {
      title: "Search library",
      description:
        "Search the Library's Books, Chapters, Notes, and Canvases for a word, name, or passage, instead of reading every Chapter; at most 50 hits per page. Each hit carries the id its read tool takes: a Chapter hit feeds read_chapter, a Note hit read_note, a Book hit get_book, a Canvas hit feeds read_canvas.",
      inputSchema: z.object({
        query: z.string().min(1).max(500),
        matchCase: z.boolean().optional(),
        wholeWord: z.boolean().optional(),
        regex: z.boolean().optional(),
        kinds: z
          .array(z.enum(["book", "chapter", "note", "canvas"]))
          .min(1)
          .max(4)
          .optional(),
        book: z.string().optional(),
        limit: z.number().int().min(1).optional(),
        cursor: z.string().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    recorded(record, "search_library", async (args) => searchLibrary(client, args as any))
  );
  if (canWrite) {
    server.registerTool(
      "edit_chapter",
      {
        title: "Edit chapter",
        description:
          "Replace one exact piece of a Chapter's text, or append to its end, without sending the whole Chapter back.",
        inputSchema: z.object({
          chapter: z.string().min(8),
          find: z.string().optional(),
          replace: z.string().optional(),
          append: z.string().optional(),
          format: z.enum(["text", "html"]).optional(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "edit_chapter", async (args) => editChapter(client, args as any, writeGuard))
    );
    server.registerTool(
      "write_chapter",
      {
        title: "Write chapter",
        description:
          "Replace a Chapter's whole content with chapter and expectedLastEdited from read_chapter, or create a new Chapter with book, title, and optional position and content, as text (the host makes paragraphs) or html (the host sanitizes it). A replace is refused if the Chapter changed since it was read; prefer edit_chapter for small changes.",
        inputSchema: z.object({
          chapter: z
            .string()
            .min(8)
            .optional()
            .describe("The Chapter to replace; replace mode needs this with expectedLastEdited."),
          book: z
            .string()
            .optional()
            .describe("The Book to create in; create mode needs this with title."),
          title: z.string().optional().describe("The new Chapter's title; create mode needs this."),
          position: z
            .number()
            .optional()
            .describe(
              "The new Chapter's 1-based position among its Book's Chapters, the numbering get_book prints; omitted appends."
            ),
          expectedLastEdited: z.string().optional(),
          text: z.string().optional(),
          html: z.string().optional(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "write_chapter", async (args) =>
        writeChapter(client, args as any, writeGuard)
      )
    );
    server.registerTool(
      "manage_chapter",
      {
        title: "Manage chapter",
        description:
          "Change one Chapter's title, Chapter Type, or Chapter Status, move it to a new position among its Book's Chapters, or delete it. A delete goes through the normal Delete path, so the author confirms it in Deletion Review before a sync carries it, and the Checkpoint taken before the first write still holds the Chapter.",
        inputSchema: z.object({
          chapter: z.string().min(8),
          title: z.string().optional().describe("The new title; at least one character."),
          chapterType: z
            .string()
            .optional()
            .describe(`One of: ${CHAPTER_TYPES.join(", ")}.`),
          status: z
            .string()
            .optional()
            .describe(`One of: ${CHAPTER_STATUSES.join(", ")}.`),
          position: z
            .number()
            .optional()
            .describe(
              "The Chapter's new 1-based position among its Book's Chapters, the numbering get_book prints."
            ),
          delete: z
            .boolean()
            .optional()
            .describe("Delete the Chapter; give no other field with it."),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "manage_chapter", async (args) =>
        manageChapter(client, args as any, writeGuard)
      )
    );
    server.registerTool(
      "update_book",
      {
        title: "Update book",
        description:
          "Change a Book's title, Author Name, Genre, Book Status, or Target Word Count. A null targetWordCount or an empty genre clears it.",
        inputSchema: z.object({
          book: z.string().min(8),
          title: z.string().optional().describe("The new title; at least one character."),
          authorName: z.string().optional().describe("The new Author Name."),
          genre: z.string().optional().describe("The new Genre; an empty string clears it."),
          status: z
            .string()
            .optional()
            .describe(`One of: ${BOOK_STATUSES.join(", ")}.`),
          targetWordCount: z
            .number()
            .nullable()
            .optional()
            .describe("A whole number of words of at least 1, or null to clear it."),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      recorded(record, "update_book", async (args) => updateBook(client, args as any, writeGuard))
    );
    server.registerTool(
      "edit_note",
      {
        title: "Edit note",
        description:
          "Replace one exact piece of a Note's text, or append to its end, without sending the whole Note back.",
        inputSchema: z.object({
          note: z.string().min(8),
          find: z.string().optional(),
          replace: z.string().optional(),
          append: z.string().optional(),
          format: z.enum(["text", "html"]).optional(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "edit_note", async (args) => editNote(client, args as any, writeGuard))
    );
    server.registerTool(
      "write_note",
      {
        title: "Write note",
        description:
          "Replace a Note's whole content, title, Tags, or Book with note and expectedLastEdited from read_note, or create a Note with title, Tags, and optional content in a Book, or as an Unfiled Note when book is null or absent, as text (the host makes paragraphs) or html (the host sanitizes it). A replace is refused if the Note changed since it was read.",
        inputSchema: z.object({
          note: z
            .string()
            .min(8)
            .optional()
            .describe("The Note to replace; replace mode needs this with expectedLastEdited."),
          book: z
            .string()
            .nullable()
            .optional()
            .describe(
              "The Book to create the Note in, or to move it to; null or absent creates an Unfiled Note, and null on a replace moves it to Unfiled."
            ),
          title: z.string().optional().describe("The Note's title."),
          expectedLastEdited: z.string().optional(),
          text: z.string().optional(),
          html: z.string().optional(),
          tags: z
            .array(z.string())
            .optional()
            .describe("The Tags to set, replacing the Note's own."),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "write_note", async (args) => writeNote(client, args as any, writeGuard))
    );
    server.registerTool(
      "delete_note",
      {
        title: "Delete note",
        description:
          "Delete one Note through the normal Delete path and return its whole text so it can be restored. A Note in a Book takes that Book's Checkpoint first; an Unfiled Note takes none. The author confirms the delete in Deletion Review before a sync carries it.",
        inputSchema: z.object({
          note: z.string().min(8),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "delete_note", async (args) => deleteNote(client, args as any, writeGuard))
    );
    server.registerTool(
      "edit_canvas",
      {
        title: "Edit canvas",
        description:
          "Add, update, or remove a Canvas's nodes and Connections. Node kinds are text (Text Box), label (Canvas Label), reference (Canvas Reference), image (Canvas Image), and widget (Canvas Widget). A Canvas Reference takes targetKind (note, book, chapter, or canvas) and an 8+ character target id, resolved to the full id before the write; an unknown target is refused and nothing is written. A Canvas Image takes imageBase64, decoded to bytes by the Host; a Canvas Widget takes html, size, live, fitLimits, and permissions, and only the author can turn its Network permission on, in the app. On update_node a Text Box also takes find and replace, or append, instead of text or html. Give expectedLastEdited from read_canvas; the edit is refused if the Canvas changed since, or if the node is locked. remove_node also removes the node's Connections, and remove_node and remove_connection are permanent: nothing restores them, and Canvas edits cannot be rolled back from Version history.",
        inputSchema: z.object({
          canvas: z.string().min(8),
          action: z.enum([
            "add_node",
            "update_node",
            "remove_node",
            "add_connection",
            "update_connection",
            "remove_connection",
          ]),
          expectedLastEdited: z
            .string()
            .optional()
            .describe("The full ISO Last Edited read_canvas prints; required."),
          node: z
            .string()
            .optional()
            .describe("The node's short id from read_canvas; used by update_node and remove_node."),
          connection: z
            .string()
            .optional()
            .describe(
              "The Connection's short id from read_canvas; used by update_connection and remove_connection."
            ),
          kind: z
            .enum(["text", "label", "reference", "image", "widget"])
            .optional()
            .describe(
              "On add_node: text (Text Box), label (Canvas Label), reference (Canvas Reference), image (Canvas Image), or widget (Canvas Widget). On update_node the kind comes from the existing node; give it only to confirm."
            ),
          text: z.string().optional(),
          html: z.string().optional(),
          textColor: z.string().optional(),
          backgroundColor: z.string().optional(),
          width: z.number().optional(),
          height: z.number().optional().describe("A Canvas Widget's height."),
          font: z.string().optional(),
          size: z.number().optional(),
          color: z.string().optional(),
          weight: z.enum(["normal", "bold"]).optional(),
          align: z.enum(["left", "center", "right"]).optional(),
          sizing: z.enum(["auto", "fixed"]).optional(),
          bend: z.number().optional(),
          rotation: z.number().optional(),
          targetKind: z
            .enum(["note", "book", "chapter", "canvas"])
            .optional()
            .describe(
              "On a Canvas Reference: the kind of the Library item the target id points at."
            ),
          target: z
            .string()
            .optional()
            .describe(
              "On a Canvas Reference: an 8+ character prefix of the target's id; resolved to the full id before the write and refused when unknown."
            ),
          imageBase64: z
            .string()
            .optional()
            .describe(
              "On an image node: the image file as base64, decoded to bytes and encoded by the Host; the tool applies no size cap."
            ),
          alt: z.string().optional().describe("A Canvas Image's alt text."),
          fileName: z.string().optional().describe("A Canvas Image's file name."),
          live: z.boolean().optional().describe("Whether a Canvas Widget is live."),
          fitLimits: z
            .object({
              minWidth: z.number(),
              maxWidth: z.number(),
              minHeight: z.number(),
              maxHeight: z.number(),
            })
            .optional()
            .describe("A Canvas Widget's fit limits."),
          permissions: z
            .object({
              network: z.boolean().optional(),
              forms: z.boolean().optional(),
              modals: z.boolean().optional(),
              popups: z.boolean().optional(),
              downloads: z.boolean().optional(),
            })
            .optional()
            .describe(
              "A Canvas Widget's permissions. Network can only be turned on by the author, in the app; the Plugin holds no network: Permission."
            ),
          x: z
            .number()
            .optional()
            .describe(
              "A node's x position. On add_node, omitted lines up with the leftmost node; on update_node, omitted keeps the node's current x."
            ),
          y: z
            .number()
            .optional()
            .describe(
              "A node's y position. On add_node, omitted places it below the lowest node; on update_node, omitted keeps the node's current y."
            ),
          from: z.string().optional().describe("The source node's short id for a Connection."),
          to: z.string().optional().describe("The target node's short id for a Connection."),
          sourceHandle: z.string().optional(),
          targetHandle: z.string().optional(),
          label: z
            .string()
            .optional()
            .describe("A Connection's caption or a Canvas Reference's label."),
          directed: z.boolean().optional(),
          thickness: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(6)]).optional(),
          lineStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
          find: z
            .string()
            .optional()
            .describe("On update_node for a Text Box: the exact text to replace once."),
          replace: z
            .string()
            .optional()
            .describe("On update_node for a Text Box: the text to put in place of find."),
          append: z
            .string()
            .optional()
            .describe("On update_node for a Text Box: text or HTML to append to its end."),
          format: z
            .enum(["text", "html"])
            .optional()
            .describe(
              "The format of a Text Box append; text becomes paragraphs, html is as given."
            ),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "edit_canvas", async (args) => editCanvas(client, args as any))
    );
    server.registerTool(
      "create_canvas",
      {
        title: "Create canvas",
        description:
          "Create a new empty Canvas, optionally with a title, and print its full id and the Last Edited value that edit_canvas takes as expectedLastEdited. A Canvas has no Checkpoint, so none is taken.",
        inputSchema: z.object({
          title: z.string().optional(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "create_canvas", async (args) => createCanvas(client, args as any))
    );
    server.registerTool(
      "rename_canvas",
      {
        title: "Rename canvas",
        description:
          "Rename one Canvas; give expectedLastEdited from read_canvas or create_canvas, and the rename is refused if the Canvas changed since. A Canvas has no Checkpoint, so none is taken.",
        inputSchema: z.object({
          canvas: z.string().min(8),
          expectedLastEdited: z
            .string()
            .optional()
            .describe("The full ISO Last Edited read_canvas prints; required."),
          title: z.string(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "rename_canvas", async (args) => renameCanvas(client, args as any))
    );
    server.registerTool(
      "delete_canvas",
      {
        title: "Delete canvas",
        description:
          "Delete one Canvas through the normal Delete path, so a Synced Item is confirmed in Deletion Review before a sync carries it, and return the whole Canvas as read_canvas prints it in one result. Give expectedLastEdited from read_canvas; the delete is refused if the Canvas changed since. A Canvas cannot be restored from Version history, and Drawings, the viewport and Widget storage are not in the output and cannot be rebuilt. Nodes and Connections can be rebuilt with create_canvas then edit_canvas. Canvas Widget HTML and Canvas Image src appear only with includeWidgetHtml and includeImageSrc. A Canvas has no Checkpoint, so none is taken.",
        inputSchema: z.object({
          canvas: z.string().min(8),
          expectedLastEdited: z
            .string()
            .optional()
            .describe("The full ISO Last Edited read_canvas prints; required."),
          includeWidgetHtml: z.boolean().optional().describe("same meaning as on read_canvas"),
          includeImageSrc: z.boolean().optional().describe("same meaning as on read_canvas"),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      recorded(record, "delete_canvas", async (args) => deleteCanvas(client, args as any))
    );
  }
  return server;
}
