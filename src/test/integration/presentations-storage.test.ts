import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createDeckEditor } from "@/features/presentations/deck-editor";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import {
  insertPresentation,
  readPresentation,
  savePresentationDoc,
  savePresentationEdit,
} from "@/features/presentations/write";
import { usePresentationStore } from "@/features/presentations/store";
import { MAX_EFFECT_MS } from "@/features/presentations/effects/catalogue";
import * as librarySwitch from "@/features/tutorial/library-switch";
import { mediaLayer, slideNames } from "@/test/unit/features/presentations/support";
import { createTestDatabase } from "@/test/support/db-test-context";
import { createMemoryBackupAdapter } from "@/test/support/memory-backups";
import { BlobReader, MemoryMediaFiles } from "@/test/support/memory-media-files";
import { resetMediaFilesForTests } from "@/features/media-files/media-files";
import { migratePresentationPictures, removeUnusedMediaFiles } from "@/features/media-files/upkeep";
import { loadLibraryFile, packLibraryFile } from "@/features/backup/library-file";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const mockExportDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
  exportDatabase: mockExportDatabase,
}));

let media: MemoryMediaFiles;
let current: DatabaseAdapter;

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  createMediaFiles: async () => media,
  createDatabase: async () =>
    new Proxy({} as DatabaseAdapter, {
      get: (_, name: keyof DatabaseAdapter) => current[name]?.bind(current),
    }),
}));

const { BackupService, resetBackupQueueForTests } = await import(
  "@/features/backup/backup-service"
);

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";

function pictureDoc() {
  const deck = createDeckEditor(
    createPresentationDoc("paper", "16:9", [createSlide("title", "paper", "16:9", slideNames)])
  );
  deck.design.dispatch({ type: "addPicture", src: PIXEL, width: 10, height: 10 });
  deck.setNotes(deck.getSnapshot().slideId, "it's; a 'note'\n-- not a comment");
  return deck.getSnapshot().doc;
}

const mediaIdOf = (found: unknown[]) => (found[0] as { id: string }).id;

describe("Presentation storage and Backup", () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    resetBackupQueueForTests();
    media = new MemoryMediaFiles();
    resetMediaFilesForTests();
    db = await createTestDatabase();
    current = db;
    vi.stubGlobal("FileReader", BlobReader);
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
    expect(media.files.size).toBe(1);
    const read = await readPresentation(id);
    if (!read) throw new Error("missing");
    expect(Object.values(read.doc.slides[0].scene.images)).toEqual([PIXEL]);
    await savePresentationDoc(id, read.doc);
    expect(media.saved).toHaveLength(1);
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
    expect(media.files.size).toBe(1);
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

  const newSession = () => resetMediaFilesForTests();
  const mediaId = () => [...media.files.keys()][0];

  async function embedPicture(): Promise<string> {
    const id = await create();
    const picture = mediaId();
    media.files.clear();
    newSession();
    await db.execute(
      "INSERT INTO presentation_images (presentation_id, id, data) VALUES (?, ?, ?)",
      [id, picture, PIXEL]
    );
    return id;
  }

  const shownPictures = async (id: string) =>
    Object.values((await readPresentation(id))?.doc.slides[0].scene.images ?? {});

  describe("moving pictures of an older Library", () => {
    it("keeps a picture in the Library when its file cannot be written", async () => {
      const id = await embedPicture();
      media.failSaves = true;
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await migratePresentationPictures();

      expect(warn).toHaveBeenCalledOnce();
      expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
      expect(await shownPictures(id)).toEqual([PIXEL]);
      warn.mockRestore();
    });

    it("still saves edits while a picture cannot leave the Library", async () => {
      const id = await embedPicture();
      media.failSaves = true;
      const read = await readPresentation(id);
      if (!read) throw new Error("missing");
      const deck = createDeckEditor(read.doc);
      deck.setNotes(deck.getSnapshot().slideId, "typo fixed");

      await savePresentationDoc(id, deck.getSnapshot().doc);

      expect((await readPresentation(id))?.doc.slides[0].notes).toBe("typo fixed");
      expect(await shownPictures(id)).toEqual([PIXEL]);
    });

    it("leaves the pictures and files alone while the Tutorial runs", async () => {
      await embedPicture();
      const active = vi.spyOn(librarySwitch, "isTutorialLibraryActive").mockReturnValue(true);
      media.files.set(mediaId(), new Blob(["unused"]));
      const before = media.files.size;

      await migratePresentationPictures();
      await removeUnusedMediaFiles(createMemoryBackupAdapter());

      expect(await rows("SELECT id FROM presentation_images")).toHaveLength(1);
      expect(media.files.size).toBe(before);
      active.mockRestore();
    });

    it("moves each picture once and shows it as before", async () => {
      const id = await embedPicture();
      await migratePresentationPictures();
      await migratePresentationPictures();
      expect(media.saved).toHaveLength(2);
      expect(await rows("SELECT id FROM presentation_images")).toHaveLength(0);
      expect(await shownPictures(id)).toEqual([PIXEL]);
    });

    it("keeps two different pictures that share an id", async () => {
      const id = await embedPicture();
      media.files.set(mediaIdOf(await rows("SELECT id FROM presentation_images")), new Blob(["x"]));
      await migratePresentationPictures();
      expect(media.files.size).toBe(2);
      expect(await shownPictures(id)).toEqual([PIXEL]);
    });

    it("moves the pictures of a restored older Backup", async () => {
      const id = await embedPicture();
      const service = new BackupService(createMemoryBackupAdapter());
      const filename = await service.createBackup("manual");
      await migratePresentationPictures();
      media.files.clear();
      newSession();
      await service.restoreBackup(filename);
      expect(await shownPictures(id)).toEqual([PIXEL]);
      await migratePresentationPictures();
      expect(await shownPictures(id)).toEqual([PIXEL]);
      expect(await rows("SELECT id FROM presentation_images")).toHaveLength(0);
    });
  });

  describe("removing unused Media Files", () => {
    it("keeps a file that only a Backup uses, until that Backup is deleted", async () => {
      const adapter = createMemoryBackupAdapter();
      const service = new BackupService(adapter);
      const id = await create();
      const first = await service.createBackup("manual");
      await usePresentationStore.getState().deletePresentation(id);
      await addBook("b");
      await service.createBackup("daily");
      newSession();
      await removeUnusedMediaFiles(adapter);
      expect(media.files.size).toBe(1);

      await service.deleteBackup(first);
      await removeUnusedMediaFiles(adapter);
      expect(media.files.size).toBe(0);
    });

    it("keeps a file used by a Backup in the folder used before", async () => {
      const service = new BackupService(createMemoryBackupAdapter("old"));
      const id = await create();
      await service.createBackup("manual");
      await usePresentationStore.getState().deletePresentation(id);
      newSession();
      await removeUnusedMediaFiles(createMemoryBackupAdapter("new"));
      expect(media.files.size).toBe(1);
    });

    it("reads a Backup it has no record of", async () => {
      const adapter = createMemoryBackupAdapter();
      const id = await create();
      await new BackupService(adapter).createBackup("manual");
      await db.execute("DELETE FROM backup_media_refs");
      await usePresentationStore.getState().deletePresentation(id);
      newSession();
      await removeUnusedMediaFiles(adapter);
      expect(media.files.size).toBe(1);
    });

    it("removes nothing when a Backup cannot be read", async () => {
      const adapter = createMemoryBackupAdapter();
      const id = await create();
      await new BackupService(adapter).createBackup("manual");
      await db.execute("DELETE FROM backup_media_refs");
      await usePresentationStore.getState().deletePresentation(id);
      newSession();
      adapter.readBackup = () => Promise.reject(new Error("corrupt"));
      await expect(removeUnusedMediaFiles(adapter)).rejects.toThrow("corrupt");
      expect(media.files.size).toBe(1);
    });

    it("keeps a file of a Presentation from a newer app and one added in this session", async () => {
      const id = await create();
      const used = mediaId();
      await db.execute("UPDATE presentations SET doc = ? WHERE id = ?", [
        JSON.stringify({ schemaVersion: 99, somewhere: used }),
        id,
      ]);
      newSession();
      await removeUnusedMediaFiles(createMemoryBackupAdapter());
      expect([...media.files.keys()]).toEqual([used]);

      await db.execute("DELETE FROM presentations");
      await create();
      await db.execute("DELETE FROM presentations");
      await removeUnusedMediaFiles(createMemoryBackupAdapter());
      expect(media.files.size).toBe(1);
      expect(media.files.has(used)).toBe(false);
    });
  });

  describe("a Database File", () => {
    it("carries its media to another computer", async () => {
      const id = await create();
      const file = await packLibraryFile(await db.exportData());
      await db.execute("DELETE FROM presentations");
      media = new MemoryMediaFiles();
      newSession();

      await loadLibraryFile(file);

      expect(await shownPictures(id)).toEqual([PIXEL]);
    });

    it("loads nothing when its media cannot be stored", async () => {
      await create();
      const file = await packLibraryFile(await db.exportData());
      await db.execute("DELETE FROM presentations");
      media = new MemoryMediaFiles();
      media.failSaves = true;
      newSession();
      await expect(loadLibraryFile(file)).rejects.toThrow("disk full");
      expect(await rows("SELECT id FROM presentations")).toHaveLength(0);
    });

    it("still loads the plain SQL of an older version", async () => {
      const id = await create();
      const sql = await db.exportData();
      await db.execute("DELETE FROM presentations");
      await loadLibraryFile(sql);
      expect(await shownPictures(id)).toEqual([PIXEL]);
    });
  });

  it("restores a Presentation whose file is gone, without its picture", async () => {
    const service = new BackupService(createMemoryBackupAdapter());
    const id = await create();
    const filename = await service.createBackup("manual");
    media.files.clear();
    newSession();
    await service.restoreBackup(filename);
    expect(await shownPictures(id)).toEqual([]);
    expect((await readPresentation(id))?.doc.slides[0].scene.layers.at(-1)).toMatchObject({
      kind: "picture",
    });
  });

  describe("documents of other versions", () => {
    const store = (id: string, doc: unknown) =>
      db.execute("UPDATE presentations SET doc = ? WHERE id = ?", [JSON.stringify(doc), id]);

    it("opens a version 1 document with its transition and Builds", async () => {
      const id = await create();
      const [{ doc }] = await rows<{ doc: string }>("SELECT doc FROM presentations");
      const old = JSON.parse(doc);
      const layerId = old.slides[0].scene.layers[0].id;
      old.schemaVersion = 1;
      old.slides[0].transition = "push";
      old.slides[0].builds = [{ layerId, effect: "fade", byItem: true }];
      await store(id, old);

      const read = await readPresentation(id);

      expect(read?.readOnly).toBe(false);
      expect(read?.doc.slides[0].transition).toMatchObject({ effect: "push" });
      expect(read?.doc.slides[0].builds).toEqual([
        expect.objectContaining({ layerId, phase: "entrance", byItem: true }),
      ]);
    });

    it("opens a newer document read-only and never saves over it", async () => {
      const id = await create();
      const [{ doc }] = await rows<{ doc: string }>("SELECT doc FROM presentations");
      const newer = JSON.parse(doc);
      newer.schemaVersion = 99;
      newer.slides[0].transition = { effect: "hologram" };
      newer.slides[0].scene.layers.push({ kind: "hologram", id: "h" });
      await store(id, newer);

      const read = await readPresentation(id);
      if (!read) throw new Error("missing");
      expect(read.readOnly).toBe(true);
      expect(read.doc.slides[0].scene.layers.some((layer) => layer.id === "h")).toBe(false);
      await expect(savePresentationDoc(id, read.doc)).rejects.toThrow("newer");
      expect(
        JSON.parse((await rows<{ doc: string }>("SELECT doc FROM presentations"))[0].doc)
      ).toEqual(newer);
    });

    it("keeps the last edits in a copy when a newer document arrived meanwhile", async () => {
      const id = await create();
      const read = await readPresentation(id);
      if (!read) throw new Error("missing");
      const newer = { ...JSON.parse(read.stored), schemaVersion: 99 };
      await store(id, newer);

      const saved = await savePresentationEdit(
        id,
        read.doc,
        read.stored,
        (title) => `${title} copy`
      );

      expect(saved.copied).toBe(true);
      expect(
        (await rows<{ title: string }>("SELECT title FROM presentations ORDER BY title")).map(
          ({ title }) => title
        )
      ).toEqual(["Talk", "Talk copy"]);
      const [kept] = await db.select<{ doc: string }[]>(
        "SELECT doc FROM presentations WHERE id = ?",
        [id]
      );
      expect(JSON.parse(kept.doc)).toEqual(newer);
    });

    it("replaces Effect settings and volumes this version cannot play", async () => {
      const id = await create();
      const [{ doc }] = await rows<{ doc: string }>("SELECT doc FROM presentations");
      const odd = JSON.parse(doc);
      odd.slides[0].transition = {
        effect: "shatter",
        duration: 1e9,
        easing: "elastic",
        direction: "inward",
        intensity: "strong",
        extras: { pieces: 100000 },
      };
      odd.slides[0].scene.layers.push({ ...mediaLayer("clip"), volume: 7 });
      await store(id, odd);

      const [slide] = (await readPresentation(id))?.doc.slides ?? [];

      expect(slide.transition).toEqual({
        effect: "shatter",
        duration: MAX_EFFECT_MS,
        easing: "easeIn",
        direction: "down",
        intensity: 1,
        extras: { pieces: 24 },
      });
      expect(slide.scene.layers.at(-1)).toMatchObject({ volume: 1 });
    });
  });
});
