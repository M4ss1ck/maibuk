import type {
  BackupAdapter,
  BackupEntry,
  BackupPage,
  BackupPageOptions,
  DatabaseAdapter,
} from "@/lib/platform/types";
import { getDatabase } from "@/lib/db";
import { parseSqlLineComments, parseSqlStatements } from "@/lib/db/sql-parser";
import {
  CANVASES_SECTION_TITLE,
  PRESENTATIONS_SECTION_TITLE,
  SQL_DUMP_FORMAT,
  sqlDumpFormat,
  PLUGIN_SECTION_TITLES,
} from "@/lib/db/sql-export-format";
import { PLUGIN_TABLES } from "@/features/plugins/tables";
import { useBookStore } from "@/features/books/store";
import { useChapterStore } from "@/features/chapters/store";
import { useNoteStore } from "@/features/notes/store";
import { useCanvasStore } from "@/features/canvas/store";
import { usePresentationStore } from "@/features/presentations/store";
import { parseCanvasDoc, serializeCanvasDoc } from "@/features/canvas/serialization";
import { withVersionWrites } from "@/features/versions/content-store";
import { mediaFilesInPresentations, saveBackupWithMediaRefs } from "@/features/media-files/refs";
import { generateSqlDump } from "@/features/backup/generate-sql-dump";
import { dumpHasDataAsync } from "@/features/sync/sync-codec";
import { createAsyncQueue } from "@/lib/async-queue";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { emitChange, cancelBulkReplace, prepareBulkReplace } from "@/features/sync/change-feed";
import { AtomicStatementError } from "@/lib/db/atomic";
import { requestSearchRebuild } from "@/features/search/rebuild";

let backupQueue = createAsyncQueue();

export function whenBackupQueueIdle(): Promise<void> {
  return backupQueue.enqueue(async () => {});
}

export function resetBackupQueueForTests(): void {
  backupQueue = createAsyncQueue();
}

function buildFilename(trigger: BackupEntry["trigger"]): string {
  const now = new Date();
  const ts = now
    .toISOString()
    .replace(/:/g, "-")
    .replace(/\.\d{3}Z$/, "");
  return `maibuk-backup-${trigger}-${ts}.sql`;
}

const PROTECTED_TRIGGERS = new Set<BackupEntry["trigger"]>(["pre-sync", "pre-restore"]);
const MIN_PROTECTED = 2;

const PRESENTATION_TABLES = ["presentations", "presentation_images"];

const RESTORE_INSERT_TABLES = [
  "books",
  "chapters",
  "book_versions",
  "version_blobs",
  "book_version_chapters",
  "book_version_assets",
  "notes",
  "canvases",
  ...PRESENTATION_TABLES,
  "sync_tombstones",
  ...PLUGIN_TABLES,
];

const RESTORE_TABLE_PATTERN = new RegExp(
  `^INSERT\\s+(OR\\s+REPLACE\\s+)?INTO\\s+"?(${RESTORE_INSERT_TABLES.join("|")})"?\\s*(\\([^)]*\\)\\s*)?VALUES\\s*\\(`,
  "i"
);

function isRestoreStatement(statement: string): boolean {
  return RESTORE_TABLE_PATTERN.test(statement.trim());
}

function extractRestoreStatements(sql: string): string[] {
  return parseSqlStatements(sql).filter(isRestoreStatement).map(normalizeCanvasRestoreStatement);
}

const CANVAS_INSERT_PATTERN =
  /^(INSERT\s+(?:OR\s+REPLACE\s+)?INTO\s+"?canvases"?\s*)(\([^)]*\)\s*)?VALUES\s*\((.*)\)$/is;

const CANVAS_COLUMNS = [
  "id",
  "title",
  "doc",
  "pinned",
  "order",
  "created_at",
  "updated_at",
  "content_updated_at",
];

function splitSqlValues(raw: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuote = false;

  for (let index = 0; index < raw.length; index++) {
    const char = raw[index];
    current += char;
    if (char === "'") {
      if (inQuote && raw[index + 1] === "'") {
        current += raw[index + 1];
        index++;
      } else {
        inQuote = !inQuote;
      }
    } else if (char === "," && !inQuote) {
      values.push(current.slice(0, -1).trim());
      current = "";
    }
  }

  if (inQuote) throw new Error("RESTORE_INVALID");
  values.push(current.trim());
  return values;
}

function parseSqlString(value: string): string | null {
  if (value.toUpperCase() === "NULL") return null;
  if (!value.startsWith("'") || !value.endsWith("'")) throw new Error("RESTORE_INVALID");
  return value.slice(1, -1).split("''").join("'");
}

function toSqlString(value: string): string {
  return `'${value.split("'").join("''")}'`;
}

function normalizeCanvasRestoreStatement(statement: string): string {
  const match = statement.trim().match(CANVAS_INSERT_PATTERN);
  if (!match) return statement;
  const [, prefix, rawColumns, rawValues] = match;
  const columns = rawColumns
    ? rawColumns
        .slice(1, rawColumns.lastIndexOf(")"))
        .split(",")
        .map((column) => column.trim().split('"').join("").toLowerCase())
    : CANVAS_COLUMNS;
  const values = splitSqlValues(rawValues);
  const docIndex = columns.indexOf("doc");
  if (docIndex < 0 || docIndex >= values.length) throw new Error("RESTORE_INVALID");
  const parsed = parseCanvasDoc(parseSqlString(values[docIndex]));
  if (!parsed.ok) {
    if (parsed.error.code === "unsupported-version") return statement;
    throw new Error("RESTORE_INVALID");
  }
  values[docIndex] = toSqlString(serializeCanvasDoc(parsed.doc));
  return `${prefix}${rawColumns ?? ""}VALUES (${values.join(", ")})`;
}

function backupCovers(
  sql: string,
  statements: string[],
  sectionTitles: readonly string[],
  insertPattern: RegExp
): boolean {
  return (
    parseSqlLineComments(sql).some((comment) => sectionTitles.includes(comment)) ||
    statements.some((statement) => insertPattern.test(statement.trim()))
  );
}

function backupCoversCanvases(sql: string, statements: string[]): boolean {
  return backupCovers(sql, statements, [CANVASES_SECTION_TITLE], CANVAS_INSERT_PATTERN);
}

const PRESENTATION_INSERT_PATTERN = new RegExp(
  `^INSERT\\s+(OR\\s+REPLACE\\s+)?INTO\\s+"?(${PRESENTATION_TABLES.join("|")})"?\\s`,
  "i"
);

function backupCoversPresentations(sql: string, statements: string[]): boolean {
  return backupCovers(sql, statements, [PRESENTATIONS_SECTION_TITLE], PRESENTATION_INSERT_PATTERN);
}

const PLUGIN_INSERT_PATTERN = new RegExp(
  `^INSERT\\s+(OR\\s+REPLACE\\s+)?INTO\\s+"?(${PLUGIN_TABLES.join("|")})"?\\s`,
  "i"
);

function backupCoversPluginData(sql: string, statements: string[]): boolean {
  return backupCovers(sql, statements, PLUGIN_SECTION_TITLES, PLUGIN_INSERT_PATTERN);
}

export const RESTORE_DELETE_TABLES: readonly string[] = [
  "chapters",
  "book_version_chapters",
  "book_version_assets",
  "version_blobs",
  "book_versions",
  "books",
  "notes",
  "canvases",
  ...PRESENTATION_TABLES,
  ...PLUGIN_TABLES,
  "sync_tombstones",
  "sync_state",
];

interface RestoreScope {
  canvases: boolean;
  presentations: boolean;
  pluginData: boolean;
}

function restoreDeletes(scope: RestoreScope): string[] {
  const skipped = new Set<string>();
  if (!scope.canvases) skipped.add("canvases");
  if (!scope.presentations) for (const table of PRESENTATION_TABLES) skipped.add(table);
  if (!scope.pluginData) for (const table of PLUGIN_TABLES) skipped.add(table);
  return RESTORE_DELETE_TABLES.filter((table) => !skipped.has(table)).map(
    (table) => `DELETE FROM ${table}`
  );
}

async function replaceRestoreData(
  db: DatabaseAdapter,
  statements: string[],
  scope: RestoreScope
): Promise<void> {
  const deletes = restoreDeletes(scope);
  try {
    await withVersionWrites(() => db.executeAtomic([...deletes, ...statements]));
  } catch (error) {
    if (
      error instanceof AtomicStatementError &&
      error.index !== null &&
      error.index >= deletes.length
    ) {
      throw new Error(
        `Restore failed on statement ${error.index - deletes.length + 1}/${statements.length}: ${error.detail}`,
        { cause: error }
      );
    }
    throw error;
  }
}

export interface BulkDeleteResult {
  deleted: string[];
  failed: string[];
}

export class BackupService {
  constructor(private adapter: BackupAdapter) {}

  private async saveBackupSnapshot(
    trigger: BackupEntry["trigger"],
    sql: Uint8Array,
    mediaIds: ReadonlySet<string>
  ): Promise<string> {
    const filename = buildFilename(trigger);
    await saveBackupWithMediaRefs(this.adapter, filename, sql, mediaIds);
    return filename;
  }

  async createBackup(trigger: BackupEntry["trigger"]): Promise<string> {
    return backupQueue.enqueue(async () => {
      if (isTutorialLibraryActive()) throw new Error("BACKUP_TUTORIAL_ACTIVE");
      const mediaIds = await mediaFilesInPresentations();
      const sql = await generateSqlDump();
      if (!(await dumpHasDataAsync(sql))) {
        throw new Error("BACKUP_EMPTY");
      }
      return this.saveBackupSnapshot(trigger, sql, mediaIds);
    });
  }

  async hasBackupForToday(trigger: BackupEntry["trigger"]): Promise<boolean> {
    const list = await this.adapter.listBackups();
    const todayStr = new Date().toISOString().slice(0, 10);
    return list.some(
      (entry) =>
        entry.trigger === trigger && entry.createdAt.toISOString().slice(0, 10) === todayStr
    );
  }

  async hasRecentBackup(trigger: BackupEntry["trigger"], withinMs: number): Promise<boolean> {
    const list = await this.adapter.listBackups();
    const cutoff = Date.now() - withinMs;
    return list.some((entry) => entry.trigger === trigger && entry.createdAt.getTime() >= cutoff);
  }

  async listBackups(): Promise<BackupEntry[]> {
    return this.adapter.listBackups();
  }

  async listBackupsPage(options: BackupPageOptions): Promise<BackupPage> {
    return this.adapter.listBackupsPage(options);
  }

  async readBackup(filename: string): Promise<string> {
    return this.adapter.readBackup(filename);
  }

  async deleteBackup(filename: string): Promise<void> {
    return backupQueue.enqueue(() => this.adapter.deleteBackup(filename));
  }

  async deleteBackups(filenames: string[]): Promise<BulkDeleteResult> {
    const result: BulkDeleteResult = { deleted: [], failed: [] };
    for (const filename of filenames) {
      try {
        await this.deleteBackup(filename);
        result.deleted.push(filename);
      } catch (error) {
        console.error("Failed to delete backup:", error);
        result.failed.push(filename);
      }
    }
    return result;
  }

  async restoreBackup(filename: string): Promise<void> {
    return backupQueue.enqueue(() => this.restoreBackupInner(filename));
  }

  private async restoreBackupInner(filename: string): Promise<void> {
    await flushPendingEdits();
    const mediaIds = await mediaFilesInPresentations();
    const currentSql = await generateSqlDump();
    if (await dumpHasDataAsync(currentSql)) {
      await this.saveBackupSnapshot("pre-restore", currentSql, mediaIds);
    }

    let sql: string;
    try {
      sql = await this.adapter.readBackup(filename);
    } catch {
      throw new Error("BACKUP_CORRUPT");
    }
    if (sqlDumpFormat(sql) > SQL_DUMP_FORMAT) {
      throw new Error("DUMP_TOO_NEW");
    }

    const statements = extractRestoreStatements(sql);
    if (statements.length === 0) {
      throw new Error("RESTORE_INVALID");
    }

    const scope: RestoreScope = {
      canvases: backupCoversCanvases(sql, statements),
      presentations: backupCoversPresentations(sql, statements),
      pluginData: backupCoversPluginData(sql, statements),
    };
    const db = await getDatabase();

    await prepareBulkReplace("restore");

    try {
      await replaceRestoreData(db, statements, scope);
    } catch (error) {
      await cancelBulkReplace("restore");
      const detail = error instanceof Error ? error.message : String(error);
      console.error("Restore data replacement failed:", detail);
      throw new Error(`RESTORE_FAILED: ${detail}`, { cause: error });
    }

    await requestSearchRebuild().catch((error) => {
      console.warn("[backup] rebuilding the search index after Restore failed:", error);
    });

    try {
      await useBookStore.getState().loadBooks();
      await useNoteStore.getState().loadNotes();
      await useCanvasStore.getState().loadCanvases();
      await usePresentationStore.getState().loadPresentations();
      const previousBookId = useChapterStore.getState().currentBookId;
      const restoredBooks = useBookStore.getState().books;
      const currentBookStillExists = previousBookId
        ? restoredBooks.some((book) => book.id === previousBookId)
        : false;

      if (currentBookStillExists && previousBookId) {
        await useChapterStore.getState().loadChapters(previousBookId);
      } else {
        useChapterStore.setState({
          chapters: [],
          currentChapter: null,
          currentBookId: null,
          isLoading: false,
          error: null,
        });
      }
    } finally {
      await emitChange({ scope: "all", reason: "restore" });
    }
  }

  async deleteByTrigger(trigger: BackupEntry["trigger"]): Promise<void> {
    return backupQueue.enqueue(async () => {
      const list = await this.adapter.listBackups();
      for (const entry of list) {
        if (entry.trigger === trigger) {
          await this.adapter.deleteBackup(entry.filename);
        }
      }
    });
  }

  async pruneBackups(maxCount: number): Promise<void> {
    return backupQueue.enqueue(() => this.pruneBackupsInner(maxCount));
  }

  private async pruneBackupsInner(maxCount: number): Promise<void> {
    const list = await this.adapter.listBackups();
    if (list.length <= maxCount) return;

    const triggerCounts = new Map<string, number>();
    for (const entry of list) {
      triggerCounts.set(entry.trigger, (triggerCounts.get(entry.trigger) ?? 0) + 1);
    }

    const oldest = [...list].reverse();
    let toDelete = list.length - maxCount;

    for (const entry of oldest) {
      if (toDelete <= 0) break;

      const count = triggerCounts.get(entry.trigger) ?? 0;

      if (PROTECTED_TRIGGERS.has(entry.trigger) && count <= MIN_PROTECTED) continue;

      const maxTriggerCount = Math.max(...triggerCounts.values());
      if (count < maxTriggerCount) continue;

      await this.adapter.deleteBackup(entry.filename);
      triggerCounts.set(entry.trigger, count - 1);
      toDelete--;
    }

    if (toDelete > 0) {
      const remaining = await this.adapter.listBackups();
      const remainingOldest = [...remaining].reverse();
      const remainingCounts = new Map<string, number>();
      for (const entry of remaining) {
        remainingCounts.set(entry.trigger, (remainingCounts.get(entry.trigger) ?? 0) + 1);
      }
      for (const entry of remainingOldest) {
        if (toDelete <= 0) break;
        if (
          PROTECTED_TRIGGERS.has(entry.trigger) &&
          (remainingCounts.get(entry.trigger) ?? 0) <= MIN_PROTECTED
        )
          continue;
        await this.adapter.deleteBackup(entry.filename);
        remainingCounts.set(entry.trigger, (remainingCounts.get(entry.trigger) ?? 0) - 1);
        toDelete--;
      }
    }
  }
}
