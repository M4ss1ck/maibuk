import type { DatabaseAdapter } from "@/lib/platform/types";

export const SEARCH_TEXT_TABLE = "search_text";
export const SEARCH_FTS_TABLE = "search_text_fts";

export const SEARCH_FTS_TOKENIZE = "trigram remove_diacritics 1";

export function createSearchFtsStatement(): string {
  return `CREATE VIRTUAL TABLE IF NOT EXISTS ${SEARCH_FTS_TABLE} USING fts5(
      text,
      content='${SEARCH_TEXT_TABLE}',
      content_rowid='id',
      tokenize='${SEARCH_FTS_TOKENIZE}'
    )`;
}

export const SEARCH_REBUILD_MARKER_KEY = "search_rebuild_in_progress";

export const SEARCH_FTS_DELETE_ALL = `INSERT INTO ${SEARCH_FTS_TABLE}(${SEARCH_FTS_TABLE}) VALUES('delete-all')`;
export const SEARCH_FTS_REBUILD = `INSERT INTO ${SEARCH_FTS_TABLE}(${SEARCH_FTS_TABLE}) VALUES('rebuild')`;

export const SEARCH_TEXT_TRIGGERS = ["search_text_ai", "search_text_ad", "search_text_au"] as const;

export function createSearchTriggerStatements(): string[] {
  return [
    `CREATE TRIGGER IF NOT EXISTS search_text_ai AFTER INSERT ON ${SEARCH_TEXT_TABLE} BEGIN
      INSERT INTO ${SEARCH_FTS_TABLE}(rowid, text) VALUES (new.id, new.text);
    END`,
    `CREATE TRIGGER IF NOT EXISTS search_text_ad AFTER DELETE ON ${SEARCH_TEXT_TABLE} BEGIN
      INSERT INTO ${SEARCH_FTS_TABLE}(${SEARCH_FTS_TABLE}, rowid, text)
        VALUES ('delete', old.id, old.text);
    END`,
    `CREATE TRIGGER IF NOT EXISTS search_text_au AFTER UPDATE ON ${SEARCH_TEXT_TABLE} BEGIN
      INSERT INTO ${SEARCH_FTS_TABLE}(${SEARCH_FTS_TABLE}, rowid, text)
        VALUES ('delete', old.id, old.text);
      INSERT INTO ${SEARCH_FTS_TABLE}(rowid, text) VALUES (new.id, new.text);
    END`,
  ];
}

export function dropSearchTriggerStatements(): string[] {
  return SEARCH_TEXT_TRIGGERS.map((trigger) => `DROP TRIGGER IF EXISTS ${trigger}`);
}

export async function ensureSearchSchema(
  db: Pick<DatabaseAdapter, "execute" | "select" | "executeAtomic">
): Promise<void> {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS ${SEARCH_TEXT_TABLE} (
      id INTEGER PRIMARY KEY,
      item_kind TEXT NOT NULL,
      item_id TEXT NOT NULL,
      book_id TEXT,
      field TEXT NOT NULL,
      block_index INTEGER NOT NULL,
      text TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_search_text_block
      ON ${SEARCH_TEXT_TABLE}(item_kind, item_id, field, block_index)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_search_text_item
      ON ${SEARCH_TEXT_TABLE}(item_kind, item_id)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_search_text_book
      ON ${SEARCH_TEXT_TABLE}(book_id)
  `);

  const existing = await db.select<{ sql: string | null }[]>(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`,
    [SEARCH_FTS_TABLE]
  );
  if (existing.length === 0) {
    await db.execute(createSearchFtsStatement());
  } else if ((existing[0]?.sql ?? "").includes("remove_diacritics") === false) {
    await db.executeAtomic([`DROP TABLE ${SEARCH_FTS_TABLE}`, createSearchFtsStatement()]);
  }

  for (const statement of createSearchTriggerStatements()) {
    await db.execute(statement);
  }
}
