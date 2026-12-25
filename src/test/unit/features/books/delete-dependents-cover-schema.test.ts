import { describe, expect, it } from "vitest";
import type { AtomicStatement, DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { bookDependentDeletes } from "@/features/books/write";
import { chapterDependentDeletes } from "@/features/chapters/write";

const BOOK_ID_TABLES_THAT_SURVIVE: Record<string, string> = {
  books: "the Book itself: it has no book_id, and its own row goes last",
  version_tombstones: "pending remote Version deletes must survive the Book",
  notes: "a Note outlives its Book",
  presentations: "a Presentation outlives its Book: the delete detaches it",
  links: "deleted through its source_id subquery (its column is source_book_id, not book_id)",
};

const CHAPTER_ID_TABLES_THAT_SURVIVE: Record<string, string> = {
  book_version_chapters: "a Version's manifest: swept by SWEEP_VERSION_CONTENT, not by the delete",
};

async function tablesWithColumn(db: DatabaseAdapter, column: string): Promise<string[]> {
  const tables = await db.select<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  const matching: string[] = [];
  for (const { name } of tables) {
    const columns = await db.select<{ name: string }[]>(`PRAGMA table_info(${name})`);
    if (columns.some((entry) => entry.name === column)) matching.push(name);
  }
  return matching;
}

function deletesTable(statements: readonly AtomicStatement[], table: string): boolean {
  return statements.some((statement) => {
    const sql = typeof statement === "string" ? statement : statement.sql;
    return new RegExp(`DELETE FROM ${table}\\b`).test(sql);
  });
}

describe("Book and Chapter delete coverage of the schema", () => {
  it("deletes every table that carries a book_id", async () => {
    const db = await createTestDatabase();
    const tables = await tablesWithColumn(db, "book_id");
    expect(tables).toContain("chapters");

    const statements = bookDependentDeletes("book-1");
    const uncovered = tables.filter(
      (table) =>
        BOOK_ID_TABLES_THAT_SURVIVE[table] === undefined && !deletesTable(statements, table)
    );

    expect(uncovered).toEqual([]);
  });

  it("deletes every table that carries a chapter_id", async () => {
    const db = await createTestDatabase();
    const tables = await tablesWithColumn(db, "chapter_id");
    expect(tables).toContain("chapter_epub_meta");

    const statements = chapterDependentDeletes("?", ["x"]);
    const uncovered = tables.filter(
      (table) =>
        CHAPTER_ID_TABLES_THAT_SURVIVE[table] === undefined && !deletesTable(statements, table)
    );

    expect(uncovered).toEqual([]);
  });
});
