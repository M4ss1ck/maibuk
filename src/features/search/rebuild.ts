import type { AtomicStatement } from "@/lib/platform/types";
import { getDatabase } from "@/lib/db";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import {
  SEARCH_FTS_DELETE_ALL,
  SEARCH_FTS_REBUILD,
  SEARCH_REBUILD_MARKER_KEY,
  SEARCH_TEXT_TABLE,
  createSearchTriggerStatements,
  dropSearchTriggerStatements,
} from "@/features/search/schema";
import {
  bookFieldBlocks,
  canvasBlocks,
  chapterContentBlocks,
  noteContentBlocks,
} from "@/features/search/extract";
import {
  bookSearchStatements,
  canvasSearchStatements,
  chapterSearchStatements,
  noteSearchStatements,
  rebuildSearchRowsStatements,
} from "@/features/search/statements";

export const SEARCH_INDEX_VERSION = 2;

export const SEARCH_INDEX_VERSION_KEY = "search_index_version";

const PAGE_SIZE = 20;

type StatusListener = () => void;

let rebuilding = false;
let currentRun: Promise<void> | null = null;
let restartRequested = false;
let listeners = new Set<StatusListener>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function setRebuilding(value: boolean): void {
  if (rebuilding === value) return;
  rebuilding = value;
  notify();
}

export function isSearchIndexRebuilding(): boolean {
  return rebuilding;
}

export function subscribeSearchIndexStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function settingStatement(key: string, value: string): AtomicStatement {
  return {
    sql: `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    params: [key, value, nowSeconds()],
  };
}

interface BookPageRow {
  rowid: number;
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
}

interface ChapterPageRow {
  rowid: number;
  id: string;
  book_id: string;
  content: string | null;
}

interface NotePageRow {
  rowid: number;
  id: string;
  book_id: string | null;
  content: string | null;
}

interface CanvasPageRow {
  rowid: number;
  id: string;
  doc: string;
}

async function rebuildBooks(): Promise<void> {
  const db = await getDatabase();
  let after = 0;
  for (;;) {
    const page = await db.select<BookPageRow[]>(
      `SELECT rowid, id, title, subtitle, description FROM books
       WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      [after, PAGE_SIZE]
    );
    if (page.length === 0) break;
    const now = nowSeconds();
    await db.executeAtomic(
      rebuildSearchRowsStatements(
        page.map((row) => ({
          itemKind: "book",
          itemId: row.id,
          bookId: row.id,
          blocks: bookFieldBlocks(row),
          updatedAt: now,
        }))
      )
    );
    after = page[page.length - 1].rowid;
    if (page.length < PAGE_SIZE) break;
    await yieldToEventLoop();
  }
}

async function rebuildChapters(): Promise<void> {
  const db = await getDatabase();
  let after = 0;
  for (;;) {
    const page = await db.select<ChapterPageRow[]>(
      `SELECT rowid, id, book_id, content FROM chapters
       WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      [after, PAGE_SIZE]
    );
    if (page.length === 0) break;
    const now = nowSeconds();
    await db.executeAtomic(
      rebuildSearchRowsStatements(
        page.map((row) => ({
          itemKind: "chapter",
          itemId: row.id,
          bookId: row.book_id,
          blocks: chapterContentBlocks(row.content),
          updatedAt: now,
        }))
      )
    );
    after = page[page.length - 1].rowid;
    if (page.length < PAGE_SIZE) break;
    await yieldToEventLoop();
  }
}

async function rebuildNotes(): Promise<void> {
  const db = await getDatabase();
  let after = 0;
  for (;;) {
    const page = await db.select<NotePageRow[]>(
      `SELECT rowid, id, book_id, content FROM notes
       WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      [after, PAGE_SIZE]
    );
    if (page.length === 0) break;
    const now = nowSeconds();
    await db.executeAtomic(
      rebuildSearchRowsStatements(
        page.map((row) => ({
          itemKind: "note",
          itemId: row.id,
          bookId: row.book_id,
          blocks: noteContentBlocks(row.content),
          updatedAt: now,
        }))
      )
    );
    after = page[page.length - 1].rowid;
    if (page.length < PAGE_SIZE) break;
    await yieldToEventLoop();
  }
}

function parseCanvasDoc(raw: unknown): unknown {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

async function rebuildCanvases(): Promise<void> {
  const db = await getDatabase();
  let after = 0;
  for (;;) {
    const page = await db.select<CanvasPageRow[]>(
      `SELECT rowid, id, doc FROM canvases
       WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      [after, PAGE_SIZE]
    );
    if (page.length === 0) break;
    const now = nowSeconds();
    await db.executeAtomic(
      rebuildSearchRowsStatements(
        page.map((row) => ({
          itemKind: "canvas",
          itemId: row.id,
          bookId: null,
          blocks: canvasBlocks(parseCanvasDoc(row.doc)),
          updatedAt: now,
        }))
      )
    );
    after = page[page.length - 1].rowid;
    if (page.length < PAGE_SIZE) break;
    await yieldToEventLoop();
  }
}

async function sweepSavedItems(since: number): Promise<void> {
  const db = await getDatabase();
  const [books, chapters, notes, canvases] = await Promise.all([
    db.select<BookPageRow[]>(
      `SELECT rowid, id, title, subtitle, description FROM books
       WHERE updated_at >= ? ORDER BY rowid`,
      [since]
    ),
    db.select<ChapterPageRow[]>(
      `SELECT rowid, id, book_id, content FROM chapters
       WHERE updated_at >= ? ORDER BY rowid`,
      [since]
    ),
    db.select<NotePageRow[]>(
      `SELECT rowid, id, book_id, content FROM notes
       WHERE updated_at >= ? ORDER BY rowid`,
      [since]
    ),
    db.select<CanvasPageRow[]>(
      `SELECT rowid, id, doc FROM canvases
       WHERE updated_at >= ? ORDER BY rowid`,
      [since]
    ),
  ]);
  if (books.length + chapters.length + notes.length + canvases.length === 0) return;

  const now = nowSeconds();
  await db.executeAtomic([
    ...books.flatMap((row) =>
      bookSearchStatements(
        { id: row.id, title: row.title, subtitle: row.subtitle, description: row.description },
        now
      )
    ),
    ...chapters.flatMap((row) =>
      chapterSearchStatements({ id: row.id, bookId: row.book_id, content: row.content }, now)
    ),
    ...notes.flatMap((row) =>
      noteSearchStatements({ id: row.id, bookId: row.book_id, content: row.content }, now)
    ),
    ...canvases.flatMap((row) =>
      canvasSearchStatements({ id: row.id, doc: parseCanvasDoc(row.doc) }, now)
    ),
  ]);
}

async function closeInterruptedRebuild(): Promise<void> {
  try {
    const db = await getDatabase();
    await db.executeAtomic([
      SEARCH_FTS_REBUILD,
      ...createSearchTriggerStatements(),
      settingStatement(SEARCH_REBUILD_MARKER_KEY, "0"),
      settingStatement(SEARCH_INDEX_VERSION_KEY, "0"),
    ]);
  } catch (error) {
    console.warn("[search] closing an interrupted index rebuild failed:", error);
  }
}

async function rebuildOnce(): Promise<void> {
  if (isTutorialLibraryActive()) return;

  const db = await getDatabase();
  const startedAt = nowSeconds() - 1;

  await db.executeAtomic([
    settingStatement(SEARCH_REBUILD_MARKER_KEY, "1"),
    ...dropSearchTriggerStatements(),
    SEARCH_FTS_DELETE_ALL,
    `DELETE FROM ${SEARCH_TEXT_TABLE}`,
  ]);

  try {
    await rebuildBooks();
    await rebuildChapters();
    await rebuildNotes();
    await rebuildCanvases();
    await sweepSavedItems(startedAt);

    await db.executeAtomic([
      SEARCH_FTS_REBUILD,
      ...createSearchTriggerStatements(),
      settingStatement(SEARCH_REBUILD_MARKER_KEY, "0"),
      settingStatement(SEARCH_INDEX_VERSION_KEY, String(SEARCH_INDEX_VERSION)),
    ]);
  } catch (error) {
    await closeInterruptedRebuild();
    throw error;
  }
}

async function rebuildLoop(): Promise<void> {
  do {
    restartRequested = false;
    await rebuildOnce();
  } while (restartRequested);
}

export function requestSearchRebuild(): Promise<void> {
  if (currentRun) {
    restartRequested = true;
    return currentRun.then(() => (restartRequested ? requestSearchRebuild() : undefined));
  }
  setRebuilding(true);
  currentRun = rebuildLoop().finally(() => {
    currentRun = null;
    setRebuilding(false);
  });
  return currentRun;
}

export async function awaitSearchIndexRebuild(): Promise<void> {
  while (currentRun) {
    await currentRun;
  }
}

interface IndexState {
  version: number | null;
  interrupted: boolean;
}

async function readIndexState(): Promise<IndexState> {
  const db = await getDatabase();
  const rows = await db.select<{ key: string; value: string }[]>(
    "SELECT key, value FROM settings WHERE key IN (?, ?)",
    [SEARCH_INDEX_VERSION_KEY, SEARCH_REBUILD_MARKER_KEY]
  );
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const rawVersion = values.get(SEARCH_INDEX_VERSION_KEY);
  const version = rawVersion === undefined ? Number.NaN : Number.parseInt(rawVersion, 10);
  return {
    version: Number.isFinite(version) ? version : null,
    interrupted: values.get(SEARCH_REBUILD_MARKER_KEY) === "1",
  };
}

async function countRows(sql: string): Promise<number> {
  const db = await getDatabase();
  const rows = await db.select<{ count: number }[]>(sql);
  return rows[0]?.count ?? 0;
}

export async function ensureSearchIndex(): Promise<void> {
  if (isTutorialLibraryActive()) return;

  const state = await readIndexState();
  if (state.interrupted || state.version !== SEARCH_INDEX_VERSION) {
    await requestSearchRebuild();
    return;
  }

  const [indexed, library] = await Promise.all([
    countRows("SELECT COUNT(*) AS count FROM search_text"),
    countRows(`SELECT (
      (SELECT COUNT(*) FROM books) +
      (SELECT COUNT(*) FROM chapters) +
      (SELECT COUNT(*) FROM notes) +
      (SELECT COUNT(*) FROM canvases)
    ) AS count`),
  ]);

  if (indexed === 0 && library > 0) {
    await requestSearchRebuild();
  }
}

export function installSearchIndex(): () => void {
  void ensureSearchIndex().catch((error) => {
    console.warn("[search] building the Library index failed:", error);
  });
  return () => {};
}

export function resetSearchIndexForTests(): void {
  rebuilding = false;
  currentRun = null;
  restartRequested = false;
  listeners = new Set();
}
