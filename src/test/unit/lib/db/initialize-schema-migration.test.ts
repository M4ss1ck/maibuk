import { describe, expect, it } from "vitest";
import { initializeSchema } from "@/lib/db";
import { createMemoryDatabase } from "@/lib/db/memory-database";

async function columnNames(
  db: Awaited<ReturnType<typeof createMemoryDatabase>>,
  table: string
): Promise<string[]> {
  const rows = await db.select<{ name: string }[]>(`PRAGMA table_info(${table})`);
  return rows.map((row) => row.name);
}

describe("initializeSchema() on a legacy Library", () => {
  it("adds the missing columns, backfills them, and keeps existing values on a second run", async () => {
    const db = await createMemoryDatabase();
    try {
      await db.execute(`
        CREATE TABLE books (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          author_name TEXT NOT NULL,
          language TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      await db.execute(
        `INSERT INTO books (id, title, author_name, language, created_at, updated_at)
         VALUES ('b1', 'Legacy', 'Author', 'es', 1000, 2000)`
      );
      await db.execute(`
        CREATE TABLE book_versions (
          id TEXT PRIMARY KEY,
          book_id TEXT NOT NULL,
          snapshot TEXT NOT NULL,
          checksum TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      await db.execute(
        `INSERT INTO book_versions (id, book_id, snapshot, checksum, created_at)
         VALUES ('v1', 'b1', '{}', 'sum', 1500)`
      );
      await db.execute(`
        CREATE TABLE notes (
          id TEXT PRIMARY KEY,
          book_id TEXT,
          title TEXT NOT NULL,
          "order" INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      await db.execute(
        `INSERT INTO notes (id, book_id, title, "order", created_at, updated_at)
         VALUES ('n1', 'b1', 'Linked', 0, 1000, 3000), ('n2', NULL, 'Unfiled', 1, 1000, 4000)`
      );

      await initializeSchema(db);

      expect(await columnNames(db, "books")).toEqual(
        expect.arrayContaining(["content_updated_at", "last_chapter_id"])
      );
      expect(await columnNames(db, "book_versions")).toContain("format");
      expect(await columnNames(db, "notes")).toEqual(
        expect.arrayContaining(["collapsed_headings", "book_id", "language", "content_updated_at"])
      );

      const book = await db.select<{ content_updated_at: number }[]>(
        "SELECT content_updated_at FROM books WHERE id = 'b1'"
      );
      expect(book[0].content_updated_at).toBe(2000);

      const version = await db.select<{ format: string }[]>(
        "SELECT format FROM book_versions WHERE id = 'v1'"
      );
      expect(version[0].format).toBe("inline");

      const notes = await db.select<
        { id: string; language: string; collapsed_headings: string; content_updated_at: number }[]
      >('SELECT id, language, collapsed_headings, content_updated_at FROM notes ORDER BY "order"');
      expect(notes).toEqual([
        { id: "n1", language: "es", collapsed_headings: "[]", content_updated_at: 3000 },
        { id: "n2", language: "en", collapsed_headings: "[]", content_updated_at: 4000 },
      ]);

      await db.execute("UPDATE books SET content_updated_at = 500 WHERE id = 'b1'");
      await initializeSchema(db);

      const keptBook = await db.select<{ content_updated_at: number }[]>(
        "SELECT content_updated_at FROM books WHERE id = 'b1'"
      );
      expect(keptBook[0].content_updated_at).toBe(500);
      const keptNotes = await db.select<{ language: string }[]>(
        "SELECT language FROM notes WHERE id = 'n1'"
      );
      expect(keptNotes[0].language).toBe("es");
    } finally {
      await db.close();
    }
  });
});
