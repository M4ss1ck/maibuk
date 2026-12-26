import { imageRefs } from "@/features/design/image-ingest";
import { requireConflictOnNextSync } from "@/features/sync/sync-state";
import { blobToDataUrl } from "@/components/editor/blob-image";
import { dataUrlToBlob } from "@/features/design/units";
import { mediaFileSize, readMediaFile, saveMediaFile } from "@/features/media-files/media-files";
import { createAsyncQueue } from "@/lib/async-queue";
import { getDatabase } from "@/lib/db";
import { assertWritableId } from "@/features/tutorial/library-switch";
import { type ChangeKind, emitChange, STORE_VIEW } from "@/features/sync/change-feed";
import { recordTombstone } from "@/features/sync/tombstones";
import type { PresentationSnapshot } from "@/features/sync/types";
import type { DesignScene } from "@/features/design/scene/model";
import { isNewerPresentationDoc, readStoredDoc } from "@/features/presentations/stored-doc";
import { type Presentation, type PresentationDoc } from "@/features/presentations/types";

export const presentationWriteQueue = createAsyncQueue();

export class PresentationDocError extends Error {
  readonly code: "newer" | "unreadable";

  constructor(code: "newer" | "unreadable") {
    super(`Presentation is ${code}`);
    this.name = "PresentationDocError";
    this.code = code;
  }
}

export interface PresentationRecord extends Presentation {
  stored: string;
  readOnly: boolean;
  images: Record<string, string>;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export interface ParsedDoc {
  doc: PresentationDoc;
  readOnly: boolean;
}

export function parsePresentationDoc(raw: unknown): ParsedDoc {
  let stored: unknown;
  try {
    stored = JSON.parse(String(raw));
  } catch {
    throw new PresentationDocError("unreadable");
  }
  const readOnly = isNewerPresentationDoc(stored);
  const doc = readStoredDoc(stored);
  if (!doc) throw new PresentationDocError(readOnly ? "newer" : "unreadable");
  return { doc, readOnly };
}

export function isNewerStoredDoc(raw: string): boolean {
  try {
    return isNewerPresentationDoc(JSON.parse(raw));
  } catch {
    return false;
  }
}

export function withImages(
  doc: PresentationDoc,
  images: Readonly<Record<string, string>>
): PresentationDoc {
  return {
    ...doc,
    slides: doc.slides.map((slide) => {
      const own: Record<string, string> = {};
      for (const id of imageRefs(slide.scene)) if (images[id]) own[id] = images[id];
      return { ...slide, scene: { ...slide.scene, images: own } };
    }),
  };
}

export function splitImages(doc: PresentationDoc): {
  doc: PresentationDoc;
  images: Record<string, string>;
} {
  const images: Record<string, string> = {};
  const slides = doc.slides.map((slide) => {
    for (const id of imageRefs(slide.scene)) {
      const data = slide.scene.images[id];
      if (data) images[id] = data;
    }
    return { ...slide, scene: { ...slide.scene, images: {} } };
  });
  return { doc: { ...doc, slides }, images };
}

type Row = Record<string, unknown>;

function toMeta(row: Row): Omit<Presentation, "doc"> {
  return {
    id: row.id as string,
    title: row.title as string,
    bookId: (row.book_id as string | null) ?? null,
    pinned: Boolean(row.pinned),
    order: 0,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export interface PresentationSummary extends Omit<Presentation, "doc"> {
  cover: DesignScene | null;
  slideCount: number;
}

async function readImages(
  presentationId: string,
  ids: readonly string[]
): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  const missing: string[] = [];
  for (const id of new Set(ids)) {
    const file = await readMediaFile(id);
    if (file) images[id] = await blobToDataUrl(file);
    else missing.push(id);
  }
  if (missing.length === 0) return images;
  const db = await getDatabase();
  const rows = await db.select<{ id: string; data: string }[]>(
    "SELECT id, data FROM presentation_images WHERE presentation_id = ? AND id IN (SELECT value FROM json_each(?))",
    [presentationId, JSON.stringify(missing)]
  );
  for (const row of rows) images[row.id] = row.data;
  return images;
}

const docImageRefs = (doc: PresentationDoc) =>
  doc.slides.flatMap((slide) => imageRefs(slide.scene));

export async function listPresentationRows(): Promise<PresentationSummary[]> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>(
    "SELECT * FROM presentations ORDER BY pinned DESC, updated_at DESC, rowid DESC"
  );
  return Promise.all(
    rows.map(async (row) => {
      const meta = toMeta(row);
      let cover: DesignScene | null = null;
      let slideCount = 0;
      try {
        const { doc } = parsePresentationDoc(row.doc);
        slideCount = doc.slides.length;
        const first = doc.slides[0];
        const images = await readImages(meta.id, imageRefs(first.scene));
        cover = withImages({ ...doc, slides: [first] }, images).slides[0].scene;
      } catch (error) {
        if (!(error instanceof PresentationDocError)) throw error;
      }
      return { ...meta, cover, slideCount };
    })
  );
}

export async function readPresentation(id: string): Promise<PresentationRecord | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM presentations WHERE id = ?", [id]);
  if (rows.length === 0) return null;
  const { doc: stored, readOnly } = parsePresentationDoc(rows[0].doc);
  const images = await readImages(id, docImageRefs(stored));
  const doc = withImages(stored, images);
  return { ...toMeta(rows[0]), doc, images, readOnly, stored: rows[0].doc as string };
}

async function storeImages(
  images: Record<string, string>,
  inLibrary: ReadonlySet<string> = new Set()
): Promise<void> {
  for (const [id, data] of Object.entries(images)) {
    if (inLibrary.has(id)) continue;
    if ((await mediaFileSize(id)) === null) await saveMediaFile(id, dataUrlToBlob(data));
  }
}

function announceLocal(id: string, kind: ChangeKind = "content"): Promise<void> {
  return emitChange({ entity: "presentation", id, origin: "local", kind }, STORE_VIEW);
}

export async function insertPresentation(input: {
  title: string;
  bookId: string | null;
  doc: PresentationDoc;
}): Promise<string> {
  const db = await getDatabase();
  const id = crypto.randomUUID();
  const now = nowSeconds();
  const { doc, images } = splitImages(input.doc);
  await storeImages(images);
  await db.execute(
    "INSERT INTO presentations (id, title, book_id, doc, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)",
    [id, input.title, input.bookId, JSON.stringify(doc), now, now]
  );
  await announceLocal(id);
  return id;
}

export async function duplicatePresentationRow(sourceId: string, title: string): Promise<void> {
  const db = await getDatabase();
  const id = crypto.randomUUID();
  const now = nowSeconds();
  await db.executeAtomic([
    {
      sql: "INSERT INTO presentations (id, title, book_id, doc, pinned, created_at, updated_at) SELECT ?, ?, book_id, doc, 0, ?, ? FROM presentations WHERE id = ?",
      params: [id, title, now, now, sourceId],
    },
    {
      sql: "INSERT INTO presentation_images (presentation_id, id, data) SELECT ?, id, data FROM presentation_images WHERE presentation_id = ?",
      params: [id, sourceId],
    },
  ]);
  await announceLocal(id);
}

async function picturesInLibrary(id: string): Promise<ReadonlySet<string>> {
  const db = await getDatabase();
  const rows = await db.select<{ id: string }[]>(
    "SELECT id FROM presentation_images WHERE presentation_id = ?",
    [id]
  );
  return new Set(rows.map((row) => row.id));
}

export async function savePresentationDoc(
  id: string,
  next: PresentationDoc,
  basedOn?: string
): Promise<string> {
  assertWritableId(id);
  const db = await getDatabase();
  const { doc, images } = splitImages(next);
  await storeImages(images, await picturesInLibrary(id));
  const stored = await db.select<{ doc: string }[]>("SELECT doc FROM presentations WHERE id = ?", [
    id,
  ]);
  if (stored.length > 0 && isNewerStoredDoc(stored[0].doc)) throw new PresentationDocError("newer");
  const written = JSON.stringify(doc);
  if (basedOn !== undefined && stored[0] && ![basedOn, written].includes(stored[0].doc)) {
    await requireConflictOnNextSync("presentation", id);
  }
  await db.execute("UPDATE presentations SET doc = ?, updated_at = ? WHERE id = ?", [
    written,
    nowSeconds(),
    id,
  ]);
  await announceLocal(id);
  return written;
}

export async function savePresentationEdit(
  id: string,
  next: PresentationDoc,
  basedOn: string,
  copyTitle: (title: string) => string
): Promise<{ stored: string; copied: boolean }> {
  try {
    return { stored: await savePresentationDoc(id, next, basedOn), copied: false };
  } catch (error) {
    if (!(error instanceof PresentationDocError) || error.code !== "newer") throw error;
    const db = await getDatabase();
    const [row] = await db.select<{ title: string; book_id: string | null }[]>(
      "SELECT title, book_id FROM presentations WHERE id = ?",
      [id]
    );
    await insertPresentation({ title: copyTitle(row.title), bookId: row.book_id, doc: next });
    return { stored: basedOn, copied: true };
  }
}

export async function updatePresentationRow(
  id: string,
  patch: { title?: string; bookId?: string | null; pinned?: boolean }
): Promise<void> {
  assertWritableId(id);
  const columns: [string, string | number | null][] = [];
  if (patch.title !== undefined) columns.push(["title", patch.title]);
  if (patch.bookId !== undefined) columns.push(["book_id", patch.bookId]);
  if (patch.pinned !== undefined) columns.push(["pinned", patch.pinned ? 1 : 0]);
  else columns.push(["updated_at", nowSeconds()]);
  const db = await getDatabase();
  await db.execute(
    `UPDATE presentations SET ${columns.map(([name]) => `${name} = ?`).join(", ")} WHERE id = ?`,
    [...columns.map(([, value]) => value), id]
  );
  const contentChanged = patch.title !== undefined || patch.bookId !== undefined;
  await announceLocal(id, contentChanged ? "content" : "metadata");
}

export async function deletePresentationRow(id: string): Promise<void> {
  assertWritableId(id);
  const db = await getDatabase();
  const rows = await db.select<{ title: string }[]>(
    "SELECT title FROM presentations WHERE id = ?",
    [id]
  );
  if (rows.length > 0) {
    await recordTombstone({ entityType: "presentation", entityId: id, title: rows[0].title });
  }
  await db.executeAtomic(deleteStatements(id));
  await announceLocal(id);
}

function deleteStatements(id: string) {
  return [
    { sql: "DELETE FROM presentation_images WHERE presentation_id = ?", params: [id] },
    { sql: "DELETE FROM presentations WHERE id = ?", params: [id] },
  ];
}

export async function readPresentationRow(
  id: string
): Promise<(Omit<PresentationSnapshot["presentation"], "doc"> & { doc: string }) | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM presentations WHERE id = ?", [id]);
  if (rows.length === 0) return null;
  const { order: _order, ...meta } = toMeta(rows[0]);
  return { ...meta, doc: rows[0].doc as string };
}

export async function removePresentationRow(id: string): Promise<void> {
  assertWritableId(id);
  await (await getDatabase()).executeAtomic(deleteStatements(id));
  await emitChange({ entity: "presentation", id, origin: "remote", kind: "content" });
}

export async function applyPresentationSnapshotData({
  presentation,
}: PresentationSnapshot): Promise<void> {
  const { id, title, bookId, doc, pinned, createdAt, updatedAt } = presentation;
  assertWritableId(id);
  const db = await getDatabase();
  await db.execute(
    `INSERT INTO presentations (id, title, book_id, doc, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, book_id = excluded.book_id,
       doc = excluded.doc, pinned = excluded.pinned, created_at = excluded.created_at,
       updated_at = excluded.updated_at`,
    [id, title, bookId, JSON.stringify(doc), pinned ? 1 : 0, createdAt, updatedAt]
  );
  await emitChange({ entity: "presentation", id, origin: "remote", kind: "content" });
}

export interface SourceChapterRow {
  id: string;
  title: string;
  content: string | null;
}

export async function listSourceChapters(bookId: string): Promise<SourceChapterRow[]> {
  const db = await getDatabase();
  return db.select<SourceChapterRow[]>(
    'SELECT id, title, content FROM chapters WHERE book_id = ? ORDER BY "order" ASC',
    [bookId]
  );
}
