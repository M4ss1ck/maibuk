import { htmlToPlainText } from "@/components/editor/html-to-text";
import { plainTextToEditorHtml } from "@/components/editor/plain-text-html";
import {
  createChapterRow,
  deleteChapterRow,
  reorderChapterRows,
  updateChapterRow,
} from "@/features/chapters/write";
import { createBookRow, updateBookRow } from "@/features/books/write";
import type { BookStatus } from "@/features/books/types";
import type { ChapterStatus, ChapterType } from "@/features/chapters/types";
import { importEpubProject } from "@/features/import/epub-import-service";
import { scanEpub } from "@/features/import/epub-scanner";
import { parseCanvasDoc } from "@/features/canvas/serialization";
import type { CanvasDoc } from "@/features/canvas/types";
import {
  createCanvasRow,
  deleteCanvasRow,
  updateCanvasDocRow,
  updateCanvasRow,
} from "@/features/canvas/write";
import {
  applyPluginCanvasEdgePatch,
  buildPluginCanvasEdge,
  buildPluginCanvasNode,
  buildPluginCanvasNodePatch,
  normalizePluginCanvasDoc,
  sanitizePluginHtml,
  toPluginCanvasContent,
} from "@/features/plugins/canvas";
import {
  canImport,
  requiresAcknowledgement,
  type CompatibilityReport,
} from "@/features/import/types";
import { countWords } from "@/features/metrics/word-count";
import { normalizeNoteTags } from "@/features/notes/tags";
import { createNoteRow, deleteNoteRow, updateNoteRow } from "@/features/notes/write";
import type {
  PluginApiInput,
  PluginApiOutput,
  PluginBook,
  PluginCanvas,
  PluginCanvasAddEdgeInput,
  PluginCanvasAddNodeInput,
  PluginCanvasCreateInput,
  PluginCanvasDeleteInput,
  PluginCanvasRemoveEdgeInput,
  PluginCanvasRemoveNodeInput,
  PluginCanvasSummary,
  PluginCanvasUpdateEdgeInput,
  PluginCanvasUpdateInput,
  PluginCanvasUpdateNodeInput,
  PluginChapterSummary,
  PluginContent,
  PluginContentFragment,
  PluginNoteSummary,
} from "@/features/plugins/types";
import { DEFAULT_SEARCH_LIMIT, searchLibrary } from "@/features/search/search";
import type { SearchResult } from "@/features/search/types";
import {
  PendingEditsFlushError,
  flushForOutsideWrite,
  flushPendingEdits,
} from "@/features/sync/pending-edits";
import { TutorialIdLeakError, assertWritableId } from "@/features/tutorial/library-switch";
import { useVersionStore } from "@/features/versions/store";
import { getDatabase } from "@/lib/db";
import { PluginApiError } from "@/plugin-sdk/protocol";

type Row = Record<string, unknown>;

export { htmlToPlainText, sanitizePluginHtml };

function pluginContent(html: string | null | undefined): PluginContent {
  const safe = sanitizePluginHtml(html);
  return { text: htmlToPlainText(safe), html: safe };
}

function toMillis(seconds: unknown): number {
  return typeof seconds === "number" ? seconds * 1000 : 0;
}

function toBook(row: Row): PluginBook {
  return {
    id: row.id as string,
    title: row.title as string,
    subtitle: (row.subtitle as string | null) ?? null,
    authorName: row.author_name as string,
    genre: (row.genre as string | null) ?? null,
    language: (row.language as string | null) ?? "en",
    wordCount: (row.word_count as number) ?? 0,
    targetWordCount: (row.target_word_count as number | null) ?? null,
    status: (row.status as BookStatus | null) ?? "draft",
    updatedAt: toMillis(row.updated_at),
  };
}

function toChapterSummary(row: Row): PluginChapterSummary {
  return {
    id: row.id as string,
    bookId: row.book_id as string,
    title: row.title as string,
    order: row.order as number,
    parentId: (row.parent_id as string | null) ?? null,
    wordCount: (row.word_count as number) ?? 0,
    chapterType: (row.chapter_type as ChapterType | null) ?? "chapter",
    status: (row.status as ChapterStatus | null) ?? "draft",
    updatedAt: toMillis(row.updated_at),
  };
}

function parseTags(raw: unknown): string[] {
  if (typeof raw !== "string" || raw.length === 0) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === "string")
      : [];
  } catch {
    return [];
  }
}

function toNoteSummary(row: Row): PluginNoteSummary {
  return {
    id: row.id as string,
    bookId: (row.book_id as string | null) ?? null,
    title: row.title as string,
    language: (row.language as string | null) ?? null,
    tags: parseTags(row.tags),
    wordCount: (row.word_count as number) ?? 0,
    updatedAt: toMillis(row.updated_at),
  };
}

function toCanvasSummary(row: Row): PluginCanvasSummary {
  return {
    id: row.id as string,
    bookId: null,
    title: row.title as string,
    updatedAt: toMillis(row.updated_at),
  };
}

export async function listPluginBooks(): Promise<PluginBook[]> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM books ORDER BY updated_at DESC");
  return rows.map(toBook);
}

export async function getPluginBook(bookId: string): Promise<PluginBook | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM books WHERE id = ?", [bookId]);
  return rows.length > 0 ? toBook(rows[0]) : null;
}

export async function listPluginChapters(bookId: string): Promise<PluginChapterSummary[]> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>(
    'SELECT * FROM chapters WHERE book_id = ? ORDER BY "order" ASC',
    [bookId]
  );
  return rows.map(toChapterSummary);
}

export async function getPluginChapter(
  chapterId: string
): Promise<(PluginChapterSummary & { content: PluginContent }) | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM chapters WHERE id = ?", [chapterId]);
  if (rows.length === 0) return null;
  return { ...toChapterSummary(rows[0]), content: pluginContent(rows[0].content as string | null) };
}

export async function listPluginNotes(bookId?: string): Promise<PluginNoteSummary[]> {
  const db = await getDatabase();
  const rows =
    bookId === undefined
      ? await db.select<Row[]>(
          'SELECT * FROM notes ORDER BY pinned DESC, "order" ASC, updated_at DESC'
        )
      : await db.select<Row[]>(
          'SELECT * FROM notes WHERE book_id = ? ORDER BY pinned DESC, "order" ASC, updated_at DESC',
          [bookId]
        );
  return rows.map(toNoteSummary);
}

export async function getPluginNote(
  noteId: string
): Promise<(PluginNoteSummary & { content: PluginContent }) | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM notes WHERE id = ?", [noteId]);
  if (rows.length === 0) return null;
  return { ...toNoteSummary(rows[0]), content: pluginContent(rows[0].content as string | null) };
}

export async function listPluginCanvases(bookId?: string): Promise<PluginCanvasSummary[]> {
  if (bookId !== undefined) return [];
  const db = await getDatabase();
  const rows = await db.select<Row[]>(
    'SELECT * FROM canvases ORDER BY pinned DESC, "order" ASC, updated_at DESC'
  );
  return rows.map(toCanvasSummary);
}

function toPluginCanvas(row: Row, includeImageSrc: boolean): PluginCanvas {
  const doc = parseCanvasDoc(row.doc as string | null).doc;
  return {
    ...toCanvasSummary(row),
    ...toPluginCanvasContent(doc, { includeImageSrc }),
  };
}

export async function getPluginCanvas(
  canvasId: string,
  options: { includeImageSrc?: boolean } = {}
): Promise<PluginCanvas | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM canvases WHERE id = ?", [canvasId]);
  if (rows.length === 0) return null;
  return toPluginCanvas(rows[0], options.includeImageSrc === true);
}

type PluginSearchResult = Extract<
  PluginApiOutput<"library.search">,
  { results: Array<unknown> }
>["results"][number];

function toPluginSearchResult(result: SearchResult): PluginSearchResult {
  const snippet = {
    text: result.snippet.text,
    highlights: result.snippet.highlights.map(([start, end]) => ({ from: start, to: end })),
  };
  const base = {
    title: result.title,
    snippet,
    firstMatchOffset: result.firstMatchOffset,
    matchCount: result.matchCount,
  };
  switch (result.kind) {
    case "book":
      return { kind: "book", bookId: result.ids.itemId, ...base };
    case "chapter": {
      if (result.ids.bookId === null) {
        throw new PluginApiError({
          code: "internal-error",
          message: `Chapter ${result.ids.itemId} has no Book`,
        });
      }
      return { kind: "chapter", chapterId: result.ids.itemId, bookId: result.ids.bookId, ...base };
    }
    case "note":
      return { kind: "note", noteId: result.ids.itemId, bookId: result.ids.bookId, ...base };
    case "canvas":
      return {
        kind: "canvas",
        canvasId: result.ids.itemId,
        ...(result.ids.cardId === undefined ? {} : { cardId: result.ids.cardId }),
        ...base,
      };
  }
}

export async function searchPluginLibrary(
  input: PluginApiInput<"library.search">
): Promise<PluginApiOutput<"library.search">> {
  const db = await getDatabase();
  const limit = input.limit ?? DEFAULT_SEARCH_LIMIT;
  const result = await searchLibrary(db, {
    query: input.query,
    matchCase: input.matchCase ?? false,
    wholeWord: input.wholeWord ?? false,
    regex: input.regex ?? false,
    ...(input.kinds === undefined ? {} : { kinds: input.kinds }),
    ...(input.bookId === undefined ? {} : { bookId: input.bookId }),
    limit,
    cursor: input.cursor ?? undefined,
  });
  if ("error" in result) return result;
  return {
    results: result.results.map(toPluginSearchResult),
    ...(result.nextCursor === undefined ? {} : { nextCursor: result.nextCursor }),
  };
}

export type { PluginContentFragment };

export function fragmentToHtml(fragment: PluginContentFragment): string {
  if ("html" in fragment) return sanitizePluginHtml(fragment.html);
  return fragment.text === "" ? "" : plainTextToEditorHtml(fragment.text);
}

function notFound(
  entity: "Book" | "Chapter" | "Note" | "Canvas" | "Node" | "Edge",
  id: string
): PluginApiError {
  return new PluginApiError({ code: "invalid-params", message: `${entity} ${id} does not exist` });
}

function contentWordCount(html: string): number {
  return countWords(htmlToPlainText(html));
}

async function libraryWrite<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof PendingEditsFlushError) {
      throw new PluginApiError({
        code: "library-unavailable",
        message: "An open editor could not save; nothing was written. Try again.",
      });
    }
    if (error instanceof TutorialIdLeakError) {
      throw new PluginApiError({
        code: "library-unavailable",
        message: "The Tutorial Library is read-only; nothing was written.",
      });
    }
    throw error;
  }
}

export async function createPluginBook(input: {
  title: string;
  authorName?: string;
  genre?: string;
  language?: string;
}): Promise<{ bookId: string }> {
  return libraryWrite(async () => {
    const book = await createBookRow(
      {
        title: input.title,
        authorName: input.authorName ?? "",
        ...(input.genre === undefined ? {} : { genre: input.genre }),
        ...(input.language === undefined ? {} : { language: input.language }),
      },
      "local"
    );
    return { bookId: book.id };
  });
}

function toPluginCompatibilityReport(
  report: CompatibilityReport
): PluginApiOutput<"library.books.importEpub">["report"] {
  return {
    issues: report.issues.map((issue) => ({
      severity: issue.severity,
      code: issue.code,
      message: issue.message,
      ...(issue.href === undefined ? {} : { href: issue.href }),
    })),
    summary: {
      blocking: report.summary.blocking,
      lossy: report.summary.lossy,
      converted: report.summary.converted,
      info: report.summary.info,
    },
  };
}

export async function importPluginEpub(
  bytes: Uint8Array,
  acknowledgeWarnings: boolean
): Promise<PluginApiOutput<"library.books.importEpub">> {
  return libraryWrite(async (): Promise<PluginApiOutput<"library.books.importEpub">> => {
    const report = scanEpub(bytes);
    if (!canImport(report)) {
      return { status: "blocked", report: toPluginCompatibilityReport(report) };
    }
    if (requiresAcknowledgement(report) && !acknowledgeWarnings) {
      return { status: "needs-acknowledgement", report: toPluginCompatibilityReport(report) };
    }
    const { bookId } = await importEpubProject({ bytes, acknowledged: true });
    return { status: "imported", bookId, report: toPluginCompatibilityReport(report) };
  });
}

export async function updatePluginBook(input: {
  bookId: string;
  title?: string;
  authorName?: string;
  genre?: string | null;
  status?: BookStatus;
  targetWordCount?: number | null;
}): Promise<null> {
  const changes = {
    ...(input.title === undefined ? {} : { title: input.title }),
    ...(input.authorName === undefined ? {} : { authorName: input.authorName }),
    ...(input.genre === undefined ? {} : { genre: input.genre }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.targetWordCount === undefined ? {} : { targetWordCount: input.targetWordCount }),
  };
  return libraryWrite(async () => {
    if (Object.keys(changes).length === 0) {
      throw new PluginApiError({
        code: "invalid-params",
        message: "Give at least one Book field to update",
      });
    }
    const book = await updateBookRow(input.bookId, changes, "local");
    if (!book) throw notFound("Book", input.bookId);
    return null;
  });
}

export async function checkpointPluginBook(input: {
  bookId: string;
  label: string;
}): Promise<{ versionId: string | null }> {
  return libraryWrite(async () => {
    assertWritableId(input.bookId);
    const book = await getPluginBook(input.bookId);
    if (!book) throw notFound("Book", input.bookId);
    await flushPendingEdits();
    const version = await useVersionStore.getState().createVersion({
      bookId: input.bookId,
      triggerType: "plugin",
      name: input.label,
    });
    return { versionId: version?.id ?? null };
  });
}

async function readContentRow(
  table: "chapters" | "notes",
  id: string
): Promise<{ content: string | null; updatedAt: number } | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>(`SELECT content, updated_at FROM ${table} WHERE id = ?`, [
    id,
  ]);
  if (rows.length === 0) return null;
  return {
    content: (rows[0].content as string | null) ?? null,
    updatedAt: toMillis(rows[0].updated_at),
  };
}

export async function updatePluginChapterContent(
  chapterId: string,
  fragment: PluginContentFragment,
  expectedUpdatedAt?: number
): Promise<null> {
  return libraryWrite(async () => {
    if (expectedUpdatedAt !== undefined) {
      assertWritableId(chapterId);
      const before = await readContentRow("chapters", chapterId);
      if (!before) throw notFound("Chapter", chapterId);
      await flushPendingEdits();
      const after = await readContentRow("chapters", chapterId);
      if (!after) throw notFound("Chapter", chapterId);
      const typedDuringFlush = before.content !== after.content;
      if (typedDuringFlush || after.updatedAt !== expectedUpdatedAt) {
        throw new PluginApiError({
          code: "conflict",
          message: `Chapter ${chapterId} changed since it was read`,
        });
      }
    }
    const chapter = await updateChapterRow(
      chapterId,
      { content: fragmentToHtml(fragment) },
      "local"
    );
    if (!chapter) throw notFound("Chapter", chapterId);
    return null;
  });
}

async function chapterOrder(bookId: string): Promise<string[]> {
  return (await listPluginChapters(bookId)).map((chapter) => chapter.id);
}

export async function createPluginChapter(input: {
  bookId: string;
  title: string;
  position?: number;
  content?: PluginContentFragment;
}): Promise<{ chapterId: string }> {
  return libraryWrite(async () => {
    const book = await getPluginBook(input.bookId);
    if (!book) throw notFound("Book", input.bookId);
    const before = await chapterOrder(input.bookId);
    if (input.position !== undefined && (input.position < 0 || input.position > before.length)) {
      throw new PluginApiError({
        code: "invalid-params",
        message: `position ${input.position} is outside 0 to ${before.length} for Book ${input.bookId}`,
      });
    }

    const content = input.content === undefined ? undefined : fragmentToHtml(input.content);
    const chapter = await createChapterRow({ bookId: input.bookId, title: input.title }, "local");
    try {
      if (content !== undefined) {
        await updateChapterRow(chapter.id, { content }, "local");
      }
      if (input.position !== undefined) {
        const ids = await chapterOrder(input.bookId);
        const from = ids.indexOf(chapter.id);
        if (from !== -1 && from !== input.position) {
          ids.splice(from, 1);
          ids.splice(input.position, 0, chapter.id);
          await reorderChapterRows(input.bookId, ids, "local");
        }
      }
    } catch (error) {
      try {
        await deleteChapterRow(chapter.id, "local");
      } catch {}
      throw error;
    }
    return { chapterId: chapter.id };
  });
}

export async function deletePluginChapter(chapterId: string): Promise<null> {
  return libraryWrite(async () => {
    if (!(await getPluginChapter(chapterId))) throw notFound("Chapter", chapterId);
    await deleteChapterRow(chapterId, "local");
    return null;
  });
}

export async function reorderPluginChapters(input: {
  bookId: string;
  chapterIds: string[];
}): Promise<null> {
  return libraryWrite(async () => {
    if (!(await getPluginBook(input.bookId))) throw notFound("Book", input.bookId);
    const stored = await chapterOrder(input.bookId);
    const given = input.chapterIds;
    const exact =
      given.length === stored.length &&
      new Set(given).size === given.length &&
      stored.every((chapterId) => given.includes(chapterId));
    if (!exact) {
      throw new PluginApiError({
        code: "invalid-params",
        message: `chapterIds must be exactly the ${stored.length} Chapters of Book ${input.bookId}, in the new order`,
      });
    }
    await reorderChapterRows(input.bookId, given, "local");
    return null;
  });
}

export async function updatePluginChapter(input: {
  chapterId: string;
  title?: string;
  chapterType?: ChapterType;
  status?: ChapterStatus;
}): Promise<null> {
  const changes = {
    ...(input.title === undefined ? {} : { title: input.title }),
    ...(input.chapterType === undefined ? {} : { chapterType: input.chapterType }),
    ...(input.status === undefined ? {} : { status: input.status }),
  };
  return libraryWrite(async () => {
    if (Object.keys(changes).length === 0) {
      throw new PluginApiError({
        code: "invalid-params",
        message: "Give at least one Chapter field to update",
      });
    }
    const chapter = await updateChapterRow(input.chapterId, changes, "local");
    if (!chapter) throw notFound("Chapter", input.chapterId);
    return null;
  });
}

export async function createPluginNote(input: {
  title: string;
  bookId?: string | null;
  content?: PluginContentFragment;
  tags?: string[];
}): Promise<{ noteId: string }> {
  return libraryWrite(async () => {
    const content = input.content === undefined ? undefined : fragmentToHtml(input.content);
    const note = await createNoteRow(
      {
        title: input.title,
        bookId: input.bookId ?? null,
        ...(content === undefined ? {} : { content, wordCount: contentWordCount(content) }),
        ...(input.tags === undefined ? {} : { tags: normalizeNoteTags(input.tags) }),
      },
      "local"
    );
    return { noteId: note.id };
  });
}

export async function updatePluginNote(input: {
  noteId: string;
  title?: string;
  content?: PluginContentFragment;
  tags?: string[];
  bookId?: string | null;
  expectedUpdatedAt?: number;
}): Promise<null> {
  return libraryWrite(async () => {
    if (input.bookId != null && !(await getPluginBook(input.bookId))) {
      throw notFound("Book", input.bookId);
    }
    if (input.expectedUpdatedAt !== undefined) {
      assertWritableId(input.noteId);
      const before = await readContentRow("notes", input.noteId);
      if (!before) throw notFound("Note", input.noteId);
      await flushPendingEdits();
      const after = await readContentRow("notes", input.noteId);
      if (!after) throw notFound("Note", input.noteId);
      const typedDuringFlush = before.content !== after.content;
      if (typedDuringFlush || after.updatedAt !== input.expectedUpdatedAt) {
        throw new PluginApiError({
          code: "conflict",
          message: `Note ${input.noteId} changed since it was read`,
        });
      }
    }
    const content = input.content === undefined ? undefined : fragmentToHtml(input.content);
    const note = await updateNoteRow(
      {
        id: input.noteId,
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(content === undefined ? {} : { content, wordCount: contentWordCount(content) }),
        ...(input.tags === undefined ? {} : { tags: normalizeNoteTags(input.tags) }),
        ...(input.bookId === undefined ? {} : { bookId: input.bookId }),
      },
      "local"
    );
    if (!note) throw notFound("Note", input.noteId);
    return null;
  });
}

export async function deletePluginNote(noteId: string): Promise<null> {
  return libraryWrite(async () => {
    if (!(await getPluginNote(noteId))) throw notFound("Note", noteId);
    await deleteNoteRow(noteId, "local");
    return null;
  });
}

type CanvasWriteRow = { doc: string | null; updatedAt: number };

async function readCanvasWriteRow(canvasId: string): Promise<CanvasWriteRow | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT doc, updated_at FROM canvases WHERE id = ?", [
    canvasId,
  ]);
  if (rows.length === 0) return null;
  return {
    doc: (rows[0].doc as string | null) ?? null,
    updatedAt: toMillis(rows[0].updated_at),
  };
}

async function assertWritableCanvasRow(
  canvasId: string,
  expectedUpdatedAt: number
): Promise<CanvasWriteRow> {
  assertWritableId(canvasId);
  const before = await readCanvasWriteRow(canvasId);
  if (!before) throw notFound("Canvas", canvasId);
  await flushForOutsideWrite("local");
  const after = await readCanvasWriteRow(canvasId);
  if (!after) throw notFound("Canvas", canvasId);
  if (before.doc !== after.doc || after.updatedAt !== expectedUpdatedAt) {
    throw new PluginApiError({
      code: "conflict",
      message: `Canvas ${canvasId} changed since it was read`,
    });
  }
  return after;
}

async function loadWritableCanvasDoc(
  canvasId: string,
  expectedUpdatedAt: number
): Promise<CanvasDoc> {
  const after = await assertWritableCanvasRow(canvasId, expectedUpdatedAt);
  const parsed = parseCanvasDoc(after.doc);
  if (!parsed.ok) {
    throw new PluginApiError({
      code: "conflict",
      message: `Canvas ${canvasId} cannot be edited on this device: ${parsed.error.message}`,
    });
  }
  return parsed.doc;
}

async function persistCanvasWrite(
  canvasId: string,
  doc: CanvasDoc,
  id: string
): Promise<{ id: string; updatedAt: number }> {
  const canvas = await updateCanvasDocRow(canvasId, doc, "local");
  if (!canvas) throw notFound("Canvas", canvasId);
  return { id, updatedAt: toMillis(canvas.updatedAt) };
}

function widgetNetworkDenied(): PluginApiError {
  return new PluginApiError({
    code: "permission-denied",
    message: "Setting a Widget's Network permission requires a network: Permission",
  });
}

export async function addPluginCanvasNode(
  input: PluginCanvasAddNodeInput,
  canSetWidgetNetwork: boolean
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    if (input.kind === "widget" && input.permissions?.network === true && !canSetWidgetNetwork) {
      throw widgetNetworkDenied();
    }
    const id = crypto.randomUUID();
    const node = await buildPluginCanvasNode(input, id, fragmentToHtml);
    const next = normalizePluginCanvasDoc({ ...doc, nodes: [...doc.nodes, node] });
    return persistCanvasWrite(input.canvasId, next, id);
  });
}

export async function updatePluginCanvasNode(
  input: PluginCanvasUpdateNodeInput,
  canSetWidgetNetwork: boolean
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    const index = doc.nodes.findIndex((node) => node.id === input.nodeId);
    if (index === -1) throw notFound("Node", input.nodeId);
    const current = doc.nodes[index];
    if (!current) throw notFound("Node", input.nodeId);
    if (current.locked === true) {
      throw new PluginApiError({
        code: "conflict",
        message: `Node ${input.nodeId} is locked`,
      });
    }
    if (
      current.kind === "widget" &&
      input.patch.kind === "widget" &&
      input.patch.permissions?.network === true &&
      current.permissions.network === false &&
      !canSetWidgetNetwork
    ) {
      throw widgetNetworkDenied();
    }
    const node = await buildPluginCanvasNodePatch(current, input.patch, fragmentToHtml);
    const nodes = doc.nodes.slice();
    nodes[index] = node;
    const next = normalizePluginCanvasDoc({ ...doc, nodes });
    return persistCanvasWrite(input.canvasId, next, input.nodeId);
  });
}

export async function removePluginCanvasNode(
  input: PluginCanvasRemoveNodeInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    const node = doc.nodes.find((entry) => entry.id === input.nodeId);
    if (!node) throw notFound("Node", input.nodeId);
    if (node.locked === true) {
      throw new PluginApiError({
        code: "conflict",
        message: `Node ${input.nodeId} is locked`,
      });
    }
    const next = normalizePluginCanvasDoc({
      ...doc,
      nodes: doc.nodes.filter((entry) => entry.id !== input.nodeId),
      edges: doc.edges.filter(
        (edge) => edge.source !== input.nodeId && edge.target !== input.nodeId
      ),
    });
    return persistCanvasWrite(input.canvasId, next, input.nodeId);
  });
}

export async function addPluginCanvasEdge(
  input: PluginCanvasAddEdgeInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    const nodeIds = new Set(doc.nodes.map((node) => node.id));
    if (!nodeIds.has(input.source)) throw notFound("Node", input.source);
    if (!nodeIds.has(input.target)) throw notFound("Node", input.target);
    const id = crypto.randomUUID();
    const edge = buildPluginCanvasEdge(id, input);
    const next = normalizePluginCanvasDoc({ ...doc, edges: [...doc.edges, edge] });
    return persistCanvasWrite(input.canvasId, next, id);
  });
}

export async function updatePluginCanvasEdge(
  input: PluginCanvasUpdateEdgeInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    const index = doc.edges.findIndex((edge) => edge.id === input.edgeId);
    if (index === -1) throw notFound("Edge", input.edgeId);
    const current = doc.edges[index];
    if (!current) throw notFound("Edge", input.edgeId);
    const nodeIds = new Set(doc.nodes.map((node) => node.id));
    const source = input.patch.source === undefined ? current.source : input.patch.source;
    const target = input.patch.target === undefined ? current.target : input.patch.target;
    if (!nodeIds.has(source)) throw notFound("Node", source);
    if (!nodeIds.has(target)) throw notFound("Node", target);
    const edge = applyPluginCanvasEdgePatch(current, input.patch);
    const edges = doc.edges.slice();
    edges[index] = edge;
    const next = normalizePluginCanvasDoc({ ...doc, edges });
    return persistCanvasWrite(input.canvasId, next, input.edgeId);
  });
}

export async function removePluginCanvasEdge(
  input: PluginCanvasRemoveEdgeInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const doc = await loadWritableCanvasDoc(input.canvasId, input.expectedUpdatedAt);
    if (!doc.edges.some((edge) => edge.id === input.edgeId)) {
      throw notFound("Edge", input.edgeId);
    }
    const next = normalizePluginCanvasDoc({
      ...doc,
      edges: doc.edges.filter((edge) => edge.id !== input.edgeId),
    });
    return persistCanvasWrite(input.canvasId, next, input.edgeId);
  });
}

export async function createPluginCanvas(
  input: PluginCanvasCreateInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    const canvas = await createCanvasRow(
      input.title === undefined ? {} : { title: input.title },
      "local"
    );
    return { id: canvas.id, updatedAt: toMillis(canvas.updatedAt) };
  });
}

export async function updatePluginCanvas(
  input: PluginCanvasUpdateInput
): Promise<{ id: string; updatedAt: number }> {
  return libraryWrite(async () => {
    await assertWritableCanvasRow(input.canvasId, input.expectedUpdatedAt);
    const canvas = await updateCanvasRow(input.canvasId, { title: input.title }, "local");
    if (!canvas) throw notFound("Canvas", input.canvasId);
    return { id: canvas.id, updatedAt: toMillis(canvas.updatedAt) };
  });
}

export async function deletePluginCanvas(input: PluginCanvasDeleteInput): Promise<null> {
  return libraryWrite(async () => {
    await assertWritableCanvasRow(input.canvasId, input.expectedUpdatedAt);
    await deleteCanvasRow(input.canvasId, "local");
    return null;
  });
}
