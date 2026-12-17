import { afterEach, describe, expect, it } from "vitest";
import {
  createMemoryPluginFileGrantStore,
  getPluginFileGrantStore,
  readPluginGrantBytes,
  registerPluginFileGrantStore,
} from "@/features/plugins/file-grants";
import { FILE_READ_MAX_BYTES, PluginApiError } from "@/plugin-sdk/protocol";

afterEach(() => {
  registerPluginFileGrantStore(null);
});

const BYTES = new Uint8Array([10, 20, 30, 40, 50]);

function bytes(buffer: ArrayBuffer): number[] {
  return [...new Uint8Array(buffer)];
}

async function missing(promise: Promise<unknown>): Promise<PluginApiError> {
  const error = await promise.then(
    () => {
      throw new Error("expected the grant to be missing");
    },
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(PluginApiError);
  expect((error as PluginApiError).code).toBe("file-missing");
  return error as PluginApiError;
}

describe("createMemoryPluginFileGrantStore(): picking", () => {
  it("returns the next queued file, or null when the author cancels", async () => {
    const store = createMemoryPluginFileGrantStore();

    store.queuePick("tracer", null);
    await expect(store.pick("tracer", ["pdf"])).resolves.toBeNull();

    store.queuePick("tracer", { name: "a.pdf", bytes: BYTES });
    await expect(store.pick("tracer", ["pdf"])).resolves.toEqual({
      grant: expect.any(String),
      name: "a.pdf",
      size: BYTES.length,
    });
  });

  it("returns the same grant when the same file is picked again", async () => {
    const store = createMemoryPluginFileGrantStore();
    const file = { name: "a.pdf", bytes: BYTES };

    store.queuePick("tracer", file);
    store.queuePick("tracer", file);
    const first = await store.pick("tracer", ["pdf"]);
    const second = await store.pick("tracer", ["pdf"]);

    expect(second?.grant).toBe(first?.grant);
    await expect(store.list("tracer")).resolves.toHaveLength(1);
  });

  it("returns the same grant for a seeded file picked again", async () => {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.pdf", bytes: BYTES },
    ]);
    const [seeded] = await store.list("tracer");

    store.queuePick("tracer", { name: "a.pdf", bytes: BYTES });
    await expect(store.pick("tracer", ["pdf"])).resolves.toMatchObject({ grant: seeded.grant });
  });
});

describe("createMemoryPluginFileGrantStore(): picking a folder", () => {
  const FOLDER = {
    name: "Books",
    files: [
      { name: "one.epub", bytes: new Uint8Array([1]) },
      { name: "notes.txt", bytes: new Uint8Array([2]) },
      { name: "TWO.PDF", bytes: new Uint8Array([3, 3]) },
      { name: "epub", bytes: new Uint8Array([4]) },
    ],
  };

  it("grants every file whose extension matches, ignoring case, under the folder's name", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFolderPick("echoes", FOLDER);

    const picked = await store.pickFolder("echoes", ["epub", "pdf"]);

    expect(picked?.folder).toBe("Books");
    expect(picked?.grants.map((grant) => [grant.name, grant.size])).toEqual([
      ["one.epub", 1],
      ["TWO.PDF", 2],
    ]);
    expect(await store.list("echoes")).toHaveLength(2);
  });

  it("returns null and grants nothing when the author cancels", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFolderPick("echoes", null);

    await expect(store.pickFolder("echoes", ["epub"])).resolves.toBeNull();
    await expect(store.pickFolder("echoes", ["epub"])).resolves.toBeNull();
    expect(await store.list("echoes")).toEqual([]);
  });

  it("gives a file already held the grant a single pick gave it, once", async () => {
    const store = createMemoryPluginFileGrantStore();
    const file = { name: "one.epub", bytes: new Uint8Array([1]) };
    store.queuePick("echoes", file);
    const single = await store.pick("echoes", ["epub"]);
    store.queueFolderPick("echoes", { name: "Books", files: [file, { ...file }] });

    const picked = await store.pickFolder("echoes", ["epub"]);

    expect(picked?.grants).toEqual([single]);
  });

  it("mints grants that read, stat, and release like picked ones", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFolderPick("echoes", {
      name: "Books",
      files: [{ name: "a.epub", bytes: BYTES, modified: 7 }],
    });
    const picked = await store.pickFolder("echoes", ["epub"]);
    const grant = picked?.grants[0]?.grant ?? "";

    expect(bytes(await store.read("echoes", grant, 1, 2))).toEqual([20, 30]);
    expect(await store.stat("echoes", grant)).toEqual({ name: "a.epub", size: 5, modified: 7 });
    await store.release("echoes", grant);
    await missing(store.read("echoes", grant, 0, 1));
    await missing(store.read("other", grant, 0, 1));
  });
});

describe("createMemoryPluginFileGrantStore(): picking several files", () => {
  const FILES = [
    { name: "one.epub", bytes: new Uint8Array([1]) },
    { name: "notes.txt", bytes: new Uint8Array([2]) },
    { name: "TWO.EPUB", bytes: new Uint8Array([3, 3]) },
  ];

  it("grants each picked file whose extension matches, ignoring case, in dialog order", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFilesPick("echoes", FILES);

    const picked = await store.pickMany("echoes", ["epub"]);

    expect(picked?.map((grant) => [grant.name, grant.size])).toEqual([
      ["one.epub", 1],
      ["TWO.EPUB", 2],
    ]);
    expect(await store.list("echoes")).toHaveLength(2);
  });

  it("returns the grant a single pick gave a file already held, and each grant once", async () => {
    const store = createMemoryPluginFileGrantStore();
    const file = { name: "one.epub", bytes: new Uint8Array([1]) };
    store.queuePick("echoes", file);
    const single = await store.pick("echoes", ["epub"]);
    store.queueFilesPick("echoes", [file, { ...file }]);

    const picked = await store.pickMany("echoes", ["epub"]);

    expect(picked).toEqual([single]);
    expect(await store.list("echoes")).toHaveLength(1);
  });

  it("returns null when the author cancels", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFilesPick("echoes", null);

    await expect(store.pickMany("echoes", ["epub"])).resolves.toBeNull();
    expect(await store.list("echoes")).toEqual([]);
  });

  it("returns null when the dialog returns nothing", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFilesPick("echoes", []);

    await expect(store.pickMany("echoes", ["epub"])).resolves.toBeNull();
  });

  it("returns an empty list, not null, when picked files match none of the extensions", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queueFilesPick("echoes", [{ name: "notes.txt", bytes: new Uint8Array([2]) }]);

    await expect(store.pickMany("echoes", ["epub"])).resolves.toEqual([]);
    expect(await store.list("echoes")).toEqual([]);
  });
});

describe("createMemoryPluginFileGrantStore(): dropping", () => {
  it("mints one grant per dropped file, scoped to the Plugin and in order", async () => {
    const store = createMemoryPluginFileGrantStore();

    const dropped = await store.drop("tracer", [
      { file: new File(["one"], "a.pdf", { lastModified: 1_000 }), handle: null },
      { file: new File(["two"], "b.pdf", { lastModified: 2_000 }), handle: null },
    ]);

    expect(dropped).toEqual([
      { grant: expect.any(String), name: "a.pdf", size: 3 },
      { grant: expect.any(String), name: "b.pdf", size: 3 },
    ]);
    await expect(store.list("tracer")).resolves.toEqual(dropped);
    await expect(store.stat("tracer", dropped[0].grant)).resolves.toEqual({
      name: "a.pdf",
      size: 3,
      modified: 1_000,
    });
  });

  it("returns the same grant when the same dropped file comes again", async () => {
    const store = createMemoryPluginFileGrantStore();
    const file = new File(["one"], "a.pdf", { lastModified: 1_000 });

    const [first] = await store.drop("tracer", [{ file, handle: null }]);
    const [second] = await store.drop("tracer", [{ file, handle: null }]);

    expect(second.grant).toBe(first.grant);
    await expect(store.list("tracer")).resolves.toHaveLength(1);
  });

  it("returns the picked grant for a dropped file identical to the picked one", async () => {
    const store = createMemoryPluginFileGrantStore();
    store.queuePick("tracer", { name: "a.pdf", bytes: new Uint8Array([1]) });
    const picked = await store.pick("tracer", ["pdf"]);

    const [dropped] = await store.drop("tracer", [
      { file: new File([new Uint8Array([1])], "a.pdf"), handle: null },
    ]);

    expect(dropped.grant).toBe(picked?.grant);
    await expect(store.list("tracer")).resolves.toHaveLength(1);
  });

  it("leaves out a dropped path, which this platform cannot grant", async () => {
    const store = createMemoryPluginFileGrantStore();

    await expect(store.drop("tracer", [{ path: "/home/author/a.pdf" }])).resolves.toEqual([]);
    await expect(store.list("tracer")).resolves.toEqual([]);

    const dropped = await store.drop("tracer", [
      { path: "/home/author/a.pdf" },
      { file: new File(["one"], "a.pdf", { lastModified: 1_000 }), handle: null },
    ]);

    expect(dropped).toHaveLength(1);
    expect(dropped[0].name).toBe("a.pdf");
  });

  it("keeps a dropped grant out of another Plugin's reach", async () => {
    const store = createMemoryPluginFileGrantStore();

    const [dropped] = await store.drop("tracer", [
      { file: new File(["one"], "a.pdf", { lastModified: 1_000 }), handle: null },
    ]);

    await missing(store.read("echoes", dropped.grant, 0, 1));
    await missing(store.stat("echoes", dropped.grant));
    await expect(store.list("echoes")).resolves.toEqual([]);
  });
});

describe("createMemoryPluginFileGrantStore(): reading", () => {
  async function seededStore() {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.pdf", bytes: BYTES, modified: 1_000 },
    ]);
    const [grant] = await store.list("tracer");
    return { store, grant: grant.grant };
  }

  it("reads the requested range as an ArrayBuffer", async () => {
    const { store, grant } = await seededStore();

    const buffer = await store.read("tracer", grant, 1, 3);

    expect(buffer).toBeInstanceOf(ArrayBuffer);
    expect(bytes(buffer)).toEqual([20, 30, 40]);
  });

  it("returns the bytes that exist for a range past the end, and empty at or past it", async () => {
    const { store, grant } = await seededStore();

    expect(bytes(await store.read("tracer", grant, 4, 10))).toEqual([50]);
    expect(bytes(await store.read("tracer", grant, 5, 10))).toEqual([]);
    expect(bytes(await store.read("tracer", grant, 99, 10))).toEqual([]);
  });

  it("refuses an unknown grant with file-missing", async () => {
    const { store } = await seededStore();

    await missing(store.read("tracer", "grant-unknown", 0, 1));
    await missing(store.stat("tracer", "grant-unknown"));
  });

  it("scopes grants by Plugin: another Plugin's grant is missing", async () => {
    const { store, grant } = await seededStore();

    await missing(store.read("echoes", grant, 0, 1));
    await missing(store.stat("echoes", grant));
  });

  it("stats a grant without reading its bytes", async () => {
    const { store, grant } = await seededStore();

    await expect(store.stat("tracer", grant)).resolves.toEqual({
      name: "a.pdf",
      size: BYTES.length,
      modified: 1_000,
    });
  });

  it("makes a missing file unreadable while the grant stays listed", async () => {
    const { store, grant } = await seededStore();

    store.setMissing(grant);

    await missing(store.read("tracer", grant, 0, 1));
    await missing(store.stat("tracer", grant));
    await expect(store.requestAccess("tracer", grant)).resolves.toBe(false);
    await expect(store.list("tracer")).resolves.toMatchObject([{ grant }]);
  });
});

describe("createMemoryPluginFileGrantStore(): grant lifetime", () => {
  async function seededStore() {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.pdf", bytes: BYTES },
      { pluginId: "echoes", name: "b.pdf", bytes: BYTES },
    ]);
    const [tracer] = await store.list("tracer");
    return { store, grant: tracer.grant };
  }

  it("requests access to a live grant, and refuses an unknown one", async () => {
    const { store, grant } = await seededStore();

    await expect(store.requestAccess("tracer", grant)).resolves.toBe(true);
    await missing(store.requestAccess("tracer", "grant-unknown"));
  });

  it("release ends one grant and leaves the rest", async () => {
    const { store, grant } = await seededStore();

    await store.release("tracer", grant);

    await expect(store.list("tracer")).resolves.toEqual([]);
    await missing(store.read("tracer", grant, 0, 1));
    await expect(store.list("echoes")).resolves.toHaveLength(1);
  });

  it("release ends a grant whose file is missing", async () => {
    const { store, grant } = await seededStore();
    store.setMissing(grant);

    await store.release("tracer", grant);

    await expect(store.list("tracer")).resolves.toEqual([]);
  });

  it("clearPlugin ends one Plugin's grants and leaves every other Plugin's", async () => {
    const { store } = await seededStore();

    await store.clearPlugin("tracer");

    await expect(store.list("tracer")).resolves.toEqual([]);
    await expect(store.list("echoes")).resolves.toMatchObject([{ name: "b.pdf" }]);
  });

  it("clearAll ends every grant", async () => {
    const { store } = await seededStore();

    await store.clearAll();

    await expect(store.list("tracer")).resolves.toEqual([]);
    await expect(store.list("echoes")).resolves.toEqual([]);
  });
});

describe("readPluginGrantBytes()", () => {
  it("returns the grant's exact bytes", async () => {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.epub", bytes: BYTES },
    ]);
    const [grant] = await store.list("tracer");

    await expect(readPluginGrantBytes(store, "tracer", grant.grant)).resolves.toEqual(BYTES);
  });

  it("reads a file larger than FILE_READ_MAX_BYTES in chunks", async () => {
    const large = new Uint8Array(FILE_READ_MAX_BYTES + 123);
    for (let index = 0; index < large.length; index++) large[index] = index % 251;
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "big.epub", bytes: large },
    ]);
    const [grant] = await store.list("tracer");

    const read = await readPluginGrantBytes(store, "tracer", grant.grant);

    expect(read.length).toBe(large.length);
    expect(read).toEqual(large);
  });

  it("refuses another Plugin's grant", async () => {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.epub", bytes: BYTES },
    ]);
    const [grant] = await store.list("tracer");

    await missing(readPluginGrantBytes(store, "echoes", grant.grant));
  });
});

describe("the registered store", () => {
  it("exposes the registered store and clears it with null", () => {
    const store = createMemoryPluginFileGrantStore();

    registerPluginFileGrantStore(store);
    expect(getPluginFileGrantStore()).toBe(store);

    registerPluginFileGrantStore(null);
    expect(getPluginFileGrantStore()).toBeNull();
  });
});
