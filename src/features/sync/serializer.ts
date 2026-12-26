import { getDatabase } from "@/lib/db";
import { applyBookSnapshotData, removeBookRow, type AppliedBook } from "@/features/books/write";
import { applyNoteSnapshotData, removeNoteRow } from "@/features/notes/write";
import {
  applyCanvasSnapshotData,
  fetchStoredCanvas,
  removeCanvasRow,
} from "@/features/canvas/write";
import {
  normalizeCanvasSnapshotJson,
  normalizeNoteSnapshotJson,
} from "@/features/sync/sync-codec-handlers";
import { stringifySnapshotAsync } from "@/features/sync/sync-codec";
import type { ChangeOrigin } from "@/features/sync/change-feed";
import type {
  BookSnapshot,
  CanvasSnapshot,
  NoteSnapshot,
  PresentationSnapshot,
} from "@/features/sync/types";
import {
  applyPresentationSnapshotData,
  readPresentationRow,
  removePresentationRow,
} from "@/features/presentations/write";
import type { Note } from "@/features/notes/types";
import type { Canvas } from "@/features/canvas/types";

interface BookRow {
  id: string;
  title: string;
  subtitle: string | null;
  author_name: string;
  description: string | null;
  genre: string | null;
  language: string;
  cover_image_path: string | null;
  cover_data: string | null;
  word_count: number;
  target_word_count: number | null;
  status: string;
  created_at: number;
  updated_at: number;
  content_updated_at: number | null;
  last_opened_at: number | null;
  last_chapter_id: string | null;
}

interface ChapterRow {
  id: string;
  book_id: string;
  title: string;
  content: string | null;
  synopsis: string | null;
  order: number;
  parent_id: string | null;
  chapter_type: string;
  word_count: number;
  status: string;
  is_included_in_export: number;
  created_at: number;
  updated_at: number;
}

export async function serializeBook(bookId: string): Promise<string> {
  const db = await getDatabase();

  const books = await db.select<BookRow[]>("SELECT * FROM books WHERE id = ?", [bookId]);

  if (books.length === 0) {
    throw new Error(`Book not found: ${bookId}`);
  }

  const bookRow = books[0];
  const chapters = await db.select<ChapterRow[]>(
    'SELECT * FROM chapters WHERE book_id = ? ORDER BY "order" ASC',
    [bookId]
  );

  const snapshot: BookSnapshot = {
    book: {
      id: bookRow.id,
      title: bookRow.title,
      subtitle: bookRow.subtitle,
      authorName: bookRow.author_name,
      description: bookRow.description,
      genre: bookRow.genre,
      language: bookRow.language,
      coverImagePath: bookRow.cover_image_path,
      coverData: bookRow.cover_data,
      wordCount: bookRow.word_count,
      targetWordCount: bookRow.target_word_count,
      status: bookRow.status,
      createdAt: bookRow.created_at,
      updatedAt: bookRow.updated_at,
      contentUpdatedAt: bookRow.content_updated_at ?? bookRow.updated_at,
      lastOpenedAt: bookRow.last_opened_at,
      lastChapterId: bookRow.last_chapter_id,
    },
    chapters: chapters.map((ch) => ({
      id: ch.id,
      bookId: ch.book_id,
      title: ch.title,
      content: ch.content,
      synopsis: ch.synopsis,
      order: ch.order,
      parentId: ch.parent_id,
      chapterType: ch.chapter_type,
      wordCount: ch.word_count,
      status: ch.status,
      isIncludedInExport: Boolean(ch.is_included_in_export),
      createdAt: ch.created_at,
      updatedAt: ch.updated_at,
    })),
  };

  return stringifySnapshotAsync(snapshot);
}

export async function applyBookSnapshot(
  snapshot: BookSnapshot,
  origin: ChangeOrigin = "remote"
): Promise<AppliedBook> {
  return applyBookSnapshotData(snapshot, origin);
}

interface NoteRow {
  id: string;
  book_id: string | null;
  title: string;
  content: string | null;
  language: string | null;
  tags: string | null;
  pinned: number;
  order: number;
  word_count: number;
  collapsed_headings: string | null;
  created_at: number;
  updated_at: number;
  content_updated_at: number | null;
}

export async function serializeNote(noteId: string): Promise<string> {
  const db = await getDatabase();

  const notes = await db.select<NoteRow[]>("SELECT * FROM notes WHERE id = ?", [noteId]);

  if (notes.length === 0) {
    throw new Error(`Note not found: ${noteId}`);
  }

  const row = notes[0];
  const snapshot: NoteSnapshot = {
    note: {
      id: row.id,
      bookId: row.book_id,
      title: row.title,
      content: row.content,
      language: row.language ?? "en",
      tags: row.tags,
      pinned: Boolean(row.pinned),
      order: row.order,
      wordCount: row.word_count,
      collapsedHeadings: row.collapsed_headings,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      contentUpdatedAt: row.content_updated_at ?? row.updated_at,
    },
  };

  return stringifySnapshotAsync(snapshot);
}

export function normalizeNoteSnapshotForSync(json: string): string {
  return normalizeNoteSnapshotJson(json);
}

export function normalizeCanvasSnapshotForSync(json: string): string {
  return normalizeCanvasSnapshotJson(json);
}

interface CanvasRow {
  id: string;
  title: string;
  doc: string;
  pinned: number;
  order: number;
  created_at: number;
  updated_at: number;
  content_updated_at: number | null;
}

export async function serializeCanvas(canvasId: string): Promise<string> {
  const db = await getDatabase();

  const rows = await db.select<CanvasRow[]>("SELECT * FROM canvases WHERE id = ?", [canvasId]);

  if (rows.length === 0) {
    throw new Error(`Canvas not found: ${canvasId}`);
  }

  const row = rows[0];
  let doc: unknown;
  try {
    const parsed = JSON.parse(row.doc) as Record<string, unknown>;
    const { viewport: _viewport, ...content } = parsed;
    doc = content;
  } catch {
    throw new Error(`Canvas document is corrupt: ${canvasId}`);
  }

  const snapshot: CanvasSnapshot = {
    canvas: {
      id: row.id,
      title: row.title,
      pinned: Boolean(row.pinned),
      order: row.order,
      doc,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      contentUpdatedAt: row.content_updated_at ?? row.updated_at,
    },
  };

  return stringifySnapshotAsync(snapshot);
}

export async function applyCanvasSnapshot(
  snapshot: CanvasSnapshot,
  origin: ChangeOrigin = "remote"
): Promise<Canvas> {
  return applyCanvasSnapshotData(snapshot, origin);
}

export async function fetchCanvas(canvasId: string): Promise<Canvas | null> {
  return fetchStoredCanvas(canvasId);
}

export async function applyNoteSnapshot(
  snapshot: NoteSnapshot,
  origin: ChangeOrigin = "remote"
): Promise<Note> {
  return applyNoteSnapshotData(snapshot, origin);
}

export async function removeLocalNote(noteId: string): Promise<void> {
  await removeNoteRow(noteId, "remote");
}

export async function removeLocalCanvas(canvasId: string): Promise<void> {
  await removeCanvasRow(canvasId, "remote");
}

export async function removeLocalBook(bookId: string): Promise<void> {
  await removeBookRow(bookId, "remote");
}

export async function serializePresentation(presentationId: string): Promise<string> {
  const row = await readPresentationRow(presentationId);
  if (!row) throw new Error(`Presentation not found: ${presentationId}`);
  let doc: unknown;
  try {
    doc = JSON.parse(row.doc);
  } catch {
    throw new Error(`Presentation document is corrupt: ${presentationId}`);
  }
  const snapshot: PresentationSnapshot = { presentation: { ...row, doc } };
  return stringifySnapshotAsync(snapshot);
}

export async function applyPresentationSnapshot(snapshot: PresentationSnapshot): Promise<void> {
  await applyPresentationSnapshotData(snapshot);
}

export async function removeLocalPresentation(presentationId: string): Promise<void> {
  await removePresentationRow(presentationId);
}
