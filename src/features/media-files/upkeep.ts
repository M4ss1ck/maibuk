import { hasLaunchBackupSettled, onLaunchBackupSettled } from "@/features/backup/lifecycle";
import { dataUrlToBlob } from "@/features/design/units";
import {
  mediaFileSize,
  readMediaFile,
  removeMediaFile,
  saveMediaFile,
  storedMediaFileIds,
} from "@/features/media-files/media-files";
import { mediaFilesInBackups, mediaFilesInPresentations } from "@/features/media-files/refs";
import { useSettingsStore } from "@/features/settings/store";
import { isBulkSignal, isLibraryAvailability, onChange } from "@/features/sync/change-feed";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import { createAsyncQueue } from "@/lib/async-queue";
import { getDatabase, waitForDatabaseReady } from "@/lib/db";
import { isMediaFileId } from "@/lib/media-file-id";
import { createBackup, type BackupAdapter } from "@/lib/platform";

interface StoredPicture {
  presentation_id: string;
  id: string;
}

async function migratePicture({ presentation_id, id }: StoredPicture): Promise<void> {
  const db = await getDatabase();
  const rows = await db.select<{ data: string }[]>(
    "SELECT data FROM presentation_images WHERE presentation_id = ? AND id = ?",
    [presentation_id, id]
  );
  if (rows.length === 0) return;
  const file = dataUrlToBlob(rows[0].data);
  const storedSize = isMediaFileId(id) ? await mediaFileSize(id) : null;
  const reusable = isMediaFileId(id) && (storedSize === null || storedSize === file.size);
  const mediaId = reusable ? id : crypto.randomUUID();
  if (storedSize === null || mediaId !== id) await saveMediaFile(mediaId, file);
  if ((await readMediaFile(mediaId))?.size !== file.size) {
    throw new Error("The stored picture does not match the original");
  }
  await db.executeAtomic([
    ...(mediaId === id
      ? []
      : [
          {
            sql: "UPDATE presentations SET doc = replace(doc, ?, ?) WHERE id = ?",
            params: [JSON.stringify(id), JSON.stringify(mediaId), presentation_id],
          },
        ]),
    {
      sql: "DELETE FROM presentation_images WHERE presentation_id = ? AND id = ?",
      params: [presentation_id, id],
    },
  ]);
}

export async function migratePresentationPictures(): Promise<void> {
  if (isTutorialLibraryActive()) return;
  const db = await getDatabase();
  const pictures = await db.select<StoredPicture[]>(
    "SELECT presentation_id, id FROM presentation_images"
  );
  for (const picture of pictures) {
    if (isTutorialLibraryActive()) return;
    try {
      await migratePicture(picture);
    } catch (error) {
      console.warn("[media-files] a picture stays in the Library until the next launch:", error);
    }
  }
}

export async function removeUnusedMediaFiles(adapter: BackupAdapter): Promise<void> {
  if (isTutorialLibraryActive()) return;
  const stored = await storedMediaFileIds();
  if (stored.length === 0) return;
  const used = new Set([
    ...(await mediaFilesInPresentations()),
    ...(await mediaFilesInBackups(adapter)),
  ]);
  if (isTutorialLibraryActive()) return;
  for (const id of stored) if (!used.has(id)) await removeMediaFile(id);
}

const upkeepQueue = createAsyncQueue();

function migrateSoon(): void {
  void upkeepQueue.enqueue(migratePresentationPictures).catch((error: unknown) => {
    console.warn("[media-files] moving pictures failed:", error);
  });
}

function removeUnusedSoon(): void {
  void upkeepQueue
    .enqueue(async () => {
      await removeUnusedMediaFiles(await createBackup(useSettingsStore.getState().backupDirectory));
    })
    .catch((error: unknown) => {
      console.warn("[media-files] unused files were left in place:", error);
    });
}

export function scheduleMediaFileUpkeep(): void {
  void waitForDatabaseReady().then(() => {
    migrateSoon();
    onChange((signal) => {
      if (isBulkSignal(signal) || (isLibraryAvailability(signal) && signal.available)) {
        migrateSoon();
      }
    });
    if (hasLaunchBackupSettled()) {
      removeUnusedSoon();
      return;
    }
    const stop = onLaunchBackupSettled(() => {
      stop();
      removeUnusedSoon();
    });
  });
}
