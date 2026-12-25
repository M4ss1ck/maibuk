import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackupAdapter, BackupEntry, DatabaseAdapter } from "@/lib/platform/types";
import { parseTriggerFromFilename } from "@/features/backup/utils";
import { createDeckEditor } from "@/features/presentations/deck-editor";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import {
  insertPresentation,
  pruneStoredImages,
  readPresentation,
  savePresentationDoc,
} from "@/features/presentations/write";
import { usePresentationStore } from "@/features/presentations/store";
import { slideNames } from "@/test/unit/features/presentations/support";
import { createTestDatabase } from "@/test/support/db-test-context";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const mockExportDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
  exportDatabase: mockExportDatabase,
}));

const { BackupService, resetBackupQueueForTests } = await import(
  "@/features/backup/backup-service"
);

function createMemoryBackupAdapter(): BackupAdapter & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  let counter = 0;
  const entries = new Map<string, BackupEntry>();
  const list = () =>
    [...entries.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    files,
    async saveBackup(filename, sql) {
      files.set(filename, sql);
      entries.set(filename, {
        filename,
        trigger: parseTriggerFromFilename(filename),
        createdAt: new Date(1_700_000_000_000 + counter++ * 1000),
        sizeBytes: sql.length,
        checksum: "test",
      });
    },
    async listBackups() {
      return list();
    },
    async listBackupsPage({ page, pageSize }) {
      const all = list();
      return {
        entries: all.slice((page - 1) * pageSize, page * pageSize),
        totalCount: all.length,
        totalSizeBytes: all.reduce((sum, entry) => sum + entry.sizeBytes, 0),
        page,
        pageSize,
      };
    },
    async readBackup(filename) {
      const sql = files.get(filename);
      if (!sql) throw new Error("Not found");
      return new TextDecoder().decode(sql);
    },
    async deleteBackup(filename) {
      files.delete(filename);
      entries.delete(filename);
    },
  };
}

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";

function pictureDoc() {
  const deck = createDeckEditor(
    createPresentationDoc("paper", "16:9", [createSlide("title", "paper", "16:9", slideNames)])
  );
  deck.design.dispatch({ type: "addPicture", src: PIXEL, width: 10, height: 10 });
  deck.setNotes(deck.getSnapshot().slideId, "it's; a 'note'\n-- not a comment");
  return deck.getSnapshot().doc;
}

describe("Presentation storage and Backup", () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    resetBackupQueueForTests();
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    mockExportDatabase.mockImplementation(() => db.exportData());
  });

  afterEach(async () => {
    await db.close();
  });

  const rows = <T>(sql: string) => db.select<T[]>(sql);
  const create = (bookId: string | null = null) =>
    insertPresentation({ title: "Talk", bookId, doc: pictureDoc() });
  const addBook = (id: string) =>
    db.execute(
      "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES (?, 'B', 'A', 1, 1)",
      [id]
    );

  it("keeps pictures out of the document an autosave rewrites", async () => {
    const id = await create();
    const [stored] = await rows<{ doc: string }>("SELECT doc FROM presentations");
    expect(stored.doc).not.toContain(PIXEL);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
    const read = await readPresentation(id);
    if (!read) throw new Error("missing");
    expect(Object.values(read.doc.slides[0].scene.images)).toEqual([PIXEL]);
    await savePresentationDoc(id, read.doc);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
  });

  it("drops unused pictures only when asked, so undo keeps them", async () => {
    const id = await create();
    const read = await readPresentation(id);
    if (!read) throw new Error("missing");
    const emptied = createPresentationDoc("paper", "16:9", [
      createSlide("blank", "paper", "16:9", slideNames),
    ]);
    await savePresentationDoc(id, emptied);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
    await pruneStoredImages(id, emptied);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(0);
  });

  it("creates, renames, attaches, duplicates and deletes through the store", async () => {
    const store = usePresentationStore.getState();
    const id = await store.createPresentation({ title: "One", bookId: null, doc: pictureDoc() });
    await store.renamePresentation(id, "Two");
    await store.attachBook(id, "book-1");
    await store.duplicatePresentation(id, "Copy");
    await store.setPinned(id, true);
    const listed = usePresentationStore.getState().presentations;
    expect(listed.map((entry) => [entry.title, entry.bookId])).toEqual([
      ["Two", "book-1"],
      ["Copy", "book-1"],
    ]);
    expect(Object.values(listed[0].cover?.images ?? {})).toEqual([PIXEL]);
    await store.deletePresentation(id);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
  });

  it("detaches and keeps a Presentation when its Book is deleted", async () => {
    await addBook("book-1");
    const id = await create("book-1");
    const { deleteBookRow } = await import("@/features/books/write");
    await deleteBookRow("book-1", "author" as never);
    expect((await readPresentation(id))?.bookId).toBeNull();
  });

  it("restores Presentations, their pictures and Speaker Notes exactly", async () => {
    const service = new BackupService(createMemoryBackupAdapter());
    const id = await create();
    const before = await readPresentation(id);
    const filename = await service.createBackup("manual");
    await db.execute("DELETE FROM presentations");
    await db.execute("DELETE FROM presentation_images");

    await service.restoreBackup(filename);

    expect(await readPresentation(id)).toEqual(before);
  });

  it("replaces later Presentations with the backed up set, even an empty one", async () => {
    const adapter = createMemoryBackupAdapter();
    const service = new BackupService(adapter);
    await addBook("book-1");
    const filename = await service.createBackup("manual");
    await create();

    await service.restoreBackup(filename);

    expect(await rows("SELECT id FROM presentations")).toHaveLength(0);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(0);
  });

  it("keeps Presentations when the backup predates them", async () => {
    const adapter = createMemoryBackupAdapter();
    const service = new BackupService(adapter);
    await create();
    await adapter.saveBackup(
      "maibuk-manual-old.sql",
      new TextEncoder().encode(
        "-- Books\nINSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b', 'B', 'A', 1, 1);\n"
      )
    );

    await service.restoreBackup("maibuk-manual-old.sql");

    expect(await rows("SELECT id FROM presentations")).toHaveLength(1);
    expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
  });

  it("restores a document from a newer app verbatim", async () => {
    const service = new BackupService(createMemoryBackupAdapter());
    const id = await create();
    await db.execute("UPDATE presentations SET doc = ? WHERE id = ?", ['{"schemaVersion":99}', id]);
    const filename = await service.createBackup("manual");
    await db.execute("DELETE FROM presentations");

    await service.restoreBackup(filename);

    expect(await rows("SELECT doc FROM presentations")).toEqual([{ doc: '{"schemaVersion":99}' }]);
  });

  it("keeps the current Presentations when a restore fails part way", async () => {
    const adapter = createMemoryBackupAdapter();
    const service = new BackupService(adapter);
    const id = await create();
    const row =
      "INSERT INTO presentations (id, title, book_id, doc, pinned, created_at, updated_at) VALUES ('p', 'P', NULL, '{}', 0, 1, 1);";
    await adapter.saveBackup(
      "maibuk-manual-bad.sql",
      new TextEncoder().encode(`-- Presentations\n${row}\n${row}\n`)
    );

    await expect(service.restoreBackup("maibuk-manual-bad.sql")).rejects.toThrow();

    expect(await rows("SELECT id FROM presentations")).toEqual([{ id }]);
  });
});
