// @vitest-environment jsdom

import { createPluginClient } from "@/plugin-sdk";
import { createTestHost } from "@/features/plugins/test-kit";
import { describe, expect, it } from "vitest";
import { FILE_READ_MAX_BYTES } from "@/plugin-sdk";
import {
  CollectionError,
  createShelfService,
  type ReaderClient,
  readGrantRange,
  releaseGrant,
} from "./library";
import {
  COLLECTIONS_KEY,
  DEFAULT_SHELF_VIEW,
  SHELF_KEY,
  SHELF_VIEW_KEY,
  bookmarksKey,
  fingerprint,
  highlightsKey,
  positionKey,
  textOverrideKey,
  type ShelfEntry,
  type ShelfViewSettings,
} from "./shelf";
import { pdfBytes, readerManifest, shelfEntry } from "./test-support";

function setup() {
  const storage = new Map<string, unknown>();
  const host = createTestHost({ manifest: readerManifest(), storage });
  const client = createPluginClient(host.port);
  return {
    host,
    storage,
    client,
    library: createShelfService(client),
  };
}

function fakeStorage(map: Map<string, unknown>) {
  return {
    get: async ({ key }: { key: string }) => map.get(key) ?? null,
    set: async ({ key, value }: { key: string; value: unknown }) => {
      map.set(key, value);
      return null;
    },
    delete: async ({ key }: { key: string }) => {
      map.delete(key);
      return null;
    },
    keys: async () => [...map.keys()],
  };
}

function failingDeleteStorage(
  map: Map<string, unknown>,
  failing: ReadonlyMap<string, string>,
  attempts: string[]
) {
  return {
    get: async ({ key }: { key: string }) => map.get(key) ?? null,
    set: async ({ key, value }: { key: string; value: unknown }) => {
      map.set(key, value);
      return null;
    },
    delete: async ({ key }: { key: string }) => {
      attempts.push(key);
      const message = failing.get(key);
      if (message !== undefined) throw new Error(message);
      map.delete(key);
      return null;
    },
  };
}

function documentKeys(id: string): string[] {
  return [positionKey(id), bookmarksKey(id), highlightsKey(id), textOverrideKey(id)];
}

describe("releaseGrant()", () => {
  const clientReleasing = (release: (input: { grant: string }) => Promise<null>) =>
    ({ files: { release } }) as unknown as ReaderClient;

  it("ignores a grant the host reports as already gone", async () => {
    const client = clientReleasing(async () => {
      throw Object.assign(new Error("gone"), { code: "file-missing" });
    });
    await expect(releaseGrant(client, "g1")).resolves.toBeUndefined();
  });

  it("rethrows a release failure with any other code", async () => {
    const failure = Object.assign(new Error("denied"), { code: "permission-denied" });
    const client = clientReleasing(async () => {
      throw failure;
    });
    await expect(releaseGrant(client, "g1")).rejects.toBe(failure);
  });

  it("rethrows a release failure that carries no code", async () => {
    const failure = new Error("storage is down");
    const client = clientReleasing(async () => {
      throw failure;
    });
    await expect(releaseGrant(client, "g1")).rejects.toBe(failure);
  });
});

describe("openFileFlow()", () => {
  it("adds a picked PDF once, titled after its file name", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("a PDF") });
      const entry = await library.openFileFlow();
      expect(entry).not.toBeNull();
      expect(entry).toMatchObject({
        title: "Dune",
        format: "pdf",
        state: "ok",
        author: "",
        progress: null,
      });
      const shelf = storage.get(SHELF_KEY) as ShelfEntry[];
      expect(shelf).toHaveLength(1);
      expect(shelf[0].grant).toBe(entry?.grant);
      expect(shelf[0].fingerprint).toMatch(/^\d+:[0-9a-f]{64}$/);
    } finally {
      await host.stop();
    }
  });

  it("returns null when the author cancels the picker and writes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick(null);
      await expect(library.openFileFlow()).resolves.toBeNull();
      expect(storage.has(SHELF_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("finds the same Document again instead of adding a duplicate", async () => {
    const { host, storage, library } = setup();
    try {
      const bytes = pdfBytes("same file");
      host.files.queuePick({ name: "Dune.pdf", bytes });
      const first = await library.openFileFlow();
      host.files.queuePick({ name: "Dune.pdf", bytes });
      const second = await library.openFileFlow();
      expect(second?.id).toBe(first?.id);
      expect(second?.fingerprint).toBe(first?.fingerprint);
      expect(storage.get(SHELF_KEY)).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("reads the first and last 64 KB in two calls", async () => {
    const map = new Map<string, unknown>();
    const reads: Array<{ offset: number; length: number }> = [];
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "g1", name: "Big.epub", size: 200_000 }),
        read: async ({ offset, length }: { offset: number; length: number }) => {
          reads.push({ offset, length });
          return new ArrayBuffer(0);
        },
        stat: async () => ({ name: "Big.epub", size: 200_000, modified: 0 }),
        requestAccess: async () => true,
        release: async () => null,
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    const entry = await library.openFileFlow();
    expect(entry?.format).toBe("epub");
    expect(reads).toEqual([
      { offset: 0, length: 65_536 },
      { offset: 134_464, length: 65_536 },
    ]);
  });

  it("adds a zero-byte file without asking the host for a zero-length read", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick({ name: "Empty.pdf", bytes: new Uint8Array(0) });
      const entry = await library.openFileFlow();
      expect(entry).toMatchObject({ title: "Empty", format: "pdf", state: "ok" });
      expect(storage.get(SHELF_KEY)).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("issues no reads for a zero-byte file and fingerprints empty head and tail", async () => {
    const map = new Map<string, unknown>();
    const reads: Array<{ offset: number; length: number }> = [];
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "g1", name: "Empty.pdf", size: 0 }),
        read: async ({ offset, length }: { offset: number; length: number }) => {
          reads.push({ offset, length });
          return new ArrayBuffer(0);
        },
        stat: async () => ({ name: "Empty.pdf", size: 0, modified: 0 }),
        requestAccess: async () => true,
        release: async () => null,
        list: async () => [],
      },
    } as unknown as ReaderClient;

    const entry = await createShelfService(client).openFileFlow();

    expect(reads).toEqual([]);
    expect(entry?.fingerprint).toBe(await fingerprint(0, new Uint8Array(0), new Uint8Array(0)));
  });

  it("releases the picked grant when the format is unknown", async () => {
    const released: string[] = [];
    const map = new Map<string, unknown>();
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "g1", name: "notes.txt", size: 0 }),
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "notes.txt", size: 0, modified: 0 }),
        requestAccess: async () => true,
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    await expect(library.openFileFlow()).rejects.toThrow();
    expect(released).toEqual(["g1"]);
  });

  it("releases the old grant when upsert matches an existing entry with a differing grant", async () => {
    const released: string[] = [];
    const size = 0;
    const empty = new Uint8Array(0);
    const print = await fingerprint(size, empty, empty);
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "old-grant", fingerprint: print })]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "new-grant", name: "Dune.pdf", size }),
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "Dune.pdf", size, modified: 0 }),
        requestAccess: async () => true,
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    const entry = await library.openFileFlow();
    expect(entry?.grant).toBe("new-grant");
    expect(released).toEqual(["old-grant"]);
  });
});

describe("shelveGrant()", () => {
  it("adds a picked or dropped file to the Shelf as a Document", async () => {
    const { host, storage, client, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("a dropped PDF") });
      const picked = await client.files.pick({ extensions: ["pdf"] });
      if (picked === null) throw new Error("no File Grant to shelve");
      const entry = await library.shelveGrant(picked);
      expect(entry).toMatchObject({
        grant: picked.grant,
        title: "Dune",
        format: "pdf",
        state: "ok",
      });
      const shelf = storage.get(SHELF_KEY) as ShelfEntry[];
      expect(shelf).toHaveLength(1);
      expect(shelf[0].grant).toBe(picked.grant);
      await expect(host.files.grants()).resolves.toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("stamps addedAt with the same moment as lastReadAt, the import", async () => {
    const { host, storage, client, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("an imported PDF") });
      const picked = await client.files.pick({ extensions: ["pdf"] });
      if (picked === null) throw new Error("no File Grant to shelve");
      const entry = await library.shelveGrant(picked);
      expect(entry.addedAt).toBe(entry.lastReadAt);
      const shelf = storage.get(SHELF_KEY) as ShelfEntry[];
      expect(shelf[0].addedAt).toBe(shelf[0].lastReadAt);
    } finally {
      await host.stop();
    }
  });

  it("releases the grant and throws for a file Reader cannot open", async () => {
    const { host, storage, client, library } = setup();
    try {
      host.files.queuePick({
        name: "notes.docx",
        bytes: new TextEncoder().encode("notes, not a book"),
      });
      const picked = await client.files.pick({ extensions: ["pdf"] });
      if (picked === null) throw new Error("no File Grant to shelve");
      await expect(library.shelveGrant(picked)).rejects.toThrow();
      await expect(host.files.grants()).resolves.toEqual([]);
      expect(storage.has(SHELF_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("releases the grant and throws when the file's bytes cannot be read", async () => {
    const { host, storage, client, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes() });
      const picked = await client.files.pick({ extensions: ["pdf"] });
      if (picked === null) throw new Error("no File Grant to shelve");
      host.files.setMissing(picked.grant);
      await expect(library.shelveGrant(picked)).rejects.toThrow();
      await expect(host.files.grants()).resolves.toEqual([]);
      expect(storage.has(SHELF_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("throws without writing over a Shelf it could not read", async () => {
    const kept = shelfEntry({ id: "doc-kept", grant: "grant-kept" });
    let shelfReadable = true;
    const shelfWrites: unknown[] = [];
    class FlakyShelfStorage extends Map<string, unknown> {
      get(key: string): unknown {
        if (key === SHELF_KEY && !shelfReadable) throw new Error("storage is down");
        return super.get(key);
      }
      set(key: string, value: unknown): this {
        if (key === SHELF_KEY) shelfWrites.push(value);
        return super.set(key, value);
      }
    }
    const storage = new FlakyShelfStorage([[SHELF_KEY, [kept]]]);
    shelfWrites.length = 0;
    const host = createTestHost({ manifest: readerManifest(), storage });
    const client = createPluginClient(host.port);
    const library = createShelfService(client);
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("a dropped PDF") });
      const picked = await client.files.pick({ extensions: ["pdf"] });
      if (picked === null) throw new Error("no File Grant to shelve");
      shelfReadable = false;
      await expect(library.shelveGrant(picked)).rejects.toThrow();
      expect(shelfWrites).toEqual([]);
      shelfReadable = true;
      expect(storage.get(SHELF_KEY)).toEqual([kept]);
      await expect(host.files.grants()).resolves.toHaveLength(1);
    } finally {
      await host.stop();
    }
  });
});

describe("refreshStates()", () => {
  it("marks a Document whose file is gone as missing", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes() });
      const entry = await library.openFileFlow();
      host.files.setMissing(entry?.grant as string);
      const shelf = await library.refreshStates();
      expect(shelf[0]).toMatchObject({ id: entry?.id, state: "missing" });
      expect((storage.get(SHELF_KEY) as ShelfEntry[])[0].state).toBe("missing");
    } finally {
      await host.stop();
    }
  });

  it("marks a Document the browser must ask about again as needs-permission", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "g1" })]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => null,
        read: async () => new ArrayBuffer(0),
        stat: async () => {
          throw Object.assign(new Error("ask again"), { code: "file-needs-permission" });
        },
        requestAccess: async () => true,
        release: async () => null,
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const shelf = await createShelfService(client).refreshStates();
    expect(shelf[0].state).toBe("needs-permission");
  });

  it("marks an unexpected read failure as unreadable", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "g1" })]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => null,
        read: async () => new ArrayBuffer(0),
        stat: async () => {
          throw new Error("corrupt");
        },
        requestAccess: async () => true,
        release: async () => null,
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const shelf = await createShelfService(client).refreshStates();
    expect(shelf[0]).toMatchObject({ state: "unreadable", reason: "corrupt" });
  });
});

describe("replaceDocument()", () => {
  it("rejects with a failed delete and still deletes the other per-Document keys", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    const keys = documentKeys("doc-1");
    for (const key of keys) map.set(key, { kept: true });
    const attempts: string[] = [];
    const released: string[] = [];
    const client = {
      files: {
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
      },
      storage: failingDeleteStorage(map, new Map([[keys[1], "delete failed"]]), attempts),
    } as unknown as ReaderClient;

    await expect(
      createShelfService(client).replaceDocument(
        "doc-1",
        shelfEntry({ id: "doc-2", grant: "grant-2" })
      )
    ).rejects.toThrow("delete failed");
    expect(attempts).toEqual(keys);
    expect(keys.filter((key) => map.has(key))).toEqual([keys[1]]);
    expect((map.get(SHELF_KEY) as ShelfEntry[]).map((entry) => entry.id)).toEqual(["doc-2"]);
    expect(released).toEqual(["grant-1"]);
  });

  it("rethrows the first delete failure in key order", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    const keys = documentKeys("doc-1");
    const attempts: string[] = [];
    const client = {
      files: { release: async () => null },
      storage: failingDeleteStorage(
        map,
        new Map([
          [keys[1], "second failed"],
          [keys[3], "fourth failed"],
        ]),
        attempts
      ),
    } as unknown as ReaderClient;

    await expect(
      createShelfService(client).replaceDocument(
        "doc-1",
        shelfEntry({ id: "doc-2", grant: "grant-2" })
      )
    ).rejects.toThrow("second failed");
    expect(attempts).toEqual(keys);
  });
});

describe("removeFromShelf()", () => {
  it("reports what removal discards and deletes only the Document's keys", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes() });
      const entry = await library.openFileFlow();
      const id = entry?.id as string;
      storage.set(positionKey(id), { page: 12 });
      storage.set(bookmarksKey(id), [
        { id: "b1", anchor: 1 },
        { id: "b2", anchor: 2 },
        { id: "b3", anchor: 3 },
      ]);
      storage.set(
        highlightsKey(id),
        Array.from({ length: 12 }, (_, index) => ({
          id: `h${index + 1}`,
          ...(index < 5 ? { note: `note ${index + 1}` } : {}),
        }))
      );
      storage.set(`stats:${id}`, { minutes: 30 });

      await expect(library.removalCounts(id)).resolves.toEqual({
        bookmarks: 3,
        highlights: 12,
        notes: 5,
      });

      const shelf = await library.removeFromShelf(id);
      expect(shelf).toEqual([]);
      expect(storage.get(SHELF_KEY)).toEqual([]);
      expect(storage.has(positionKey(id))).toBe(false);
      expect(storage.has(bookmarksKey(id))).toBe(false);
      expect(storage.has(highlightsKey(id))).toBe(false);
      expect(storage.get(`stats:${id}`)).toEqual({ minutes: 30 });
      await expect(host.files.grants()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("rejects with a failed delete and still deletes the other per-Document keys", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    const keys = documentKeys("doc-1");
    for (const key of keys) map.set(key, { kept: true });
    const attempts: string[] = [];
    const client = {
      files: { release: async () => null },
      storage: failingDeleteStorage(map, new Map([[keys[2], "delete failed"]]), attempts),
    } as unknown as ReaderClient;

    await expect(createShelfService(client).removeFromShelf("doc-1")).rejects.toThrow(
      "delete failed"
    );
    expect(attempts).toEqual(keys);
    expect(keys.filter((key) => map.has(key))).toEqual([keys[2]]);
    expect((map.get(SHELF_KEY) as ShelfEntry[]).map((entry) => entry.id)).toEqual(["doc-1"]);
  });

  it("rejects when the grant cannot be released after the removal", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    const failure = Object.assign(new Error("denied"), { code: "permission-denied" });
    const client = {
      files: {
        release: async () => {
          throw failure;
        },
      },
      storage: fakeStorage(map),
    } as unknown as ReaderClient;

    await expect(createShelfService(client).removeFromShelf("doc-1")).rejects.toBe(failure);
    expect(map.get(SHELF_KEY)).toEqual([]);
  });

  it("finishes the removal when the grant was already released", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    const client = {
      files: {
        release: async () => {
          throw Object.assign(new Error("gone"), { code: "file-missing" });
        },
      },
      storage: fakeStorage(map),
    } as unknown as ReaderClient;

    await expect(createShelfService(client).removeFromShelf("doc-1")).resolves.toEqual([]);
    expect(map.get(SHELF_KEY)).toEqual([]);
  });

  it("counts missing or malformed stored values as zero", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);

      await expect(library.removalCounts("doc-1")).resolves.toEqual({
        bookmarks: 0,
        highlights: 0,
        notes: 0,
      });

      storage.set(bookmarksKey("doc-1"), "not a list");
      storage.set(highlightsKey("doc-1"), { note: "not a list either" });
      await expect(library.removalCounts("doc-1")).resolves.toEqual({
        bookmarks: 0,
        highlights: 0,
        notes: 0,
      });
    } finally {
      await host.stop();
    }
  });
});

describe("locateAgain()", () => {
  it("reattaches a matching file and keeps the Reading Position", async () => {
    const { host, storage, library } = setup();
    try {
      const bytes = pdfBytes("the same file");
      host.files.queuePick({ name: "Dune.pdf", bytes });
      const entry = await library.openFileFlow();
      storage.set(positionKey(entry?.id as string), { page: 42, pageCount: 210 });
      host.files.setMissing(entry?.grant as string);
      await library.refreshStates();

      host.files.queuePick({ name: "Dune.pdf", bytes });
      const result = await library.locateAgain(entry?.id as string);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.entry).toMatchObject({ id: entry?.id, state: "ok" });
      expect(storage.get(positionKey(entry?.id as string))).toEqual({ page: 42, pageCount: 210 });
      expect((storage.get(SHELF_KEY) as ShelfEntry[])[0].state).toBe("ok");
    } finally {
      await host.stop();
    }
  });

  it("refuses a different file and leaves the Missing Document alone", async () => {
    const { host, storage, library } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("the first file") });
      const entry = await library.openFileFlow();
      host.files.setMissing(entry?.grant as string);
      await library.refreshStates();

      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("a different file") });
      await expect(library.locateAgain(entry?.id as string)).resolves.toEqual({
        ok: false,
        reason: "fingerprint-mismatch",
      });
      const shelf = storage.get(SHELF_KEY) as ShelfEntry[];
      expect(shelf[0].state).toBe("missing");
      expect(shelf).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("reports a cancelled pick", async () => {
    const { host } = setup();
    try {
      const client = createPluginClient(host.port);
      const library = createShelfService(client);
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes() });
      const entry = await library.openFileFlow();
      host.files.queuePick(null);
      await expect(library.locateAgain(entry?.id as string)).resolves.toEqual({
        ok: false,
        reason: "cancelled",
      });
    } finally {
      await host.stop();
    }
  });

  it("releases the picked grant when reattach fails, unless it is the missing entry's own", async () => {
    const released: string[] = [];
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [
      shelfEntry({ id: "doc-1", grant: "old-grant", fingerprint: "doc-1:fingerprint" }),
    ]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "new-grant", name: "Dune.pdf", size: 0 }),
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "Dune.pdf", size: 0, modified: 0 }),
        requestAccess: async () => true,
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    const result = await library.locateAgain("doc-1");
    expect(result).toEqual({ ok: false, reason: "fingerprint-mismatch" });
    expect(released).toEqual(["new-grant"]);
  });

  it("keeps the picked grant when another Document on the Shelf holds it", async () => {
    const released: string[] = [];
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [
      shelfEntry({ id: "doc-1", grant: "old-grant", fingerprint: "doc-1:fingerprint" }),
      shelfEntry({ id: "doc-2", grant: "other-grant", fingerprint: "doc-2:fingerprint" }),
    ]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "other-grant", name: "Other.pdf", size: 0 }),
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "Other.pdf", size: 0, modified: 0 }),
        requestAccess: async () => true,
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    const result = await library.locateAgain("doc-1");
    expect(result).toEqual({ ok: false, reason: "fingerprint-mismatch" });
    expect(released).toEqual([]);
  });

  it("releases the old grant when reattach succeeds with a differing grant", async () => {
    const released: string[] = [];
    const size = 0;
    const empty = new Uint8Array(0);
    const print = await fingerprint(size, empty, empty);
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "old-grant", fingerprint: print })]);
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => ({ grant: "new-grant", name: "Dune.pdf", size }),
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "Dune.pdf", size, modified: 0 }),
        requestAccess: async () => true,
        release: async ({ grant }: { grant: string }) => {
          released.push(grant);
          return null;
        },
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);
    const result = await library.locateAgain("doc-1");
    expect(result.ok).toBe(true);
    expect(released).toEqual(["old-grant"]);
  });
});

describe("reopen()", () => {
  it("marks the Document ok only when the browser grants access", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "g1", state: "needs-permission" })]);
    let allowed = false;
    const client = {
      storage: fakeStorage(map),
      files: {
        pick: async () => null,
        read: async () => new ArrayBuffer(0),
        stat: async () => ({ name: "Dune.pdf", size: 1, modified: 0 }),
        requestAccess: async () => allowed,
        release: async () => null,
        list: async () => [],
      },
    } as unknown as ReaderClient;
    const library = createShelfService(client);

    await expect(library.reopen("doc-1")).resolves.toBe(false);
    expect((map.get(SHELF_KEY) as ShelfEntry[])[0].state).toBe("needs-permission");

    allowed = true;
    await expect(library.reopen("doc-1")).resolves.toBe(true);
    expect((map.get(SHELF_KEY) as ShelfEntry[])[0].state).toBe("ok");
  });
});

describe("the current Document", () => {
  it("reopens the Document the Reading page had open, after a relaunch", async () => {
    const { storage, library } = setup();
    storage.set(SHELF_KEY, [
      shelfEntry({ id: "doc-1", grant: "grant-1", lastReadAt: 2 }),
      shelfEntry({ id: "doc-2", grant: "grant-2", lastReadAt: 1, title: "Emma" }),
    ]);
    expect(await library.loadCurrent()).toBeNull();
    await library.rememberCurrent("doc-2");
    expect((await library.loadCurrent())?.title).toBe("Emma");
  });

  it("records when a Document is first opened, and reads it as most recent", async () => {
    const { storage, library } = setup();
    storage.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1", lastReadAt: 2 })]);
    await library.rememberCurrent("doc-1");
    const [opened] = storage.get(SHELF_KEY) as ShelfEntry[];
    expect(opened.openedAt).toBeGreaterThan(2);
    expect(opened.lastReadAt).toBe(opened.openedAt);

    await library.rememberCurrent("doc-1");
    expect((storage.get(SHELF_KEY) as ShelfEntry[])[0].openedAt).toBe(opened.openedAt);
  });

  it("forgets a Document that left the Shelf", async () => {
    const { storage, library } = setup();
    storage.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    await library.rememberCurrent("doc-1");
    await library.removeFromShelf("doc-1");
    expect(await library.loadCurrent()).toBeNull();
  });
});

describe("the Shelf view", () => {
  const CHOSEN: ShelfViewSettings = {
    layout: "list",
    coverSize: "large",
    sort: "title",
    descending: false,
    formats: ["pdf", "epub"],
    statuses: ["reading"],
    search: "Dune",
    collection: null,
  };

  it("saves the view and reads the same view back", async () => {
    const { host, storage, library } = setup();
    try {
      await library.saveShelfView(CHOSEN);
      expect(storage.get(SHELF_VIEW_KEY)).toEqual(CHOSEN);
      await expect(library.loadShelfView()).resolves.toEqual(CHOSEN);
    } finally {
      await host.stop();
    }
  });

  it("clamps a malformed stored view field by field", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(SHELF_VIEW_KEY, {
        layout: "hologram",
        coverSize: "huge",
        sort: "nonsense",
        descending: "yes",
        formats: ["pdf", "pdf", "docx"],
        statuses: ["finished", "bogus"],
        search: "x".repeat(300),
      });
      await expect(library.loadShelfView()).resolves.toEqual({
        layout: "grid",
        coverSize: "medium",
        sort: "recent",
        descending: true,
        formats: ["pdf"],
        statuses: ["finished"],
        search: "x".repeat(200),
        collection: null,
      });
    } finally {
      await host.stop();
    }
  });

  it("falls back to the default view when the stored read fails", async () => {
    const client = {
      files: {},
      storage: {
        get: async () => {
          throw new Error("storage is down");
        },
        set: async () => null,
      },
    } as unknown as ReaderClient;
    await expect(createShelfService(client).loadShelfView()).resolves.toEqual(DEFAULT_SHELF_VIEW);
  });

  it("lets a failed save reach the caller", async () => {
    const client = {
      files: {},
      storage: {
        get: async () => null,
        set: async () => {
          throw new Error("storage is down");
        },
      },
    } as unknown as ReaderClient;
    await expect(createShelfService(client).saveShelfView(CHOSEN)).rejects.toThrow(
      "storage is down"
    );
  });
});

describe("Collections", () => {
  function seedShelf(storage: Map<string, unknown>, ids: string[]): void {
    storage.set(
      SHELF_KEY,
      ids.map((id) => shelfEntry({ id, grant: `grant-${id}` }))
    );
  }

  it("creates a Collection under its trimmed name with no Documents", async () => {
    const { host, storage, library } = setup();
    try {
      const collections = await library.createCollection("  Summer reads  ");
      expect(collections).toEqual([
        { id: expect.any(String), name: "Summer reads", documentIds: [] },
      ]);
      expect(storage.get(COLLECTIONS_KEY)).toEqual(collections);
    } finally {
      await host.stop();
    }
  });

  it("refuses an empty or blank name with empty-name and writes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      await expect(library.createCollection("   ")).rejects.toMatchObject({
        name: "CollectionError",
        code: "empty-name",
      });
      await expect(library.createCollection("")).rejects.toBeInstanceOf(CollectionError);
      expect(storage.has(COLLECTIONS_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("reuses a Collection whose name matches in another case and files the Document", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      storage.set(COLLECTIONS_KEY, [{ id: "col-a", name: "Sci-Fi", documentIds: [] }]);

      const collections = await library.createCollection(" sci-fi ", "doc-1");
      expect(collections).toEqual([{ id: "col-a", name: "Sci-Fi", documentIds: ["doc-1"] }]);

      await expect(library.createCollection("SCI-FI", "doc-1")).resolves.toEqual([
        { id: "col-a", name: "Sci-Fi", documentIds: ["doc-1"] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("files a new Collection's Document when its id is on the Shelf", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      await expect(library.createCollection("Dune", "doc-1")).resolves.toEqual([
        { id: expect.any(String), name: "Dune", documentIds: ["doc-1"] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("does not file a Document id that is not on the Shelf", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      await expect(library.createCollection("Dune", "doc-9")).resolves.toEqual([
        { id: expect.any(String), name: "Dune", documentIds: [] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("shows a Document in every Collection it is filed in, and removing it from one keeps the other and the Shelf", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      await library.createCollection("Dune", "doc-1");
      const both = await library.createCollection("Favourites", "doc-1");
      const [first, second] = both;
      expect(both.map((collection) => collection.documentIds)).toEqual([["doc-1"], ["doc-1"]]);

      const after = await library.setInCollection(first.id, "doc-1", false);
      expect(after.find((collection) => collection.id === first.id)?.documentIds).toEqual([]);
      expect(after.find((collection) => collection.id === second.id)?.documentIds).toEqual([
        "doc-1",
      ]);
      await expect(library.loadShelf()).resolves.toEqual([
        expect.objectContaining({ id: "doc-1" }),
      ]);
    } finally {
      await host.stop();
    }
  });

  it("adds a Document to a Collection once, and refuses a Document that is not on the Shelf", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      storage.set(COLLECTIONS_KEY, [{ id: "col-a", name: "Dune", documentIds: [] }]);

      await expect(library.setInCollection("col-a", "doc-1", true)).resolves.toEqual([
        { id: "col-a", name: "Dune", documentIds: ["doc-1"] },
      ]);
      await expect(library.setInCollection("col-a", "doc-1", true)).resolves.toEqual([
        { id: "col-a", name: "Dune", documentIds: ["doc-1"] },
      ]);

      const before = storage.get(COLLECTIONS_KEY);
      await expect(library.setInCollection("col-a", "doc-9", true)).resolves.toEqual([
        { id: "col-a", name: "Dune", documentIds: ["doc-1"] },
      ]);
      expect(storage.get(COLLECTIONS_KEY)).toBe(before);
    } finally {
      await host.stop();
    }
  });

  it("leaves the list alone, with no write, for an unknown Collection or a removal that changes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1"]);
      const stored = [{ id: "col-a", name: "Dune", documentIds: [] }];
      storage.set(COLLECTIONS_KEY, stored);

      await expect(library.setInCollection("col-x", "doc-1", true)).resolves.toEqual(stored);
      await expect(library.setInCollection("col-a", "doc-1", false)).resolves.toEqual(stored);
      expect(storage.get(COLLECTIONS_KEY)).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("renames a Collection to its trimmed name", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(COLLECTIONS_KEY, [{ id: "col-a", name: "Dune", documentIds: ["doc-1"] }]);
      await expect(library.renameCollection("col-a", "  Dune Messiah ")).resolves.toEqual([
        { id: "col-a", name: "Dune Messiah", documentIds: ["doc-1"] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("allows a rename to the same name in another case", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(COLLECTIONS_KEY, [{ id: "col-a", name: "Dune", documentIds: [] }]);
      await expect(library.renameCollection("col-a", "DUNE")).resolves.toEqual([
        { id: "col-a", name: "DUNE", documentIds: [] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("refuses another Collection's name with duplicate-name and writes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      const stored = [
        { id: "col-a", name: "Dune", documentIds: [] },
        { id: "col-b", name: "Emma", documentIds: [] },
      ];
      storage.set(COLLECTIONS_KEY, stored);
      await expect(library.renameCollection("col-b", " dune ")).rejects.toMatchObject({
        name: "CollectionError",
        code: "duplicate-name",
      });
      expect(storage.get(COLLECTIONS_KEY)).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("refuses an empty name with empty-name and writes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      const stored = [{ id: "col-a", name: "Dune", documentIds: [] }];
      storage.set(COLLECTIONS_KEY, stored);
      await expect(library.renameCollection("col-a", "  ")).rejects.toMatchObject({
        code: "empty-name",
      });
      expect(storage.get(COLLECTIONS_KEY)).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("renames an unknown Collection to nothing: the list is unchanged and not written", async () => {
    const { host, storage, library } = setup();
    try {
      const stored = [{ id: "col-a", name: "Dune", documentIds: [] }];
      storage.set(COLLECTIONS_KEY, stored);
      await expect(library.renameCollection("col-x", "Emma")).resolves.toEqual(stored);
      expect(storage.get(COLLECTIONS_KEY)).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("deleteCollection leaves every Document on the Shelf and in other Collections", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1", "doc-2"]);
      storage.set(COLLECTIONS_KEY, [
        { id: "col-a", name: "Dune", documentIds: ["doc-1", "doc-2"] },
        { id: "col-b", name: "Emma", documentIds: ["doc-1"] },
      ]);

      await expect(library.deleteCollection("col-a")).resolves.toEqual([
        { id: "col-b", name: "Emma", documentIds: ["doc-1"] },
      ]);
      const shelf = await library.loadShelf();
      expect(shelf.map((entry) => entry.id).sort()).toEqual(["doc-1", "doc-2"]);
    } finally {
      await host.stop();
    }
  });

  it("deleteCollection on an unknown id changes nothing and writes nothing", async () => {
    const { host, storage, library } = setup();
    try {
      const stored = [{ id: "col-a", name: "Dune", documentIds: [] }];
      storage.set(COLLECTIONS_KEY, stored);
      await expect(library.deleteCollection("col-x")).resolves.toEqual(stored);
      expect(storage.get(COLLECTIONS_KEY)).toBe(stored);
    } finally {
      await host.stop();
    }
  });

  it("removeFromShelf takes the Document out of every Collection and keeps the Collections", async () => {
    const { host, storage, library } = setup();
    try {
      seedShelf(storage, ["doc-1", "doc-2"]);
      storage.set(COLLECTIONS_KEY, [
        { id: "col-a", name: "Dune", documentIds: ["doc-1", "doc-2"] },
        { id: "col-b", name: "Emma", documentIds: ["doc-1"] },
      ]);

      const shelf = await library.removeFromShelf("doc-1");
      expect(shelf.map((entry) => entry.id)).toEqual(["doc-2"]);
      await expect(library.loadCollections()).resolves.toEqual([
        { id: "col-a", name: "Dune", documentIds: ["doc-2"] },
        { id: "col-b", name: "Emma", documentIds: [] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("keeps the Shelf removal when the Collections cannot be saved", async () => {
    const map = new Map<string, unknown>();
    map.set(SHELF_KEY, [shelfEntry({ id: "doc-1", grant: "grant-1" })]);
    map.set(COLLECTIONS_KEY, [{ id: "col-a", name: "Dune", documentIds: ["doc-1"] }]);
    const client = {
      files: { release: async () => null },
      storage: {
        get: async ({ key }: { key: string }) => map.get(key) ?? null,
        set: async ({ key, value }: { key: string; value: unknown }) => {
          if (key === COLLECTIONS_KEY) throw new Error("storage is down");
          map.set(key, value);
          return null;
        },
        delete: async ({ key }: { key: string }) => {
          map.delete(key);
          return null;
        },
      },
    } as unknown as ReaderClient;

    await expect(createShelfService(client).removeFromShelf("doc-1")).resolves.toEqual([]);
    expect(map.get(SHELF_KEY)).toEqual([]);
  });

  it("loadCollections reads malformed storage as the clean list", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(COLLECTIONS_KEY, [
        null,
        "Dune",
        { name: "No id", documentIds: [] },
        { id: "", name: "Empty id", documentIds: [] },
        { id: "col-bad", name: 7, documentIds: [] },
        { id: "col-blank", name: "   ", documentIds: [] },
        { id: "col-a", name: "  Dune  ", documentIds: ["doc-1", 3, "doc-1", "doc-2", null] },
        { id: "col-a", name: "Duplicate", documentIds: ["doc-9"] },
        { id: "col-b", name: "Emma", documentIds: "doc-1" },
      ]);
      await expect(library.loadCollections()).resolves.toEqual([
        { id: "col-a", name: "Dune", documentIds: ["doc-1", "doc-2"] },
        { id: "col-b", name: "Emma", documentIds: [] },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("loadCollections reads a non-array value as no Collections", async () => {
    const { host, storage, library } = setup();
    try {
      storage.set(COLLECTIONS_KEY, { id: "col-a", name: "Dune" });
      await expect(library.loadCollections()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("loadCollections throws when the stored read fails", async () => {
    const client = {
      files: {},
      storage: {
        get: async () => {
          throw new Error("storage is down");
        },
        set: async () => null,
      },
    } as unknown as ReaderClient;
    await expect(createShelfService(client).loadCollections()).rejects.toThrow("storage is down");
  });
});

describe("updateShelf()", () => {
  it("resolves with the stored Shelf and the change's value", async () => {
    const { host, storage, library } = setup();
    try {
      const entry = shelfEntry({ id: "a", grant: "g-a" });
      const added = await library.updateShelf((shelf) => ({
        shelf: [...shelf, entry],
        value: shelf.length,
      }));
      expect(added).toEqual({ shelf: [entry], value: 0 });
      expect(storage.get(SHELF_KEY)).toEqual([entry]);

      const unchanged = await library.updateShelf(() => ({ shelf: null, value: "kept" }));
      expect(unchanged).toEqual({ shelf: [entry], value: "kept" });

      expect(await library.updateShelf(() => null)).toEqual([entry]);
    } finally {
      await host.stop();
    }
  });
});

describe("readGrantRange()", () => {
  it("returns bytes whose buffer is exactly what a short read gave", async () => {
    const file = Uint8Array.from({ length: 10 }, (_, index) => index);
    const files = {
      read: async ({ offset, length }: { offset: number; length: number }) =>
        file.slice(offset, offset + length).buffer,
    } as unknown as ReaderClient["files"];
    const bytes = await readGrantRange({ files }, "g", 4, 100);
    expect([...bytes]).toEqual([4, 5, 6, 7, 8, 9]);
    expect(bytes.buffer.byteLength).toBe(6);
    expect((await readGrantRange({ files }, "g", 0, 0)).byteLength).toBe(0);
  });

  it("joins chunks past the File Grant read limit into one exact buffer", async () => {
    const size = FILE_READ_MAX_BYTES + 3;
    const files = {
      read: async ({ offset, length }: { offset: number; length: number }) =>
        new Uint8Array(Math.max(0, Math.min(length, size - offset))).fill(offset === 0 ? 1 : 2)
          .buffer,
    } as unknown as ReaderClient["files"];
    const bytes = await readGrantRange({ files }, "g", 0, size + 50);
    expect(bytes.buffer.byteLength).toBe(size);
    expect([bytes[0], bytes[size - 1]]).toEqual([1, 2]);
  });
});
