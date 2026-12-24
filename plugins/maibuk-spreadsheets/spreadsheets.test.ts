import { describe, expect, it } from "vitest";
import {
  CHUNK_BYTES,
  DATA_VERSION,
  INDEX_KEY,
  MAX_NAME_LENGTH,
  createSpreadsheetStore,
  documentKey,
  migrateData,
  type SpreadsheetStorage,
} from "./spreadsheets";

function memory() {
  const data = new Map<string, unknown>();
  let writesLeft = Number.POSITIVE_INFINITY;
  function write(): void {
    if (writesLeft <= 0) throw new Error("crash");
    writesLeft -= 1;
  }
  const storage: SpreadsheetStorage = {
    get: async ({ key }) => structuredClone(data.get(key) ?? null),
    async set({ key, value }) {
      write();
      data.set(key, structuredClone(value));
      return null;
    },
    async delete({ key }) {
      write();
      data.delete(key);
      return null;
    },
    keys: async () => [...data.keys()],
  };
  return {
    data,
    storage,
    crashAfter(count: number) {
      writesLeft = count;
    },
    recover() {
      writesLeft = Number.POSITIVE_INFINITY;
    },
  };
}

function bytesOf(length: number, seed: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * 31 + seed) % 256);
}

async function loaded(store: ReturnType<typeof createSpreadsheetStore>, id: string) {
  const result = await store.load(id);
  if (result.status !== "ok") throw new Error(result.status);
  return result.doc;
}

function chunkKeys(data: Map<string, unknown>, id: string): string[] {
  return [...data.keys()].filter((key) => key.startsWith(`${documentKey(id)}:`));
}

describe("Spreadsheet store", () => {
  it("creates an empty Spreadsheet and lists the newest first", async () => {
    const { storage } = memory();
    let clock = 0;
    const store = createSpreadsheetStore(storage, { now: () => ++clock });

    const first = await store.create("  Stats  ");
    const second = await store.create("x".repeat(MAX_NAME_LENGTH + 5));

    expect((await store.list()).map((row) => row.id)).toEqual([second.id, first.id]);
    expect(second.title).toHaveLength(MAX_NAME_LENGTH);
    expect(await loaded(store, first.id)).toEqual({
      id: first.id,
      title: "Stats",
      bytes: null,
      charts: [],
    });
    await expect(store.create("   ")).rejects.toThrow("empty-name");
  });

  it("round-trips a multi-chunk document byte for byte", async () => {
    const { storage, data } = memory();
    const store = createSpreadsheetStore(storage);
    const { id } = await store.create("Big");
    const bytes = bytesOf(CHUNK_BYTES * 2 + 7, 3);

    await store.save(id, { bytes, charts: [{ kind: "line" }] });

    const doc = await loaded(store, id);
    expect(doc.charts).toEqual([{ kind: "line" }]);
    expect(Buffer.from(doc.bytes ?? []).equals(Buffer.from(bytes))).toBe(true);
    const keys = chunkKeys(data, id);
    expect(keys).toHaveLength(3);
    for (const key of keys) {
      expect((data.get(key) as string).length).toBeLessThanOrEqual(2_000_000);
    }
  });

  it("loads the old or the new document after a crash at any step of a save", async () => {
    const before = bytesOf(10, 1);
    const after = bytesOf(13, 2);
    // 4 chunk writes, the envelope, 3 old chunk deletes, the index: 9 writes, then none.
    for (let step = 0; step <= 9; step++) {
      const host = memory();
      const store = createSpreadsheetStore(host.storage, { chunkBytes: 4 });
      const { id } = await store.create("Crash");
      await store.save(id, { bytes: before, charts: ["old"] });

      host.crashAfter(step);
      await store.save(id, { bytes: after, charts: ["new"] }).catch(() => {});
      host.recover();

      const doc = await loaded(createSpreadsheetStore(host.storage), id);
      const isNew = doc.charts[0] === "new";
      expect(doc.bytes, `step ${step}`).toEqual(isNew ? after : before);

      await createSpreadsheetStore(host.storage, { chunkBytes: 4 }).save(id, {
        bytes: after,
        charts: ["new"],
      });
      expect(chunkKeys(host.data, id), `step ${step}`).toHaveLength(4);
    }
  });

  it("duplicates into an independent Spreadsheet", async () => {
    const { storage } = memory();
    const store = createSpreadsheetStore(storage);
    const { id } = await store.create("One");
    await store.save(id, { bytes: bytesOf(5, 1), charts: ["a"] });

    const copy = await store.duplicate(id, "One (copy)");
    await store.save(id, { bytes: bytesOf(6, 2), charts: ["b"] });

    expect(await loaded(store, copy.id)).toEqual({
      id: copy.id,
      title: "One (copy)",
      bytes: bytesOf(5, 1),
      charts: ["a"],
    });
    await store.remove(id);
    expect((await loaded(store, copy.id)).bytes).toEqual(bytesOf(5, 1));
  });

  it("ends with the later of two overlapping saves", async () => {
    const { storage, data } = memory();
    const store = createSpreadsheetStore(storage, { chunkBytes: 4 });
    const { id } = await store.create("Race");

    await Promise.all([
      store.save(id, { bytes: bytesOf(20, 1), charts: [] }),
      store.save(id, { bytes: bytesOf(7, 2), charts: [] }),
    ]);

    expect((await loaded(store, id)).bytes).toEqual(bytesOf(7, 2));
    expect(chunkKeys(data, id)).toHaveLength(2);
  });

  it("keeps unknown envelope fields and ext keys through save, rename, and duplicate", async () => {
    const { storage, data } = memory();
    const store = createSpreadsheetStore(storage);
    const { id } = await store.create("Future");
    const envelope = data.get(documentKey(id)) as { ext: object };
    data.set(documentKey(id), { ...envelope, future: 1, ext: { ...envelope.ext, other: [2] } });

    await store.save(id, { bytes: bytesOf(3, 1), charts: [] });
    await store.rename(id, "Renamed");
    const copy = await store.duplicate(id, "Copy");

    for (const key of [documentKey(id), documentKey(copy.id)]) {
      expect(data.get(key)).toMatchObject({ future: 1, ext: { other: [2] } });
    }
  });

  it("removes a Spreadsheet with all its chunks", async () => {
    const { storage, data } = memory();
    const store = createSpreadsheetStore(storage, { chunkBytes: 4 });
    const { id } = await store.create("Gone");
    await store.save(id, { bytes: bytesOf(9, 1), charts: [] });

    await store.remove(id);

    expect([...data.keys()]).toEqual([INDEX_KEY]);
    expect(await store.load(id)).toEqual({ status: "missing" });
  });

  it.each([
    [
      "a missing chunk",
      (data: Map<string, unknown>, id: string) => {
        data.delete(chunkKeys(data, id)[0]);
      },
    ],
    [
      "a malformed envelope",
      (data: Map<string, unknown>, id: string) => {
        data.set(documentKey(id), { id, title: 3 });
      },
    ],
    [
      "a chunk that is not base64",
      (data: Map<string, unknown>, id: string) => {
        data.set(chunkKeys(data, id)[0], "@@@");
      },
    ],
  ])("reports %s as damaged and never overwrites it", async (_name, damage) => {
    const { storage, data } = memory();
    const store = createSpreadsheetStore(storage, { chunkBytes: 4 });
    const { id } = await store.create("Broken");
    await store.save(id, { bytes: bytesOf(9, 1), charts: [] });
    damage(data, id);
    const snapshot = structuredClone([...data]);

    expect(await store.load(id)).toEqual({ status: "damaged" });
    await expect(store.save(id, { bytes: bytesOf(2, 2), charts: [] })).rejects.toThrow("damaged");
    expect([...data]).toEqual(snapshot);
  });

  it("refuses to save a Spreadsheet that does not exist", async () => {
    const store = createSpreadsheetStore(memory().storage);
    await expect(store.save("nope", { bytes: bytesOf(1, 1), charts: [] })).rejects.toThrow(
      "not-found"
    );
  });

  it("refuses to replace an index it cannot read", async () => {
    const { storage, data } = memory();
    data.set(INDEX_KEY, { broken: true });
    const store = createSpreadsheetStore(storage);

    await expect(store.list()).rejects.toThrow("damaged");
    await expect(store.create("New")).rejects.toThrow("damaged");
    expect(data.get(INDEX_KEY)).toEqual({ broken: true });
  });

  it("migrates only from its own data version", async () => {
    await expect(migrateData(memory().storage, DATA_VERSION)).resolves.toBeUndefined();
    await expect(migrateData(memory().storage, 0)).rejects.toThrow("version 0");
  });
});
