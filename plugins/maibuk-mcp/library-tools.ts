import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { PluginClient } from "@/plugin-sdk";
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

export interface LibraryToolContext {
  client: PluginClient;
  writeGuard: WriteGuard;
}

export interface LibraryTool {
  name: string;
  summary: string;
  description: string;
  input: z.ZodType;
  writes: boolean;
  run(args: any, context: LibraryToolContext): Promise<CallToolResult>;
}

function libraryTool<Input extends z.ZodType>(
  tool: Omit<LibraryTool, "input" | "run"> & {
    input: Input;
    run(args: z.output<Input>, context: LibraryToolContext): Promise<CallToolResult>;
  }
): LibraryTool {
  return tool;
}

export const LIBRARY_TOOLS: readonly LibraryTool[] = [
  libraryTool({
    name: "list_books",
    summary: "List Books",
    description:
      "List Books in the Library, optionally filtered by Book Status, at most 50 per page. Pass the returned cursor to get the next page.",
    input: z.object({
      status: z.enum(BOOK_STATUSES).optional(),
      cursor: z.string().optional(),
      limit: z.number().int().min(1).optional(),
      detail: z.enum(["titles", "excerpts"]).optional(),
    }),
    writes: false,
    run: (args, { client }) => listBooks(client, args),
  }),
  libraryTool({
    name: "get_book",
    summary: "Read one Book's details, Chapter list and Note titles",
    description:
      "Read one Book with its ordered Chapter list and its Note titles. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      book: z.string().min(8),
      detail: z.enum(["titles", "excerpts"]).optional(),
    }),
    writes: false,
    run: (args, { client }) => getBook(client, args),
  }),
  libraryTool({
    name: "read_chapter",
    summary: "Read a Chapter's text",
    description:
      "Read one Chapter's content as text or HTML, in windows of at most 50,000 characters, with its Last Edited and where to continue. Pass the returned next offset as offset to continue. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      chapter: z.string().min(8),
      format: z.enum(["text", "html"]).optional(),
      offset: z.number().int().min(0).optional(),
      length: z.number().int().min(1).optional(),
    }),
    writes: false,
    run: (args, { client }) => readChapter(client, args),
  }),
  libraryTool({
    name: "list_notes",
    summary: "List Notes, by Book or Tag",
    description:
      "List Notes, optionally only one Book's or the Unfiled ones and only those with a Tag, at most 50 per page. Pass the returned cursor to get the next page. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      book: z.string().optional(),
      tag: z.string().optional(),
      cursor: z.string().optional(),
      limit: z.number().int().min(1).optional(),
      detail: z.enum(["titles", "excerpts"]).optional(),
    }),
    writes: false,
    run: (args, { client }) => listNotes(client, args),
  }),
  libraryTool({
    name: "read_note",
    summary: "Read a Note's text and Tags",
    description:
      "Read one Note's content as text or HTML with its Tags, in windows of at most 50,000 characters, with its Last Edited and where to continue. Pass the returned next offset as offset to continue. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      note: z.string().min(8),
      format: z.enum(["text", "html"]).optional(),
      offset: z.number().int().min(0).optional(),
      length: z.number().int().min(1).optional(),
    }),
    writes: false,
    run: (args, { client }) => readNote(client, args),
  }),
  libraryTool({
    name: "read_canvas",
    summary: "Read a Canvas's nodes and Connections",
    description:
      "Read one Canvas's nodes and Connections, with its Last Edited and where to continue, in windows of at most 50,000 characters. Canvas Widget HTML and Canvas Image src are opt-in and withheld unless asked for. Pass the returned next offset as offset to continue. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      canvas: z.string().min(8),
      includeWidgetHtml: z.boolean().optional(),
      includeImageSrc: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      length: z.number().int().min(1).optional(),
    }),
    writes: false,
    run: (args, { client }) => readCanvas(client, args),
  }),
  libraryTool({
    name: "search_library",
    summary: "Find a word, name or passage; use before reading Chapters",
    description:
      "Search the Library's Books, Chapters, Notes, and Canvases for a word, name, or passage, instead of reading every Chapter; at most 50 hits per page. Each hit carries the id its read tool takes: a Chapter hit feeds read_chapter, a Note hit read_note, a Book hit get_book, a Canvas hit feeds read_canvas. Pass the returned cursor to get the next page. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
    writes: false,
    run: (args, { client }) => searchLibrary(client, args),
  }),
  libraryTool({
    name: "edit_chapter",
    summary: "Replace one piece of a Chapter or append to it",
    description:
      "Replace one exact piece of a Chapter's text, or append to its end, without sending the whole Chapter back. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      chapter: z.string().min(8),
      find: z.string().optional(),
      replace: z.string().optional(),
      append: z.string().optional(),
      format: z.enum(["text", "html"]).optional(),
    }),
    writes: true,
    run: (args, { client, writeGuard }) => editChapter(client, args, writeGuard),
  }),
  libraryTool({
    name: "write_chapter",
    summary: "Create a Chapter or replace its whole content",
    description:
      "Replace a Chapter's whole content with chapter and expectedLastEdited from read_chapter, or create a new Chapter with book, title, and optional position and content, as text (the host makes paragraphs) or html (the host sanitizes it). A replace is refused if the Chapter changed since it was read; prefer edit_chapter for small changes. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
    writes: true,
    run: (args, { client, writeGuard }) => writeChapter(client, args, writeGuard),
  }),
  libraryTool({
    name: "manage_chapter",
    summary: "Retitle, move, delete or set the status of a Chapter",
    description:
      "Change one Chapter's title, Chapter Type, or Chapter Status, move it to a new position among its Book's Chapters, or delete it. A delete goes through the normal Delete path, so the author confirms it in Deletion Review before a sync carries it, and the Checkpoint taken before the first write still holds the Chapter. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
      delete: z.boolean().optional().describe("Delete the Chapter; give no other field with it."),
    }),
    writes: true,
    run: (args, { client, writeGuard }) => manageChapter(client, args, writeGuard),
  }),
  libraryTool({
    name: "update_book",
    summary: "Change a Book's title and other details",
    description:
      "Change a Book's title, Author Name, Genre, Book Status, or Target Word Count. A null targetWordCount or an empty genre clears it. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
    writes: true,
    run: (args, { client, writeGuard }) => updateBook(client, args, writeGuard),
  }),
  libraryTool({
    name: "edit_note",
    summary: "Replace one piece of a Note or append to it",
    description:
      "Replace one exact piece of a Note's text, or append to its end, without sending the whole Note back. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      note: z.string().min(8),
      find: z.string().optional(),
      replace: z.string().optional(),
      append: z.string().optional(),
      format: z.enum(["text", "html"]).optional(),
    }),
    writes: true,
    run: (args, { client, writeGuard }) => editNote(client, args, writeGuard),
  }),
  libraryTool({
    name: "write_note",
    summary: "Create a Note or replace its content, title, Tags or Book",
    description:
      "Replace a Note's whole content, title, Tags, or Book with note and expectedLastEdited from read_note, or create a Note with title, Tags, and optional content in a Book, or as an Unfiled Note when book is null or absent, as text (the host makes paragraphs) or html (the host sanitizes it). A replace is refused if the Note changed since it was read. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
      tags: z.array(z.string()).optional().describe("The Tags to set, replacing the Note's own."),
    }),
    writes: true,
    run: (args, { client, writeGuard }) => writeNote(client, args, writeGuard),
  }),
  libraryTool({
    name: "delete_note",
    summary: "Delete a Note",
    description:
      "Delete one Note through the normal Delete path and return its whole text so it can be restored. A Note in a Book takes that Book's Checkpoint first; an Unfiled Note takes none. The author confirms the delete in Deletion Review before a sync carries it. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      note: z.string().min(8),
    }),
    writes: true,
    run: (args, { client, writeGuard }) => deleteNote(client, args, writeGuard),
  }),
  libraryTool({
    name: "edit_canvas",
    summary: "Add, change or remove Canvas nodes and Connections",
    description:
      "Add, update, or remove a Canvas's nodes and Connections. Node kinds are text (Text Box), label (Canvas Label), reference (Canvas Reference), image (Canvas Image), and widget (Canvas Widget). A Canvas Reference takes targetKind (note, book, chapter, or canvas) and an 8+ character target id, resolved to the full id before the write; an unknown target is refused and nothing is written. A Canvas Image takes imageBase64, decoded to bytes by the Host; a Canvas Widget takes html, size, live, fitLimits, and permissions, and only the author can turn its Network permission on, in the app. On update_node a Text Box also takes find and replace, or append, instead of text or html. Give expectedLastEdited from read_canvas; the edit is refused if the Canvas changed since, or if the node is locked. remove_node also removes the node's Connections, and remove_node and remove_connection are permanent: nothing restores them, and Canvas edits cannot be rolled back from Version history. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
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
        .describe("On a Canvas Reference: the kind of the Library item the target id points at."),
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
        .describe("The format of a Text Box append; text becomes paragraphs, html is as given."),
    }),
    writes: true,
    run: (args, { client }) => editCanvas(client, args),
  }),
  libraryTool({
    name: "create_canvas",
    summary: "Create an empty Canvas",
    description:
      "Create a new empty Canvas, optionally with a title, and print its full id and the Last Edited value that edit_canvas takes as expectedLastEdited. A Canvas has no Checkpoint, so none is taken.",
    input: z.object({
      title: z.string().optional(),
    }),
    writes: true,
    run: (args, { client }) => createCanvas(client, args),
  }),
  libraryTool({
    name: "rename_canvas",
    summary: "Rename a Canvas",
    description:
      "Rename one Canvas; give expectedLastEdited from read_canvas or create_canvas, and the rename is refused if the Canvas changed since. A Canvas has no Checkpoint, so none is taken. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      canvas: z.string().min(8),
      expectedLastEdited: z
        .string()
        .optional()
        .describe("The full ISO Last Edited read_canvas prints; required."),
      title: z.string(),
    }),
    writes: true,
    run: (args, { client }) => renameCanvas(client, args),
  }),
  libraryTool({
    name: "delete_canvas",
    summary: "Delete a Canvas",
    description:
      "Delete one Canvas through the normal Delete path, so a Synced Item is confirmed in Deletion Review before a sync carries it, and return the whole Canvas as read_canvas prints it in one result. Give expectedLastEdited from read_canvas; the delete is refused if the Canvas changed since. A Canvas cannot be restored from Version history, and Drawings, the viewport and Widget storage are not in the output and cannot be rebuilt. Nodes and Connections can be rebuilt with create_canvas then edit_canvas. Canvas Widget HTML and Canvas Image src appear only with includeWidgetHtml and includeImageSrc. A Canvas has no Checkpoint, so none is taken. Ids may be a prefix of 8 or more characters; an ambiguous one answers with its candidates.",
    input: z.object({
      canvas: z.string().min(8),
      expectedLastEdited: z
        .string()
        .optional()
        .describe("The full ISO Last Edited read_canvas prints; required."),
      includeWidgetHtml: z.boolean().optional().describe("same meaning as on read_canvas"),
      includeImageSrc: z.boolean().optional().describe("same meaning as on read_canvas"),
    }),
    writes: true,
    run: (args, { client }) => deleteCanvas(client, args),
  }),
];
