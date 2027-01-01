import { createMemoryBackupAdapter } from "@/test/support/memory-backups";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";
import { createTestDatabase } from "@/test/support/db-test-context";
import { sqlTextArb } from "@/test/support/sql-text-arbitrary";
import { PLUGIN_TABLES } from "@/features/plugins/tables";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const mockExportDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
  exportDatabase: mockExportDatabase,
}));

vi.mock("@/features/search/rebuild", () => ({
  requestSearchRebuild: vi.fn(async () => {}),
}));

const { BackupService, resetBackupQueueForTests } = await import(
  "@/features/backup/backup-service"
);

function canvasDoc(text: string): string {
  return JSON.stringify({
    schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
    nodes: [{ id: "n1", kind: "text", position: { x: 0, y: 0 }, html: `<p>${text}</p>` }],
    edges: [],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  });
}

async function seedLibrary(db: DatabaseAdapter): Promise<void> {
  await db.execute(
    "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ["book-1", "Novel", "Author", 1000, 1000]
  );
  await db.execute(
    'INSERT INTO chapters (id, book_id, title, content, "order", created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ["chapter-1", "book-1", "Chapter One", "<p>Once upon a time</p>", 0, 1000, 1000]
  );
  await db.execute(
    "INSERT INTO book_versions (id, book_id, name, snapshot, word_count, checksum, trigger_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ["version-1", "book-1", "First draft", "{}", 4, "abc123", "manual", 1000]
  );
  await db.execute(
    'INSERT INTO notes (id, title, content, "order", created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ["note-1", "Outline", "The plan", 0, 1000, 1000]
  );
  await db.execute(
    'INSERT INTO canvases (id, title, doc, pinned, "order", created_at, updated_at, content_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ["canvas-1", "Plot map", canvasDoc("Plot map"), 0, 0, 1000, 1000, 1000]
  );
  await db.execute(
    "INSERT INTO sync_tombstones (id, entity_type, entity_id, title, deleted_at) VALUES (?, ?, ?, ?, ?)",
    ["tomb-1", "book", "book-gone", "Gone Book", 1000]
  );
  await db.execute(
    "INSERT INTO sync_state (entity_type, entity_id, local_checksum, remote_checksum, synced_at) VALUES (?, ?, ?, ?, ?)",
    ["book", "book-1", "local", "remote", 1000]
  );
}

const SNAPSHOT_TABLES = [
  "books",
  "chapters",
  "book_versions",
  "notes",
  "canvases",
  "sync_tombstones",
  "sync_state",
] as const;

async function snapshotLibrary(
  db: DatabaseAdapter
): Promise<Record<string, Record<string, unknown>[]>> {
  const snapshot: Record<string, Record<string, unknown>[]> = {};
  for (const table of SNAPSHOT_TABLES) {
    snapshot[table] = await db.select<Record<string, unknown>[]>(
      `SELECT * FROM ${table} ORDER BY rowid`
    );
  }
  return snapshot;
}

function bookInsert(id: string, title: string): string {
  return `INSERT INTO "books" ("id", "title", "author_name", "created_at", "updated_at") VALUES ('${id}', '${title}', 'Author', 1000, 1000);`;
}

describe("Backup restore is all-or-nothing", () => {
  let db: DatabaseAdapter;
  let adapter: ReturnType<typeof createMemoryBackupAdapter>;
  let service: InstanceType<typeof BackupService>;

  beforeEach(async () => {
    vi.stubGlobal("Worker", undefined);
    resetBackupQueueForTests();
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    mockExportDatabase.mockImplementation(() => db.exportData());
    adapter = createMemoryBackupAdapter();
    service = new BackupService(adapter);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("leaves every table untouched when the third restore INSERT fails", async () => {
    await seedLibrary(db);
    const before = await snapshotLibrary(db);

    const failing = new TextEncoder().encode(
      [
        "-- Maibuk Database Export (SQL Dump)",
        "",
        "-- Books",
        bookInsert("book-new-1", "First"),
        bookInsert("book-new-2", "Second"),
        bookInsert("book-new-1", "Duplicate"),
        "",
        "-- Canvases",
        "",
      ].join("\n")
    );
    const filename = "maibuk-backup-manual-2026-05-01T00-00-00.sql";
    await adapter.saveBackup(filename, failing);

    await expect(service.restoreBackup(filename)).rejects.toThrow(
      /^RESTORE_FAILED: Restore failed on statement 3\/\d+:/
    );

    const after = await snapshotLibrary(db);
    expect(after).toEqual(before);

    const safety = (await service.listBackups()).find((entry) => entry.trigger === "pre-restore");
    expect(safety).toBeDefined();
  });

  it("restores a valid Backup made from the seeded Library", async () => {
    await seedLibrary(db);
    const before = await snapshotLibrary(db);
    const filename = await service.createBackup("manual");

    await db.execute("DELETE FROM chapters");
    await db.execute("DELETE FROM book_versions");
    await db.execute("DELETE FROM books");
    await db.execute("DELETE FROM notes");
    await db.execute("DELETE FROM canvases");

    await service.restoreBackup(filename);

    const after = await snapshotLibrary(db);
    expect(after.books).toEqual(before.books);
    expect(after.chapters).toEqual(before.chapters);
    expect(after.notes).toEqual(before.notes);
    expect(after.canvases).toEqual(before.canvases);
  });
});

describe("Backup round trip", () => {
  const TABLES = ["books", "chapters", "notes", "canvases", ...PLUGIN_TABLES] as const;
  type Row = Record<string, string | number | null>;
  type Library = Record<(typeof TABLES)[number], Row[]>;

  const timeArb = fc.nat();

  function rowsArb(prefix: string, fields: Record<string, fc.Arbitrary<string | number | null>>) {
    return fc
      .array(fc.record({ ...fields, created_at: timeArb, updated_at: timeArb }), { maxLength: 3 })
      .map((rows): Row[] => rows.map((row, i) => ({ id: `${prefix}-${i}`, ...row })));
  }

  const libraryArb: fc.Arbitrary<Library> = fc
    .record({
      books: rowsArb("book", { title: sqlTextArb, author_name: sqlTextArb }),
      chapters: rowsArb("chapter", {
        title: sqlTextArb,
        content: fc.option(sqlTextArb),
        order: fc.nat(),
      }),
      notes: rowsArb("note", { title: sqlTextArb, content: sqlTextArb, order: fc.nat() }),
      canvases: rowsArb("canvas", {
        title: sqlTextArb,
        doc: sqlTextArb.map(canvasDoc),
        pinned: fc.constantFrom(0, 1),
        order: fc.nat(),
        content_updated_at: timeArb,
      }),
      plugin_storage: fc.uniqueArray(
        fc.record({
          plugin_id: sqlTextArb,
          key: sqlTextArb,
          value: sqlTextArb,
          updated_at: timeArb,
        }),
        { maxLength: 3, selector: (row) => JSON.stringify([row.plugin_id, row.key]) }
      ),
      plugin_data_versions: fc.uniqueArray(
        fc.record({ plugin_id: sqlTextArb, data_version: fc.nat(), updated_at: timeArb }),
        { maxLength: 3, selector: (row) => row.plugin_id }
      ),
    })
    .map((library) => ({
      ...library,
      chapters: library.books.length
        ? library.chapters.map((row, i) => ({
            ...row,
            book_id: library.books[i % library.books.length].id,
          }))
        : [],
    }))
    .filter((library) => TABLES.some((table) => library[table].length > 0));

  async function insertLibrary(db: DatabaseAdapter, library: Library): Promise<void> {
    for (const table of TABLES) {
      for (const row of library[table]) {
        const columns = Object.keys(row);
        await db.execute(
          `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
          Object.values(row)
        );
      }
    }
  }

  async function readRows(db: DatabaseAdapter): Promise<Record<string, unknown>> {
    const rows: Record<string, unknown> = {};
    for (const table of TABLES) {
      rows[table] = await db.select(`SELECT * FROM "${table}" ORDER BY 1, 2`);
    }
    return rows;
  }

  async function openLibrary(library: Library) {
    resetBackupQueueForTests();
    const db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    mockExportDatabase.mockImplementation(() => db.exportData());
    await insertLibrary(db, library);
    return { db, service: new BackupService(createMemoryBackupAdapter()) };
  }

  const DAMAGE = {
    books: "UPDATE books SET title = 'changed'",
    chapters: "UPDATE chapters SET content = 'changed'",
    notes: "UPDATE notes SET content = 'changed'",
    canvases: "UPDATE canvases SET title = 'changed'",
    plugin_storage: "UPDATE plugin_storage SET value = 'changed'",
    plugin_data_versions: "UPDATE plugin_data_versions SET data_version = -1",
  } as const;

  beforeEach(() => {
    vi.stubGlobal("Worker", undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gives back every row after any change or delete", async () => {
    await fc.assert(
      fc.property(
        libraryArb,
        fc.array(fc.boolean(), { minLength: TABLES.length, maxLength: TABLES.length }),
        async (library, deletes) => {
          const { db, service } = await openLibrary(library);
          const before = await readRows(db);
          const filename = await service.createBackup("manual");

          for (const [i, table] of TABLES.entries()) {
            await db.execute(deletes[i] ? `DELETE FROM "${table}"` : DAMAGE[table]);
          }
          await service.restoreBackup(filename);

          expect(await readRows(db)).toEqual(before);
        }
      ),
      { numRuns: 30 }
    );
  });

  it("restores text that contains a NUL character", async () => {
    const text = "a\0b'; -- é";
    const times = { created_at: 1, updated_at: 1 };
    const { db, service } = await openLibrary({
      books: [{ id: "b", title: text, author_name: text, ...times }],
      chapters: [{ id: "c", book_id: "b", title: text, content: text, order: 0, ...times }],
      notes: [{ id: "n", title: text, content: text, order: 0, ...times }],
      canvases: [{ id: "v", title: text, doc: canvasDoc(text), content_updated_at: 1, ...times }],
      plugin_storage: [{ plugin_id: "p", key: text, value: text, updated_at: 1 }],
      plugin_data_versions: [],
    });
    const before = await readRows(db);
    const filename = await service.createBackup("manual");
    await db.execute("DELETE FROM notes");

    await service.restoreBackup(filename);

    expect(await readRows(db)).toEqual(before);
    expect(await db.select("SELECT title, content FROM notes")).toEqual([
      { title: text, content: text },
    ]);
  });
});
