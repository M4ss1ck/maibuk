import { getDatabase } from "@/lib/db";
import { assertWritableId } from "@/features/tutorial/library-switch";
import { recordTombstone } from "@/features/sync/tombstones";
import { flushForOutsideWrite } from "@/features/sync/pending-edits";
import {
  emitChange,
  type ChangeFeedMeta,
  type ChangeKind,
  type ChangeOrigin,
} from "@/features/sync/change-feed";
import { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";
import { canvasSearchStatements, deleteSearchItemStatement } from "@/features/search/statements";
import {
  createDefaultCanvasDoc,
  type Canvas,
  type CanvasDoc,
  type CreateCanvasInput,
  type ReorderCanvasItem,
  type UpdateCanvasInput,
} from "@/features/canvas/types";
import type { CanvasSnapshot } from "@/features/sync/types";

function generateId(): string {
  return crypto.randomUUID();
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function stripViewportForStorage(doc: CanvasDoc): string {
  const { viewport: _viewport, ...content } = doc;
  return JSON.stringify(content);
}

function docContentKey(doc: unknown): string {
  if (doc !== null && typeof doc === "object" && !Array.isArray(doc)) {
    const { viewport: _viewport, ...content } = doc as Record<string, unknown>;
    return JSON.stringify(content);
  }
  return JSON.stringify(doc);
}

function schemaVersionOf(doc: unknown): number | null {
  if (doc !== null && typeof doc === "object" && !Array.isArray(doc)) {
    const version = (doc as Record<string, unknown>).schemaVersion;
    if (typeof version === "number" && Number.isInteger(version)) return version;
  }
  return null;
}

export function isReadOnlySchemaVersion(doc: unknown): boolean {
  const version = schemaVersionOf(doc);
  return version !== null && version > CURRENT_CANVAS_SCHEMA_VERSION;
}

export const CANVAS_COLUMNS = "*, LENGTH(CAST(doc AS BLOB)) AS size_bytes";

function toCanvas(row: Record<string, unknown>, doc: CanvasDoc): Canvas {
  return {
    id: row.id as string,
    title: row.title as string,
    doc,
    pinned: Boolean(row.pinned),
    order: row.order as number,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
    contentUpdatedAt: (row.content_updated_at as number | null) ?? (row.updated_at as number),
    sizeBytes: row.size_bytes as number,
  };
}

async function readCanvasRow(id: string): Promise<Record<string, unknown> | null> {
  const db = await getDatabase();
  const rows = await db.select<Record<string, unknown>[]>(
    `SELECT ${CANVAS_COLUMNS} FROM canvases WHERE id = ?`,
    [id]
  );
  return rows.length > 0 ? rows[0] : null;
}

export async function fetchStoredCanvas(id: string): Promise<Canvas | null> {
  const row = await readCanvasRow(id);
  if (!row) return null;
  return toCanvas(row, parseStoredDoc(row.doc));
}

export async function readStoredCanvasForExport(
  id: string
): Promise<{ title: string; doc: unknown } | null> {
  const row = await readCanvasRow(id);
  if (!row) return null;
  const raw = row.doc as string;
  return {
    title: row.title as string,
    doc: raw.trim().length === 0 ? createDefaultCanvasDoc() : (JSON.parse(raw) as unknown),
  };
}

function parseStoredDoc(raw: unknown): CanvasDoc {
  if (typeof raw !== "string" || raw.trim().length === 0) return createDefaultCanvasDoc();
  try {
    const parsed = JSON.parse(raw) as Partial<CanvasDoc>;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createDefaultCanvasDoc();
    }
    return { ...createDefaultCanvasDoc(), ...parsed };
  } catch {
    return createDefaultCanvasDoc();
  }
}

export async function createCanvasRow(
  input: CreateCanvasInput,
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<Canvas> {
  await flushForOutsideWrite(origin, viewMeta);
  const db = await getDatabase();
  const id = generateId();
  const now = nowSeconds();
  const doc = input.doc ?? createDefaultCanvasDoc();

  const orderResult = await db.select<{ max_order: number | null }[]>(
    'SELECT MAX("order") as max_order FROM canvases'
  );
  const order = (orderResult[0]?.max_order ?? -1) + 1;

  await db.executeAtomic([
    {
      sql: 'INSERT INTO canvases (id, title, doc, pinned, "order", created_at, updated_at, content_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [id, input.title ?? "", stripViewportForStorage(doc), 0, order, now, now, now],
    },
    ...(input.doc ? canvasSearchStatements({ id, doc }, now) : []),
  ]);

  const stored = await fetchStoredCanvas(id);
  await emitChange({ entity: "canvas", id, origin, kind: "content" }, viewMeta);
  return (
    stored ?? {
      id,
      title: input.title ?? "",
      doc,
      pinned: false,
      order,
      createdAt: now,
      updatedAt: now,
      contentUpdatedAt: now,
      sizeBytes: new TextEncoder().encode(stripViewportForStorage(doc)).length,
    }
  );
}

export async function updateCanvasDocRow(
  id: string,
  doc: CanvasDoc,
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<Canvas | null> {
  assertWritableId(id);
  await flushForOutsideWrite(origin, viewMeta);
  const db = await getDatabase();
  const existing = await readCanvasRow(id);
  if (!existing) return null;
  const now = nowSeconds();

  await db.executeAtomic([
    {
      sql: "UPDATE canvases SET doc = ?, updated_at = ?, content_updated_at = ? WHERE id = ?",
      params: [stripViewportForStorage(doc), now, now, id],
    },
    ...canvasSearchStatements({ id, doc }, now),
  ]);

  const stored = await fetchStoredCanvas(id);
  await emitChange({ entity: "canvas", id, origin, kind: "content" }, viewMeta);
  return stored;
}

export async function updateCanvasRow(
  id: string,
  input: UpdateCanvasInput,
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<Canvas | null> {
  assertWritableId(id);
  await flushForOutsideWrite(origin, viewMeta);
  const db = await getDatabase();
  const existing = await readCanvasRow(id);
  if (!existing) return null;
  const now = nowSeconds();
  const title = input.title ?? (existing.title as string);
  const pinned = input.pinned ?? Boolean(existing.pinned);
  const order = input.order ?? (existing.order as number);
  const contentChanged = input.title !== undefined && input.title !== (existing.title as string);
  const kind: ChangeKind = contentChanged ? "content" : "metadata";

  await db.execute(
    'UPDATE canvases SET title = ?, pinned = ?, "order" = ?, updated_at = ?, content_updated_at = ? WHERE id = ?',
    [
      title,
      pinned ? 1 : 0,
      order,
      now,
      contentChanged ? now : (existing.content_updated_at as number),
      id,
    ]
  );

  const stored = await fetchStoredCanvas(id);
  await emitChange({ entity: "canvas", id, origin, kind }, viewMeta);
  return stored;
}

export async function reorderCanvasRows(
  items: ReorderCanvasItem[],
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<void> {
  for (const item of items) assertWritableId(item.id);
  await flushForOutsideWrite(origin, viewMeta);
  const db = await getDatabase();
  const now = nowSeconds();

  const persistedIds: string[] = [];
  for (const item of items) {
    let affected = 0;
    try {
      const result = await db.execute(
        'UPDATE canvases SET "order" = ?, updated_at = ? WHERE id = ?',
        [item.order, now, item.id]
      );
      affected = result.rowsAffected ?? 0;
    } catch (error) {
      for (const id of persistedIds) {
        await emitChange({ entity: "canvas", id, origin, kind: "metadata" }, viewMeta);
      }
      throw error;
    }
    if (affected > 0) persistedIds.push(item.id);
  }

  for (const id of persistedIds) {
    await emitChange({ entity: "canvas", id, origin, kind: "metadata" }, viewMeta);
  }
}

export async function deleteCanvasRow(
  id: string,
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<void> {
  assertWritableId(id);
  await flushForOutsideWrite(origin, viewMeta);
  const db = await getDatabase();
  const rows = await db.select<{ title: string }[]>("SELECT title FROM canvases WHERE id = ?", [
    id,
  ]);
  if (rows.length > 0) {
    await recordTombstone({
      entityType: "canvas",
      entityId: id,
      title: rows[0].title,
    });
  }
  await db.executeAtomic([
    { sql: "DELETE FROM canvases WHERE id = ?", params: [id] },
    deleteSearchItemStatement("canvas", id),
  ]);
  await emitChange({ entity: "canvas", id, origin, kind: "content" }, viewMeta);
}

export async function removeCanvasRow(id: string, origin: ChangeOrigin): Promise<void> {
  assertWritableId(id);
  await flushForOutsideWrite(origin);
  const db = await getDatabase();
  await db.executeAtomic([
    { sql: "DELETE FROM canvases WHERE id = ?", params: [id] },
    deleteSearchItemStatement("canvas", id),
  ]);
  await emitChange({ entity: "canvas", id, origin, kind: "content" });
}

export async function applyCanvasSnapshotData(
  snapshot: CanvasSnapshot,
  origin: ChangeOrigin
): Promise<Canvas> {
  assertWritableId(snapshot.canvas.id);
  await flushForOutsideWrite(origin);
  const db = await getDatabase();
  const { canvas } = snapshot;
  const existing = await readCanvasRow(canvas.id);

  const now = nowSeconds();
  let kind: ChangeKind = "content";
  const updatedAt = origin === "local" ? now : canvas.updatedAt;
  let contentUpdatedAt = origin === "local" ? now : (canvas.contentUpdatedAt ?? canvas.updatedAt);
  if (existing !== null && origin !== "local") {
    const existingTitle = existing.title as string;
    const changed =
      canvas.title !== existingTitle ||
      docContentKey(canvas.doc) !== docContentKey(parseStoredRaw(existing.doc));
    kind = changed ? "content" : "metadata";
    if (!changed)
      contentUpdatedAt =
        (existing.content_updated_at as number | null) ?? (existing.updated_at as number);
  }

  await db.executeAtomic([
    {
      sql: `INSERT OR REPLACE INTO canvases (
      id, title, doc, pinned, "order", created_at, updated_at, content_updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        canvas.id,
        canvas.title,
        JSON.stringify(canvas.doc),
        canvas.pinned ? 1 : 0,
        canvas.order,
        canvas.createdAt,
        updatedAt,
        contentUpdatedAt,
      ],
    },
    ...canvasSearchStatements({ id: canvas.id, doc: canvas.doc }, now),
  ]);

  const stored = await fetchStoredCanvas(canvas.id);
  await emitChange({ entity: "canvas", id: canvas.id, origin, kind });
  return (
    stored ?? {
      id: canvas.id,
      title: canvas.title,
      doc: parseStoredDoc(JSON.stringify(canvas.doc)),
      pinned: canvas.pinned,
      order: canvas.order,
      createdAt: canvas.createdAt,
      updatedAt,
      contentUpdatedAt,
      sizeBytes: new TextEncoder().encode(JSON.stringify(canvas.doc)).length,
    }
  );
}

function parseStoredRaw(raw: unknown): unknown {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}
