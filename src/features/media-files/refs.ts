import { getDatabase } from "@/lib/db";
import { mediaFileIdsIn } from "@/lib/media-file-id";
import type { BackupAdapter } from "@/lib/platform/types";

export async function mediaFilesInPresentations(): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.select<{ doc: string }[]>("SELECT doc FROM presentations");
  return mediaFileIdsIn(rows.map((row) => row.doc).join("\n"));
}

const backupKey = (adapter: BackupAdapter, filename: string) => `${adapter.location}|${filename}`;

async function writeBackupRefs(key: string, ids: ReadonlySet<string>): Promise<void> {
  const db = await getDatabase();
  await db.execute("INSERT OR REPLACE INTO backup_media_refs (backup, ids) VALUES (?, ?)", [
    key,
    JSON.stringify([...ids]),
  ]);
}

export async function saveBackupWithMediaRefs(
  adapter: BackupAdapter,
  filename: string,
  sql: Uint8Array,
  before: ReadonlySet<string>
): Promise<void> {
  const ids = new Set([...before, ...(await mediaFilesInPresentations())]);
  await writeBackupRefs(backupKey(adapter, filename), ids);
  await adapter.saveBackup(filename, sql);
}

export async function mediaFilesInBackups(adapter: BackupAdapter): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.select<{ backup: string; ids: string }[]>(
    "SELECT backup, ids FROM backup_media_refs"
  );
  const known = new Map(rows.map((row) => [row.backup, mediaFileIdsIn(row.ids)]));
  const present = new Set<string>();
  for (const { filename } of await adapter.listBackups()) {
    const key = backupKey(adapter, filename);
    present.add(key);
    if (known.has(key)) continue;
    const ids = mediaFileIdsIn(await adapter.readBackup(filename));
    await writeBackupRefs(key, ids);
    known.set(key, ids);
  }
  const here = backupKey(adapter, "");
  for (const key of known.keys()) {
    if (present.size === 0 || present.has(key) || !key.startsWith(here)) continue;
    await db.execute("DELETE FROM backup_media_refs WHERE backup = ?", [key]);
    known.delete(key);
  }
  return new Set([...known.values()].flatMap((ids) => [...ids]));
}
