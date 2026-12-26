import { createDatabase, IS_TAURI, type DatabaseAdapter } from "@/lib/platform";
import { ensureMetricsSchema } from "@/features/metrics/events-repo";
import { ensureSearchSchema } from "@/features/search/schema";
import { getTutorialDatabase } from "@/features/tutorial/library-switch";
import { DEFAULT_CANVAS_DOC_JSON } from "@/lib/canvas/defaultDoc";
import { addMissingColumns } from "@/lib/db/columns";
import { compactLibrary } from "@/lib/db/compact";
import { SQL_DUMP_FORMAT, sqlDumpFormat } from "@/lib/db/sql-export-format";
import { withVersionWrites } from "@/features/versions/content-store";
import { isTransactionControl } from "@/lib/db/atomic";
import { parseSqlStatements } from "@/lib/db/sql-parser";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { emitChange, cancelBulkReplace, prepareBulkReplace } from "@/features/sync/change-feed";
import { PLUGIN_DATA_VERSIONS_TABLE, PLUGIN_STORAGE_TABLE } from "@/features/plugins/tables";
import { errorFields } from "@/features/diagnostics/types";
import {
  flushPendingDiagnostics,
  queueDiagnosticUntilDatabaseReady,
} from "@/features/diagnostics/repo";

let db: DatabaseAdapter | null = null;
let dbPromise: Promise<DatabaseAdapter> | null = null;

export async function getDatabase(): Promise<DatabaseAdapter> {
  const tutorial = getTutorialDatabase();
  if (tutorial) return tutorial;
  return getAuthorDatabase();
}

export async function getAuthorDatabase(): Promise<DatabaseAdapter> {
  if (db) {
    return db;
  }

  if (!dbPromise) {
    dbPromise = openAuthorDatabase().catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }

  return dbPromise;
}

export async function peekAuthorDatabase(): Promise<DatabaseAdapter | null> {
  if (db) return db;
  if (!dbPromise) return null;
  try {
    return await dbPromise;
  } catch {
    return null;
  }
}

export const DATABASE_OPEN_RETRY_DELAYS_MS = [250, 1000, 3000];

function isLibraryLocked(error: unknown): boolean {
  return error instanceof Error && error.name === "LibraryLockedError";
}

async function openAuthorDatabase(): Promise<DatabaseAdapter> {
  const dbPath = IS_TAURI ? "sqlite:maibuk.db" : "maibuk.db";
  for (let attempt = 0; ; attempt++) {
    let created: DatabaseAdapter | null = null;
    try {
      created = await createDatabase(dbPath);
      try {
        await initializeSchema(created);
      } catch (error) {
        queueDiagnosticUntilDatabaseReady({
          kind: "database-error",
          phase: "migrate",
          ...errorFields(error),
        });
        throw error;
      }
      await flushPendingDiagnostics(created);
      await compactLibrary(created);
      db = created;
      return created;
    } catch (error) {
      if (created === null) {
        queueDiagnosticUntilDatabaseReady({
          kind: "database-error",
          phase: "open",
          ...errorFields(error),
        });
      }
      const delay = DATABASE_OPEN_RETRY_DELAYS_MS[attempt];
      console.error(`[db] opening the Library failed (attempt ${attempt + 1})`, error);
      if (delay === undefined || isLibraryLocked(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function waitForDatabaseReady(): Promise<void> {
  await getAuthorDatabase();
}

export async function initializeSchema(db: DatabaseAdapter): Promise<void> {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT,
      author_name TEXT NOT NULL,
      description TEXT,
      genre TEXT,
      language TEXT DEFAULT 'en',
      cover_image_path TEXT,
      cover_data TEXT,
      word_count INTEGER DEFAULT 0,
      target_word_count INTEGER,
      status TEXT DEFAULT 'draft',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      content_updated_at INTEGER,
      last_opened_at INTEGER,
      last_chapter_id TEXT
    )
  `);

  await migrateBooksContentUpdatedAt(db);

  await addMissingColumns(db, "books", { last_chapter_id: "TEXT" });

  await db.execute(`
    CREATE TABLE IF NOT EXISTS chapters (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT,
      synopsis TEXT,
      "order" INTEGER NOT NULL,
      parent_id TEXT,
      chapter_type TEXT DEFAULT 'chapter',
      word_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'draft',
      is_included_in_export INTEGER DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS book_versions (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      name TEXT,
      snapshot TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      checksum TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'manual',
      created_at INTEGER NOT NULL,
      synced_at INTEGER
    )
  `);

  await addMissingColumns(db, "book_versions", {
    format: "TEXT NOT NULL DEFAULT 'inline'",
  });

  await db.execute(`
    CREATE TABLE IF NOT EXISTS version_blobs (
      hash TEXT PRIMARY KEY,
      content TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS book_version_chapters (
      version_id TEXT NOT NULL,
      chapter_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      content_hash TEXT,
      meta TEXT NOT NULL,
      PRIMARY KEY (version_id, chapter_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS book_version_assets (
      version_id TEXT NOT NULL,
      role TEXT NOT NULL,
      hash TEXT NOT NULL,
      PRIMARY KEY (version_id, role)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS version_tombstones (
      version_id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      deleted_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS project_assets (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      href TEXT NOT NULL,
      media_type TEXT NOT NULL,
      role TEXT,
      data_base64 TEXT,
      text_content TEXT,
      size_bytes INTEGER,
      checksum TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS book_metadata (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      namespace TEXT,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      attributes_json TEXT,
      "order" INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS book_styles (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      css TEXT NOT NULL,
      source_href TEXT,
      is_default INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS epub_structures (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      epub_version TEXT,
      package_path TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      spine_json TEXT NOT NULL,
      nav_json TEXT,
      compatibility_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS chapter_epub_meta (
      chapter_id TEXT PRIMARY KEY REFERENCES chapters(id) ON DELETE CASCADE,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      href TEXT NOT NULL,
      media_type TEXT NOT NULL,
      nav_title TEXT,
      spine_index INTEGER NOT NULL,
      linear INTEGER DEFAULT 1,
      capabilities_json TEXT
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      book_id TEXT,
      title TEXT NOT NULL,
      content TEXT,
      language TEXT DEFAULT 'en',
      tags TEXT,
      pinned INTEGER DEFAULT 0,
      "order" INTEGER NOT NULL,
      word_count INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await addMissingColumns(db, "notes", {
    collapsed_headings: "TEXT DEFAULT '[]'",
    book_id: "TEXT",
    language: "TEXT",
    content_updated_at: "INTEGER",
  });
  await db.execute(`
      UPDATE notes
      SET language = COALESCE(
        (SELECT books.language FROM books WHERE books.id = notes.book_id),
        'en'
      )
      WHERE language IS NULL
    `);
  await db.execute(
    `UPDATE notes SET content_updated_at = updated_at WHERE content_updated_at IS NULL`
  );

  const escapedDefaultCanvasDoc = DEFAULT_CANVAS_DOC_JSON.split("'").join("''");
  await db.execute(`
    CREATE TABLE IF NOT EXISTS canvases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      doc TEXT NOT NULL DEFAULT '${escapedDefaultCanvasDoc}',
      pinned INTEGER NOT NULL DEFAULT 0,
      "order" INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      content_updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS presentations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      book_id TEXT,
      doc TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS presentation_images (
      presentation_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (presentation_id, id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS backup_media_refs (
      backup TEXT PRIMARY KEY,
      ids TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_book_id TEXT,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_heading_id TEXT,
      label TEXT,
      resolved INTEGER DEFAULT 1,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS sync_tombstones (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      deleted_at INTEGER NOT NULL,
      confirmed_at INTEGER,
      pushed_at INTEGER,
      UNIQUE(entity_type, entity_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS sync_state (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_checksum TEXT NOT NULL,
      remote_checksum TEXT NOT NULL,
      synced_at INTEGER NOT NULL,
      PRIMARY KEY (entity_type, entity_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS cover_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT,
      fabric_json TEXT NOT NULL,
      thumbnail_path TEXT,
      is_built_in INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS plugin_storage (
      plugin_id TEXT NOT NULL,
      "key" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (plugin_id, "key")
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS plugin_data_versions (
      plugin_id TEXT PRIMARY KEY,
      data_version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_chapters_book_id ON chapters(book_id)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_notes_book_id ON notes(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_chapters_order ON chapters(book_id, "order")
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_book_versions_book ON book_versions(book_id, created_at DESC)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_book_version_chapters_hash ON book_version_chapters(content_hash)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_book_version_assets_hash ON book_version_assets(hash)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_project_assets_book_id ON project_assets(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_project_assets_book_href ON project_assets(book_id, href)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_book_metadata_book_id ON book_metadata(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_book_styles_book_id ON book_styles(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_epub_structures_book_id ON epub_structures(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_chapter_epub_meta_book_id ON chapter_epub_meta(book_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_sync_tombstones_pending
      ON sync_tombstones(entity_type, pushed_at, confirmed_at)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_links_source ON links(source_id)
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_type, target_id)
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS diagnostic_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      kind TEXT NOT NULL,
      data TEXT NOT NULL
    )
  `);

  await ensureMetricsSchema(db);
  await ensureSearchSchema(db);
}

export async function migrateBooksContentUpdatedAt(
  db: Pick<DatabaseAdapter, "execute" | "select">
): Promise<void> {
  await addMissingColumns(db, "books", { content_updated_at: "INTEGER" });
  await db.execute(
    `UPDATE books SET content_updated_at = updated_at WHERE content_updated_at IS NULL`
  );
}

export async function closeDatabase(): Promise<void> {
  if (db) {
    await db.close();
    db = null;
  }
  dbPromise = null;
}

export async function exportDatabase(): Promise<Uint8Array> {
  const database = await getDatabase();
  return withVersionWrites(() => database.exportData());
}

export const RESET_LIBRARY_TABLES = [
  "chapter_epub_meta",
  "epub_structures",
  "book_styles",
  "book_metadata",
  "project_assets",
  "chapters",
  "book_version_chapters",
  "book_version_assets",
  "version_blobs",
  "version_tombstones",
  "book_versions",
  "books",
  "cover_templates",
  "notes",
  "canvases",
  "presentation_images",
  "presentations",
  "links",
  "sync_tombstones",
  "sync_state",
  PLUGIN_STORAGE_TABLE,
  PLUGIN_DATA_VERSIONS_TABLE,
  "search_text",
  "settings",
  "metrics_cache",
  "metrics_event_tombstones",
  "metrics_events",
] as const;

export async function resetDatabase(): Promise<void> {
  const database = await getDatabase();

  await prepareBulkReplace("resetLibrary");

  try {
    await withVersionWrites(() =>
      database.executeAtomic(RESET_LIBRARY_TABLES.map((table) => `DELETE FROM ${table}`))
    );
  } catch (error) {
    await cancelBulkReplace("resetLibrary");
    throw error;
  }

  await emitChange({ scope: "all", reason: "resetLibrary" });
}

const INSERT_RE =
  /^INSERT\s+(?:OR\s+\w+\s+)?INTO\s+("[^"]+"|\w+)\s*\(([^)]*)\)\s*(VALUES[\s\S]*)$/i;
const LEGACY_INSERT_RE = /^INSERT\s+(?:OR\s+\w+\s+)?INTO/i;

export function normaliseToUpsert(statement: string): string {
  const match = statement.trim().match(INSERT_RE);
  if (!match) return statement.replace(LEGACY_INSERT_RE, "INSERT OR REPLACE INTO");
  const [, table, columnList, values] = match;
  const columns = columnList
    .split(",")
    .map((column) => column.trim())
    .filter((column) => column.length > 0);
  const updates = columns.map((column) => `${column} = excluded.${column}`).join(", ");
  return `INSERT INTO ${table} (${columns.join(", ")}) ${values.trim()} ON CONFLICT DO UPDATE SET ${updates}`;
}

async function rebuildSearchIndexAfterBulkWrite(): Promise<void> {
  try {
    const { requestSearchRebuild } = await import("@/features/search/rebuild");
    await requestSearchRebuild();
  } catch (error) {
    console.warn("[db] rebuilding the search index after a bulk write failed:", error);
  }
}

export async function importDatabase(sqlContent: string): Promise<void> {
  if (sqlDumpFormat(sqlContent) > SQL_DUMP_FORMAT) throw new Error("DUMP_TOO_NEW");
  await flushPendingEdits();
  const database = await getDatabase();
  const statements = parseSqlStatements(sqlContent)
    .filter((s) => !isTransactionControl(s))
    .map((s) => normaliseToUpsert(s));

  await prepareBulkReplace("databaseLoad");

  try {
    await withVersionWrites(() =>
      database.executeAtomic([
        ...statements,
        `UPDATE book_versions SET format = 'inline'
         WHERE format = 'split' AND snapshot NOT LIKE '%"chapters":[]%'`,
      ])
    );
  } catch (error) {
    await cancelBulkReplace("databaseLoad");
    throw error;
  }

  await rebuildSearchIndexAfterBulkWrite();
  await emitChange({ scope: "all", reason: "databaseLoad" });
}
