---
status: accepted
---

# Backup decisions

Decisions in Backup (src/features/backup/), recovered from code comments under ADR 0045. They refine ADR 0032.

## Decisions

### The Backup queue serializes create, restore, delete, and prune work in BackupService while reads stay unqueued

src/features/backup/backup-service.ts declares backupQueue as one module-level async queue shared by every BackupService instance. Queued bodies touch only the adapter and private unlocked helpers and never call another queued method, so nested acquisition cannot deadlock. Restore runs its pre-backup, read, verify, and write sequence inside one queue slot, and splitting that sequence lets a concurrent create or delete interleave with a replace.

Governs: `src/features/backup/backup-service.ts`

### Restore INSERT statements must target restorable tables through RESTORE_TABLE_PATTERN in backup-service.ts

RESTORE_TABLE_PATTERN in src/features/backup/backup-service.ts allows only INSERT statements with a concrete VALUES clause into tables listed in RESTORE_INSERT_TABLES. parseSqlStatements splits the dump on unquoted semicolons, so multi-statement injection cannot smuggle a second statement past the filter. Loosening the pattern lets a crafted Backup write to tables a Restore must never touch.

Governs: `src/features/backup/backup-service.ts`

### Restore keeps a newer app Canvas document untouched instead of refusing the whole Backup

normalizeCanvasRestoreStatement in src/features/backup/backup-service.ts returns the original statement when parseCanvasDoc reports unsupported-version. Every Backup now carries the device Canvases, so refusing that one document makes the whole Backup unrestorable. Keeping the document untouched lets it open read-only in this app while the rest of the Restore proceeds.

Governs: `src/features/backup/backup-service.ts`

### replaceRestoreData runs inside the Version write lock in backup-service.ts

replaceRestoreData in src/features/backup/backup-service.ts runs its deletes and inserts through withVersionWrites. The lock prevents a Checkpoint saved mid-Restore from pointing at content the Restore just replaced. Dropping the lock lets a concurrent Checkpoint capture split or replaced content that no longer exists.

Governs: `src/features/backup/backup-service.ts`

### Restore replaces the Library in one transaction so a failed insert changes nothing

The deletes and inserts in replaceRestoreData (src/features/backup/backup-service.ts) run in one db.executeAtomic call, so a failed insert leaves the Library as it was (#344). Splitting them commits the deletes without the restored rows, and the pre-restore Backup becomes the only way back.

Governs: `src/features/backup/backup-service.ts`

### BackupService.createBackup refuses to run while the Tutorial Library is active

createBackup in src/features/backup/backup-service.ts checks isTutorialLibraryActive before generating a dump, in addition to the lifecycle gates. generateSqlDump reads getDatabase, which returns the Tutorial Library while the Tutorial runs. Removing this check lets a direct BackupService caller back up sample Tutorial content into the Backup Directory.

Governs: `src/features/backup/backup-service.ts`

### restoreBackupInner flushes pending editor text before taking the pre-restore Backup

restoreBackupInner in src/features/backup/backup-service.ts awaits flushPendingEdits before generating the pre-restore dump. A failed save therefore stops the Restore before any data changes. Taking the snapshot first leaves unsaved text out of the Backup the author would restore from.

Governs: `src/features/backup/backup-service.ts`

### Restore reads the Backup through the adapter before any restore work begins

restoreBackupInner in src/features/backup/backup-service.ts reads the file with adapter.readBackup inside a try that throws BACKUP_CORRUPT. Adapter reads enforce checksum verification before returning SQL content. Reading later or bypassing the adapter lets corrupted SQL reach statement extraction and replacement.

Governs: `src/features/backup/backup-service.ts`

### A committed Restore signals completion even when a view re-read throws

restoreBackupInner in src/features/backup/backup-service.ts emits the restore Change in a finally around the Library view re-reads. The commit is the completion (#430), so a view reload failure must not suppress the signal; the reload error still propagates to the caller. Emitting only after successful re-reads leaves Plugins stopped and open views stale after a Restore that did commit.

Governs: `src/features/backup/backup-service.ts`

### runBackgroundBackup treats the background Backup as best-effort in lifecycle.ts

runBackgroundBackup in src/features/backup/lifecycle.ts logs a warning and returns when the background Backup fails, like the daily Backup. The mobile app is heading to the background, where the author cannot act on a Backup error and the process may be suspended. Propagating the failure breaks backgrounding, and removing the six-hour close check makes every backgrounding pay for a full dump.

Governs: `src/features/backup/lifecycle.ts`

### scheduleDailyBackup defers the launch daily Backup on Android only

scheduleDailyBackup in src/features/backup/lifecycle.ts runs immediately on other platforms and schedules through requestIdleCallback with a 30 second timeout, or a 10 second timer, on Android. Deferring on Android keeps the daily dump off the startup path. Blocking startup with the dump makes launch compete with the first screen and Plugin starts.

Governs: `src/features/backup/lifecycle.ts`

### scheduleDailyBackup never throws into the startup path in lifecycle.ts

scheduleDailyBackup in src/features/backup/lifecycle.ts wraps its scheduling in a try with an empty catch. Startup calls this function without a recovery path for a scheduling failure. Letting the error escape breaks app launch over a Backup scheduling problem.

Governs: `src/features/backup/lifecycle.ts`

### isAbsoluteDirectoryPath in backup utils.ts rejects tilde and relative Backup Directory paths

isAbsoluteDirectoryPath in src/features/backup/utils.ts accepts only a leading slash or a Windows absolute pattern. A typed tilde or relative path resolves against the app working directory, not the folder the author means. Accepting those forms sends Backups to a directory the author never picked.

Governs: `src/features/backup/utils.ts`
