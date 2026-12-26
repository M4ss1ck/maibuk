import type { DatabaseAdapter } from "@/lib/platform/types";
import { addMissingColumns } from "@/lib/db/columns";
import { createMemoryDatabase } from "@/lib/db/memory-database";
import { ensureSearchSchema } from "@/features/search/schema";

export const BOOK_VERSION_FORMAT_COLUMN_DEFINITION = "TEXT NOT NULL DEFAULT 'inline'";

export async function createTestDatabase(): Promise<DatabaseAdapter> {
  const adapter = await createMemoryDatabase();
  await ensureTestSchema(adapter);
  return adapter;
}

export async function ensureTestSchema(adapter: DatabaseAdapter): Promise<void> {
  await adapter.execute("PRAGMA foreign_keys = ON");

  await adapter.execute(`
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
  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS presentation_images (
      presentation_id TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (presentation_id, id)
    )
  `);
  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS backup_media_refs (
      backup TEXT PRIMARY KEY,
      ids TEXT NOT NULL
    )
  `);

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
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

  await addMissingColumns(adapter, "book_versions", {
    format: BOOK_VERSION_FORMAT_COLUMN_DEFINITION,
  });

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS version_blobs (
      hash TEXT PRIMARY KEY,
      content TEXT NOT NULL
    )
  `);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS book_version_chapters (
      version_id TEXT NOT NULL,
      chapter_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      content_hash TEXT,
      meta TEXT NOT NULL,
      PRIMARY KEY (version_id, chapter_id)
    )
  `);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS book_version_assets (
      version_id TEXT NOT NULL,
      role TEXT NOT NULL,
      hash TEXT NOT NULL,
      PRIMARY KEY (version_id, role)
    )
  `);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS version_tombstones (
      version_id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      deleted_at INTEGER NOT NULL
    )
  `);

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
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

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await adapter.execute(`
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
      collapsed_headings TEXT DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      content_updated_at INTEGER
    )
  `);

  await adapter.execute(`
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

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS sync_state (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_checksum TEXT NOT NULL,
      remote_checksum TEXT NOT NULL,
      synced_at INTEGER NOT NULL,
      PRIMARY KEY (entity_type, entity_id)
    )
  `);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS canvases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      doc TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      "order" INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      content_updated_at INTEGER NOT NULL
    )
  `);

  await adapter.execute(`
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

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS plugin_storage (
      plugin_id TEXT NOT NULL,
      "key" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (plugin_id, "key")
    )
  `);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS plugin_data_versions (
      plugin_id TEXT PRIMARY KEY,
      data_version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await adapter.execute(`CREATE INDEX IF NOT EXISTS idx_chapters_book_id ON chapters(book_id)`);
  await adapter.execute(`CREATE INDEX IF NOT EXISTS idx_notes_book_id ON notes(book_id)`);
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_chapters_order ON chapters(book_id, "order")`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_book_versions_book ON book_versions(book_id, created_at DESC)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_book_version_chapters_hash ON book_version_chapters(content_hash)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_book_version_assets_hash ON book_version_assets(hash)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_project_assets_book_id ON project_assets(book_id)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_project_assets_book_href ON project_assets(book_id, href)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_book_metadata_book_id ON book_metadata(book_id)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_book_styles_book_id ON book_styles(book_id)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_epub_structures_book_id ON epub_structures(book_id)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_chapter_epub_meta_book_id ON chapter_epub_meta(book_id)`
  );
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_sync_tombstones_pending
      ON sync_tombstones(entity_type, pushed_at, confirmed_at)`
  );
  await adapter.execute(`CREATE INDEX IF NOT EXISTS idx_links_source ON links(source_id)`);
  await adapter.execute(
    `CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_type, target_id)`
  );

  await ensureSearchSchema(adapter);

  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS diagnostic_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      kind TEXT NOT NULL,
      data TEXT NOT NULL
    )
  `);
}
