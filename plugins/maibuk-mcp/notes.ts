import type { CallToolResult } from "@modelcontextprotocol/server";
import type { PluginClient } from "@/plugin-sdk";
import {
  errorResult,
  excerptOf,
  isConflict,
  isoDate,
  libraryCall,
  pageLines,
  readWindow,
  resolveRef,
  shortId,
  titleOrUntitled,
} from "./library";
import { bookLine } from "./books";
import {
  changedSinceMessage,
  contentOf,
  editModeOf,
  guardedEdit,
  type EditModeArgs,
  type EditTerms,
  type WriteGuard,
} from "./edits";

const NOTE_TERMS: EditTerms = { noun: "Note", readTool: "read_note" };

export interface ListNotesArgs {
  book?: string;
  tag?: string;
  cursor?: string;
  limit?: number;
  detail?: "titles" | "excerpts";
}

type NoteRow = Awaited<ReturnType<PluginClient["library"]["notes"]["list"]>>[number];
type FullNote = NonNullable<Awaited<ReturnType<PluginClient["library"]["notes"]["get"]>>>;

function noteLine(note: NoteRow, allIds: readonly string[]): string {
  const sid = shortId(note.id, allIds);
  const title = titleOrUntitled(note.title);
  const base = `${sid}  ${title}  ${note.wordCount} words  ${isoDate(note.updatedAt)}`;
  if (note.tags.length === 0) return base;
  return `${base}  Tags: ${note.tags.join(", ")}`;
}

async function noteIdentityLines(
  client: PluginClient,
  full: FullNote,
  allIds: readonly string[]
): Promise<string[]> {
  let bookHeaderLine: string;
  if (full.bookId === null) {
    bookHeaderLine = "Book: Unfiled";
  } else {
    const books = await client.library.books.list();
    const book = books.find((entry) => entry.id === full.bookId);
    bookHeaderLine =
      book !== undefined
        ? `Book: ${shortId(
            book.id,
            books.map((entry) => entry.id)
          )}  ${titleOrUntitled(book.title)}`
        : `Book: ${full.bookId}`;
  }
  const tagsLine = full.tags.length === 0 ? "Tags: none" : `Tags: ${full.tags.join(", ")}`;
  return [
    `Note ${shortId(full.id, allIds)}: ${titleOrUntitled(full.title)}`,
    bookHeaderLine,
    tagsLine,
  ];
}

export interface ReadNoteArgs {
  note: string;
  format?: "text" | "html";
  offset?: number;
  length?: number;
}

export async function readNote(client: PluginClient, args: ReadNoteArgs): Promise<CallToolResult> {
  const ref = (args.note ?? "").trim();
  const format = args.format ?? "text";

  return libraryCall(async () => {
    const notes = await client.library.notes.list();
    const allIds = notes.map((note) => note.id);

    const resolved = resolveRef({
      ref,
      rows: notes,
      noun: "Note",
      listTool: "list_notes",
      tool: "read_note",
      line: (note) => noteLine(note, allIds),
    });
    if ("result" in resolved) return resolved.result;

    const full = await client.library.notes.get({ noteId: resolved.row.id });
    if (!full) {
      return errorResult(`No Note has the id ${ref}; call list_notes to see the Notes.`);
    }

    const content = format === "html" ? full.content.html : full.content.text;
    const windowed = readWindow(content, args.offset, args.length);
    if ("pastEnd" in windowed) {
      return errorResult(
        `The offset ${args.offset} is past the end of the Note (${windowed.total} characters); call read_note with a smaller offset.`
      );
    }

    const identity = await noteIdentityLines(client, full, allIds);
    const header = [
      ...identity,
      `Words: ${full.wordCount}`,
      `Last Edited: ${new Date(full.updatedAt).toISOString()}`,
      `Format: ${format}`,
      `Characters ${windowed.start}-${windowed.end} of ${windowed.total}`,
      windowed.nextOffset === null ? "End of Note." : `Next offset: ${windowed.nextOffset}`,
    ].join("\n");

    return {
      content: [
        { type: "text", text: header },
        { type: "text", text: windowed.window },
      ],
    };
  });
}

export interface WriteNoteArgs {
  note?: string;
  book?: string | null;
  title?: string;
  expectedLastEdited?: string;
  text?: string;
  html?: string;
  tags?: string[];
}

async function resolveNote(
  client: PluginClient,
  ref: string,
  tool: string
): Promise<{ full: FullNote } | { result: CallToolResult }> {
  const notes = await client.library.notes.list();
  const allIds = notes.map((note) => note.id);

  const resolved = resolveRef({
    ref,
    rows: notes,
    noun: "Note",
    listTool: "list_notes",
    tool,
    line: (note) => noteLine(note, allIds),
  });
  if ("result" in resolved) return resolved;

  const full = await client.library.notes.get({ noteId: resolved.row.id });
  if (!full) {
    return { result: errorResult(`No Note has the id ${ref}; call list_notes to see the Notes.`) };
  }
  return { full };
}

async function resolveBook(
  client: PluginClient,
  ref: string,
  tool: string
): Promise<{ bookId: string; bookTitle: string } | { result: CallToolResult }> {
  const books = await client.library.books.list();
  const allBookIds = books.map((book) => book.id);
  const resolved = resolveRef({
    ref: ref.trim(),
    rows: books,
    noun: "Book",
    listTool: "list_books",
    tool,
    line: (book) => bookLine(book, allBookIds),
  });
  if ("result" in resolved) return resolved;
  return { bookId: resolved.row.id, bookTitle: resolved.row.title };
}

export async function writeNote(
  client: PluginClient,
  args: WriteNoteArgs,
  writeGuard: WriteGuard
): Promise<CallToolResult> {
  const noteRef = args.note;

  if (args.text !== undefined && args.html !== undefined) {
    return errorResult(
      "Give the new content as text or as html, not both; call write_note again with only one of them."
    );
  }
  if (args.title !== undefined && args.title.trim().length > 500) {
    return errorResult(
      "A title can be at most 500 characters; call write_note with a shorter one."
    );
  }

  if (noteRef === undefined) {
    if (args.expectedLastEdited !== undefined) {
      return errorResult(
        "expectedLastEdited is only for replacing a Note's content; to create, call write_note with title and no expectedLastEdited."
      );
    }

    const title = args.title === undefined ? "" : args.title.trim();
    const bookRef = args.book ?? null;

    return libraryCall(async () => {
      let bookId: string | null = null;
      let bookTitle = "";
      if (bookRef !== null) {
        const resolved = await resolveBook(client, bookRef, "write_note");
        if ("result" in resolved) return resolved.result;
        bookId = resolved.bookId;
        bookTitle = resolved.bookTitle;
      }

      if (bookId !== null) {
        const checkpoint = await writeGuard.ensureCheckpoint(bookId);
        if (checkpoint !== null) return checkpoint;
      }

      const content = contentOf(args);
      const { noteId: newId } = await client.library.notes.create({
        title,
        ...(bookId === null ? {} : { bookId }),
        ...(content === null ? {} : { content }),
        ...(args.tags === undefined ? {} : { tags: args.tags }),
      });

      const stored = await client.library.notes.get({ noteId: newId });
      const allIds = (await client.library.notes.list()).map((note) => note.id);
      const lastEdited = new Date(stored?.updatedAt ?? Date.now()).toISOString();
      const place =
        bookId === null ? "as an Unfiled Note" : `in Book ${titleOrUntitled(bookTitle)}`;
      return {
        content: [
          {
            type: "text",
            text: `Created Note ${titleOrUntitled(title)} ${place}; its id is ${shortId(newId, allIds)}.\nLast Edited: ${lastEdited}`,
          },
        ],
      };
    });
  }

  if (args.expectedLastEdited === undefined) {
    return errorResult(
      "Give expectedLastEdited from read_note; call read_note first to get Last Edited."
    );
  }
  const wantsChange =
    args.text !== undefined ||
    args.html !== undefined ||
    args.title !== undefined ||
    args.tags !== undefined ||
    args.book !== undefined;
  if (!wantsChange) {
    return errorResult(
      "Give text or html content, a title, Tags, or a Book to change the Note; call read_note to see it."
    );
  }
  const expectedLastEdited = args.expectedLastEdited;
  const noteRefTrimmed = noteRef.trim();

  return libraryCall(async () => {
    const resolved = await resolveNote(client, noteRefTrimmed, "write_note");
    if ("result" in resolved) return resolved.result;

    const full = resolved.full;

    const current = new Date(full.updatedAt).toISOString();
    if (expectedLastEdited.trim() !== current) {
      return errorResult(changedSinceMessage(current, NOTE_TERMS));
    }

    let destinationId = full.bookId;
    let destinationTitle = "";
    if (args.book === null) {
      destinationId = null;
    } else if (args.book !== undefined) {
      const destination = await resolveBook(client, args.book, "write_note");
      if ("result" in destination) return destination.result;
      destinationId = destination.bookId;
      destinationTitle = destination.bookTitle;
    }
    const moved = destinationId !== full.bookId;

    const touched = new Set(
      [full.bookId, destinationId].filter((bookId): bookId is string => bookId !== null)
    );
    for (const bookId of touched) {
      const checkpoint = await writeGuard.ensureCheckpoint(bookId);
      if (checkpoint !== null) return checkpoint;
    }

    const title = args.title === undefined ? undefined : args.title.trim();
    const content = contentOf(args);
    try {
      await client.library.notes.update({
        noteId: full.id,
        ...(content === null ? {} : { content }),
        ...(title === undefined ? {} : { title }),
        ...(args.tags === undefined ? {} : { tags: args.tags }),
        ...(args.book === undefined ? {} : { bookId: destinationId }),
        expectedUpdatedAt: full.updatedAt,
      });
    } catch (error) {
      if (!isConflict(error)) throw error;
      const fresh = await client.library.notes.get({ noteId: full.id });
      const freshLastEdited = new Date((fresh ?? full).updatedAt).toISOString();
      return errorResult(changedSinceMessage(freshLastEdited, NOTE_TERMS));
    }

    const stored = await client.library.notes.get({ noteId: full.id });
    const newTitle = title ?? full.title;
    const place = moved
      ? destinationId === null
        ? " It is now an Unfiled Note."
        : ` It is now in Book ${titleOrUntitled(destinationTitle)}.`
      : "";
    return {
      content: [
        {
          type: "text",
          text: `Replaced the whole of Note ${titleOrUntitled(newTitle)}.${place}\nLast Edited: ${new Date(
            (stored ?? full).updatedAt
          ).toISOString()}`,
        },
      ],
    };
  });
}

export interface EditNoteArgs extends EditModeArgs {
  note: string;
}

export async function editNote(
  client: PluginClient,
  args: EditNoteArgs,
  writeGuard: WriteGuard
): Promise<CallToolResult> {
  const ref = (args.note ?? "").trim();
  const mode = editModeOf(args, NOTE_TERMS);
  if ("result" in mode) return mode.result;

  return libraryCall(async () => {
    const resolved = await resolveNote(client, ref, "edit_note");
    if ("result" in resolved) return resolved.result;

    const full = resolved.full;

    return guardedEdit({
      initial: full,
      mode,
      terms: NOTE_TERMS,
      ensureCheckpoint: () =>
        full.bookId === null ? Promise.resolve(null) : writeGuard.ensureCheckpoint(full.bookId),
      read: () => client.library.notes.get({ noteId: full.id }),
      write: (html, expectedUpdatedAt) =>
        client.library.notes.update({
          noteId: full.id,
          content: { html },
          expectedUpdatedAt,
        }),
      missing: errorResult(`No Note has the id ${ref}; call list_notes to see the Notes.`),
    });
  });
}

export interface DeleteNoteArgs {
  note: string;
}

export async function deleteNote(
  client: PluginClient,
  args: DeleteNoteArgs,
  writeGuard: WriteGuard
): Promise<CallToolResult> {
  const ref = (args.note ?? "").trim();

  return libraryCall(async () => {
    const resolved = await resolveNote(client, ref, "delete_note");
    if ("result" in resolved) return resolved.result;

    const full = resolved.full;

    if (full.bookId !== null) {
      const checkpoint = await writeGuard.ensureCheckpoint(full.bookId);
      if (checkpoint !== null) return checkpoint;
    }

    const allIds = (await client.library.notes.list()).map((note) => note.id);
    const identity = await noteIdentityLines(client, full, allIds);

    await client.library.notes.delete({ noteId: full.id });

    const title = titleOrUntitled(full.title);
    const sentence = `Deleted Note ${title} through the normal Delete path, so a sync carries it the way it carries a Delete the author made. Its whole text follows, then its HTML; to restore it, call write_note with the html argument.`;
    return {
      content: [
        { type: "text", text: [sentence, ...identity].join("\n") },
        { type: "text", text: full.content.text },
        { type: "text", text: `HTML:\n${full.content.html}` },
      ],
    };
  });
}

export async function listNotes(
  client: PluginClient,
  args: ListNotesArgs
): Promise<CallToolResult> {
  return libraryCall(async () => {
    const notes = await client.library.notes.list();

    const allIds = notes.map((note) => note.id);

    let filtered = notes;

    const bookRef = args?.book?.trim();
    if (bookRef !== undefined && bookRef !== "") {
      if (bookRef.toLowerCase() === "unfiled") {
        filtered = filtered.filter((note) => note.bookId === null);
      } else {
        const books = await client.library.books.list();
        const bookIds = books.map((book) => book.id);
        const resolved = resolveRef({
          ref: bookRef,
          rows: books,
          noun: "Book",
          listTool: "list_books",
          tool: "list_notes",
          line: (book) => bookLine(book, bookIds),
        });
        if ("result" in resolved) return resolved.result;
        const bookId = resolved.row.id;
        filtered = filtered.filter((note) => note.bookId === bookId);
      }
    }

    const tagRef = args?.tag?.trim();
    if (tagRef !== undefined && tagRef !== "") {
      const needle = tagRef.toLowerCase();
      filtered = filtered.filter((note) =>
        note.tags.some((tag) => tag.trim().toLowerCase() === needle)
      );
    }

    const sorted = [...filtered].sort((a, b) => {
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    const excerpts = (args?.detail ?? "titles") === "excerpts";

    return pageLines({
      rows: sorted,
      cursor: args?.cursor,
      limit: args?.limit,
      noun: "Notes",
      tool: "list_notes",
      lines: async (note) => {
        const line = noteLine(note, allIds);
        if (!excerpts) return [line];
        const full = await client.library.notes.get({ noteId: note.id });
        const excerpt = excerptOf(full?.content.text ?? "");
        return excerpt === "" ? [line] : [line, `  ${excerpt}`];
      },
    });
  });
}
