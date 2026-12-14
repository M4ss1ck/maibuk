import { parseSqlStatements } from "@/lib/db/sql-parser";
import type { BookSnapshot, CanvasSnapshot, NoteSnapshot } from "@/features/sync/types";

export { uint8ArrayToBase64, base64ToUint8Array } from "@/features/sync/crypto";

export function stringifySnapshot(value: unknown): string {
  return JSON.stringify(value);
}

export function parseJsonValue(text: string): unknown {
  return JSON.parse(text);
}

export function normalizeNoteSnapshotJson(json: string): string {
  const snapshot = JSON.parse(json) as NoteSnapshot;
  const { contentUpdatedAt: _contentUpdatedAt, ...note } = snapshot.note;
  return JSON.stringify({
    ...snapshot,
    note: {
      language: "en",
      ...note,
      collapsedHeadings: null,
    },
  });
}

export function normalizeBookSnapshotJson(json: string): string {
  const snapshot = JSON.parse(json) as BookSnapshot;
  const {
    lastOpenedAt: _lastOpenedAt,
    lastChapterId: _lastChapterId,
    updatedAt: _updatedAt,
    contentUpdatedAt: _contentUpdatedAt,
    ...book
  } = snapshot.book;
  return JSON.stringify({ ...snapshot, book });
}

export function normalizeCanvasSnapshotJson(json: string): string {
  const snapshot = JSON.parse(json) as CanvasSnapshot;
  // Pinning and reordering are not edits: keep them (and timestamps) out of the
  // checksum so they never push a payload or mask a remote deletion.
  const {
    updatedAt: _updatedAt,
    contentUpdatedAt: _contentUpdatedAt,
    pinned: _pinned,
    order: _order,
    ...canvas
  } = snapshot.canvas;
  return JSON.stringify({ ...snapshot, canvas });
}

const INSERT_PATTERN = /^INSERT\s/i;

export function dumpHasDataSql(sql: string): boolean {
  return parseSqlStatements(sql).some((s) => INSERT_PATTERN.test(s.trim()));
}

export function toOwnedBuffer(data: Uint8Array): ArrayBuffer {
  return data.slice().buffer as ArrayBuffer;
}
