import { getDatabase } from "@/lib/db";
import type { SyncBase } from "@/features/sync/sync-decision";

export type SyncStateEntity = "book" | "note" | "canvas" | "presentation";

interface SyncStateRow {
  local_checksum: string;
  remote_checksum: string;
}

export async function getSyncBase(
  entityType: SyncStateEntity,
  entityId: string
): Promise<SyncBase | null> {
  const db = await getDatabase();
  const rows = await db.select<SyncStateRow[]>(
    "SELECT local_checksum, remote_checksum FROM sync_state WHERE entity_type = ? AND entity_id = ?",
    [entityType, entityId]
  );
  const row = rows[0];
  return row ? { localChecksum: row.local_checksum, remoteChecksum: row.remote_checksum } : null;
}

export async function setSyncBase(
  entityType: SyncStateEntity,
  entityId: string,
  base: SyncBase
): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    `INSERT INTO sync_state (entity_type, entity_id, local_checksum, remote_checksum, synced_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(entity_type, entity_id) DO UPDATE SET
       local_checksum = excluded.local_checksum,
       remote_checksum = excluded.remote_checksum,
       synced_at = excluded.synced_at`,
    [entityType, entityId, base.localChecksum, base.remoteChecksum, Math.floor(Date.now() / 1000)]
  );
}

export async function clearAllSyncBases(): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM sync_state");
}

export async function clearSyncBase(entityType: SyncStateEntity, entityId: string): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM sync_state WHERE entity_type = ? AND entity_id = ?", [
    entityType,
    entityId,
  ]);
}

export async function requireConflictOnNextSync(
  entityType: SyncStateEntity,
  entityId: string
): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    "UPDATE sync_state SET local_checksum = '', remote_checksum = '' WHERE entity_type = ? AND entity_id = ?",
    [entityType, entityId]
  );
}
