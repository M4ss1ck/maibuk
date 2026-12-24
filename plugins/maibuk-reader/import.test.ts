// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPluginClient } from "@/plugin-sdk";
import { createTestHost } from "@/features/plugins/test-kit";
import { describe, expect, it } from "vitest";
import {
  applyCollisionChoices,
  collisionKey,
  createImporter,
  releaseUnlessHeld,
  runImport,
  type ImportReport,
} from "./import";
import { createShelfService, type ReaderClient } from "./library";
import {
  COLLECTIONS_KEY,
  SHELF_KEY,
  SUPPORTED_EXTENSIONS,
  bookmarksKey,
  highlightsKey,
  positionKey,
  type Collection,
  type ShelfEntry,
} from "./shelf";
import {
  epubBytes,
  metaEpub,
  pdfBytes,
  readerManifest,
  shelfEntry,
  clientReleasing,
} from "./test-support";

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, "fixtures", name)));

class FlakyStorage extends Map<string, unknown> {
  failGets = 0;
  failSets = 0;

  override get(key: string): unknown {
    if (this.failGets > 0) {
      this.failGets -= 1;
      throw new Error("storage read failed");
    }
    return super.get(key);
  }

  override set(key: string, value: unknown): this {
    if (this.failSets > 0) {
      this.failSets -= 1;
      throw new Error("storage write failed");
    }
    return super.set(key, value);
  }
}

function setup(storage: Map<string, unknown> = new Map<string, unknown>()) {
  const host = createTestHost({ manifest: readerManifest(), storage });
  const client = createPluginClient(host.port);
  const library = createShelfService(client);
  async function pickFolder(files: { name: string; bytes: Uint8Array }[], name = "Library") {
    host.files.queueFolderPick({ name, files });
    const picked = await client.files.pick({ extensions: [...SUPPORTED_EXTENSIONS], folder: true });
    if (picked === null) throw new Error("no folder");
    return picked.grants;
  }
  async function pickFiles(files: { name: string; bytes: Uint8Array }[]) {
    host.files.queueFilesPick(files);
    const picked = await client.files.pick({
      extensions: [...SUPPORTED_EXTENSIONS],
      multiple: true,
    });
    if (picked === null) throw new Error("no files");
    return picked.grants;
  }
  const shelf = () => (storage.get(SHELF_KEY) ?? []) as ShelfEntry[];
  return { host, storage, client, library, pickFolder, pickFiles, shelf };
}

const names = (report: ImportReport) => ({
  added: [...report.added].sort(),
  alreadyOnShelf: [...report.alreadyOnShelf].sort(),
  relinked: [...report.relinked].sort(),
  unreadable: report.unreadable.map((item) => `${item.name}:${item.reason}`).sort(),
  duplicates: report.duplicates,
});

describe("releaseUnlessHeld()", () => {
  const shelfWithout = { loadShelf: async () => [] };
  const shelfHolding = (grant: string) => ({
    loadShelf: async () => [shelfEntry({ id: "doc-1", grant })],
  });

  it("ignores a grant the host reports as already gone", async () => {
    const client = clientReleasing(async () => {
      throw Object.assign(new Error("gone"), { code: "file-missing" });
    });
    await expect(releaseUnlessHeld(client, shelfWithout, "g1")).resolves.toBeUndefined();
  });

  it("asks again when the host throttles the release, as after cancelling a large Import", async () => {
    const released: string[] = [];
    let refusals = 2;
    const client = clientReleasing(async ({ grant }) => {
      if (refusals > 0) {
        refusals -= 1;
        throw Object.assign(new Error("Too many calls"), { code: "rate-limited" });
      }
      released.push(grant);
      return null;
    });
    let reads = 1;
    const shelf = {
      loadShelf: async () => {
        if (reads > 0) {
          reads -= 1;
          throw Object.assign(new Error("Too many calls"), { code: "rate-limited" });
        }
        return [];
      },
    };

    await releaseUnlessHeld(client, shelf, "g1");

    expect(released).toEqual(["g1"]);
  });

  it("rethrows a release failure with any other code", async () => {
    const failure = Object.assign(new Error("denied"), { code: "permission-denied" });
    const client = clientReleasing(async () => {
      throw failure;
    });
    await expect(releaseUnlessHeld(client, shelfWithout, "g1")).rejects.toBe(failure);
  });

  it("rethrows a release failure that carries no code", async () => {
    const failure = new Error("storage is down");
    const client = clientReleasing(async () => {
      throw failure;
    });
    await expect(releaseUnlessHeld(client, shelfWithout, "g1")).rejects.toBe(failure);
  });

  it("keeps a grant the Shelf still holds", async () => {
    const released: string[] = [];
    const client = clientReleasing(async ({ grant }) => {
      released.push(grant);
      return null;
    });
    await releaseUnlessHeld(client, shelfHolding("g1"), "g1");
    expect(released).toEqual([]);
  });
});

describe("release failures", () => {
  it("files a collected folder before releasing, which can spend the call allowance", async () => {
    const { host, client, library, pickFolder } = setup();
    try {
      const grants = await pickFolder([
        { name: "A.pdf", bytes: pdfBytes("a") },
        { name: "B.pdf", bytes: pdfBytes("a") },
      ]);
      const calls: string[] = [];
      const watched = {
        ...client,
        files: {
          ...client.files,
          release: async (input: { grant: string }) => {
            calls.push("release");
            return client.files.release(input);
          },
        },
      } as ReaderClient;
      const filing = {
        ...library,
        fileInCollection: async (name: string, ids: readonly string[]) => {
          calls.push("file");
          return library.fileInCollection(name, ids);
        },
      };

      await runImport({ client: watched, library: filing }, grants, {
        kind: "folder",
        name: "Library",
        collect: true,
      });

      expect(calls).toEqual(["file", "release"]);
    } finally {
      await host.stop();
    }
  });

  it("rejects the import instead of folding a release failure into an unreadable file", async () => {
    const { host, storage, client, library, pickFiles } = setup();
    try {
      host.files.queuePick({ name: "Dune.pdf", bytes: pdfBytes("dune") });
      const entry = await library.openFileFlow();
      if (entry === null) throw new Error("no Shelf entry");
      storage.set(SHELF_KEY, [{ ...entry, state: "missing" }]);
      const grants = await pickFiles([{ name: "Dune copy.pdf", bytes: pdfBytes("dune") }]);
      const failure = Object.assign(new Error("denied"), { code: "permission-denied" });
      let releases = 0;
      const failing = {
        ...client,
        files: {
          ...client.files,
          release: async () => {
            releases += 1;
            if (releases === 1) throw failure;
            return null;
          },
        },
      } as ReaderClient;

      await expect(runImport({ client: failing, library }, grants, { kind: "files" })).rejects.toBe(
        failure
      );
    } finally {
      await host.stop();
    }
  });

  it("ends the importer in a failed state when a release fails", async () => {
    const { host, client, library } = setup();
    try {
      host.files.queuePick({
        name: "Broken.epub",
        bytes: new TextEncoder().encode("not a zip"),
      });
      const picked = await client.files.pick({ extensions: ["epub"] });
      if (picked === null) throw new Error("no File Grant");
      const failing = {
        ...client,
        files: {
          ...client.files,
          release: async () => {
            throw Object.assign(new Error("denied"), { code: "permission-denied" });
          },
        },
      } as ReaderClient;
      const importer = createImporter({ client: failing, library });

      importer.start([picked], { kind: "files" });
      await importer.idle();

      expect(importer.state?.status).toBe("failed");
    } finally {
      await host.stop();
    }
  });
});

describe("runImport()", () => {
  it("adds every readable file, titled from its own metadata or else its name, with its cover pending", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const grants = await pickFolder([
        { name: "Dune.pdf", bytes: pdfBytes("dune") },
        { name: "Emma.epub", bytes: fixture("flowing.epub") },
      ]);
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report).added).toEqual(["Dune.pdf", "Emma.epub"]);
      expect(report.found).toBe(2);
      expect(report.cancelled).toBe(false);
      expect(
        shelf()
          .map((entry) => [entry.title, entry.author, entry.format, entry.coverPending])
          .sort()
      ).toEqual([
        ["Dune", "", "pdf", true],
        ["Dune", "Frank Herbert", "epub", true],
      ]);
    } finally {
      await host.stop();
    }
  });

  it("skips a file whose Fingerprint is already on the Shelf and counts it", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const first = await pickFolder([{ name: "Dune.pdf", bytes: pdfBytes("dune") }]);
      await runImport({ client, library }, first, { kind: "folder", name: "Library" });
      const before = shelf();
      const second = await pickFolder([{ name: "Dune copy.pdf", bytes: pdfBytes("dune") }]);
      const report = await runImport({ client, library }, second, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report)).toMatchObject({ added: [], alreadyOnShelf: ["Dune copy.pdf"] });
      expect(shelf()).toEqual(before);
      expect((await client.files.list()).map((grant) => grant.grant)).toEqual([before[0].grant]);
    } finally {
      await host.stop();
    }
  });

  it("re-importing the same folder adds nothing and reports every file as already on the Shelf", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const files = [
        { name: "Dune.pdf", bytes: pdfBytes("dune") },
        { name: "Emma.epub", bytes: fixture("flowing.epub") },
        { name: "Nemo.cbz", bytes: fixture("pages.cbz") },
      ];
      await runImport({ client, library }, await pickFolder(files), {
        kind: "folder",
        name: "Library",
      });
      const before = shelf();
      const report = await runImport({ client, library }, await pickFolder(files), {
        kind: "folder",
        name: "Library",
      });
      expect(names(report)).toEqual({
        added: [],
        alreadyOnShelf: ["Dune.pdf", "Emma.epub", "Nemo.cbz"],
        relinked: [],
        unreadable: [],
        duplicates: 0,
      });
      expect(shelf()).toEqual(before);
      const live = (await client.files.list()).map((grant) => grant.grant).sort();
      expect(live).toEqual(before.map((entry) => entry.grant).sort());
    } finally {
      await host.stop();
    }
  });

  it("relinks a Missing Document with the same Fingerprint and keeps its Reading Position", async () => {
    const { host, storage, client, library, pickFolder, shelf } = setup();
    try {
      const first = await pickFolder([{ name: "Dune.pdf", bytes: pdfBytes("dune") }]);
      await runImport({ client, library }, first, { kind: "folder", name: "Library" });
      const original = shelf()[0];
      const position = { page: 7 };
      storage.set(positionKey(original.id), position);
      host.files.setMissing(original.grant);
      await library.refreshStates();
      expect(shelf()[0].state).toBe("missing");

      const moved = await pickFolder([{ name: "Moved Dune.pdf", bytes: pdfBytes("dune") }]);
      const report = await runImport({ client, library }, moved, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report)).toMatchObject({ added: [], relinked: ["Moved Dune.pdf"] });
      const [relinked] = shelf();
      expect(shelf()).toHaveLength(1);
      expect(relinked.id).toBe(original.id);
      expect(relinked.state).toBe("ok");
      expect(relinked.grant).toBe(moved[0].grant);
      expect(storage.get(positionKey(original.id))).toEqual(position);
    } finally {
      await host.stop();
    }
  });

  it("adds the same Fingerprint twice in one import once", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const grants = await pickFolder([
        { name: "Dune.pdf", bytes: pdfBytes("dune") },
        { name: "Dune (1).pdf", bytes: pdfBytes("dune") },
      ]);
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report)).toMatchObject({ added: ["Dune.pdf"], duplicates: 1 });
      expect(shelf()).toHaveLength(1);
      expect((await client.files.list()).map((grant) => grant.grant)).toEqual([shelf()[0].grant]);
    } finally {
      await host.stop();
    }
  });

  it("reports a second copy as the first was sorted: already on the Shelf, or unreadable", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      await runImport(
        { client, library },
        await pickFolder([{ name: "Dune.pdf", bytes: pdfBytes("dune") }]),
        {
          kind: "folder",
          name: "Library",
        }
      );
      const before = shelf();
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "Dune.pdf", bytes: pdfBytes("dune") },
          { name: "Sub/Dune.pdf", bytes: pdfBytes("dune") },
          { name: "broken.epub", bytes: fixture("corrupt.epub") },
          { name: "broken (1).epub", bytes: fixture("corrupt.epub") },
        ]),
        { kind: "folder", name: "Library" }
      );
      expect(names(report)).toEqual({
        added: [],
        alreadyOnShelf: ["Dune.pdf", "Sub/Dune.pdf"],
        relinked: [],
        unreadable: ["broken (1).epub:corrupt", "broken.epub:corrupt"],
        duplicates: 0,
      });
      expect(shelf()).toEqual(before);
      const live = (await client.files.list()).map((grant) => grant.grant).sort();
      expect(live).toEqual(before.map((entry) => entry.grant).sort());
    } finally {
      await host.stop();
    }
  });

  it("names every file Reader cannot open with its reason, and adds none of them", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const grants = await pickFolder([
        { name: "Locked.epub", bytes: fixture("encrypted.epub") },
        { name: "Broken.epub", bytes: fixture("corrupt.epub") },
        { name: "Store.mobi", bytes: fixture("drm.mobi") },
        { name: "Fine.mobi", bytes: fixture("story.mobi") },
      ]);
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report)).toMatchObject({
        added: ["Fine.mobi"],
        unreadable: ["Broken.epub:corrupt", "Locked.epub:drm", "Store.mobi:drm"],
      });
      expect(shelf().map((entry) => entry.title)).toEqual(["Notes"]);
      expect(await client.files.list()).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("names a file whose bytes cannot be read as unreadable", async () => {
    const { host, client, library, pickFolder } = setup();
    try {
      const grants = await pickFolder([{ name: "Gone.pdf", bytes: pdfBytes("gone") }]);
      host.files.setMissing(grants[0].grant);
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(names(report).unreadable).toEqual(["Gone.pdf:unreadable"]);
    } finally {
      await host.stop();
    }
  });

  it("reports a failed Shelf read as a storage failure and keeps importing the rest", async () => {
    const storage = new FlakyStorage();
    const { host, client, library, pickFolder, shelf } = setup(storage);
    try {
      const grants = await pickFolder([
        { name: "First.pdf", bytes: pdfBytes("first") },
        { name: "Second.pdf", bytes: pdfBytes("second") },
      ]);
      storage.failGets = 1;
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(report.storageFailures).toEqual(["First.pdf"]);
      expect(names(report)).toMatchObject({ added: ["Second.pdf"], unreadable: [] });
      expect(report.processed).toBe(2);
      expect(report.found).toBe(2);
      expect(shelf().map((entry) => entry.title)).toEqual(["Second"]);
      expect((await client.files.list()).map((item) => item.grant)).toEqual([grants[1].grant]);
    } finally {
      await host.stop();
    }
  });

  it("reports a failed Shelf write as a storage failure, not an unreadable file", async () => {
    const storage = new FlakyStorage();
    const { host, client, library, pickFolder, shelf } = setup(storage);
    try {
      const grants = await pickFolder([{ name: "Dune.pdf", bytes: pdfBytes("dune") }]);
      storage.failSets = 1;
      const report = await runImport({ client, library }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(report.storageFailures).toEqual(["Dune.pdf"]);
      expect(names(report).unreadable).toEqual([]);
      expect(names(report).added).toEqual([]);
      expect(report.processed).toBe(1);
      expect(shelf()).toEqual([]);
      expect(await client.files.list()).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("never calls a second copy of a storage-failed file unreadable", async () => {
    const { host, client, library, pickFolder } = setup();
    try {
      const grants = await pickFolder([
        { name: "Dune.pdf", bytes: pdfBytes("dune") },
        { name: "Dune copy.pdf", bytes: pdfBytes("dune") },
      ]);
      const failing = { ...library, loadShelf: () => Promise.reject(new Error("storage down")) };
      const report = await runImport({ client, library: failing }, grants, {
        kind: "folder",
        name: "Library",
      });
      expect(report.storageFailures).toEqual(["Dune.pdf", "Dune copy.pdf"]);
      expect(names(report).unreadable).toEqual([]);
      expect(report.duplicates).toBe(0);
      expect((await client.files.list()).map((item) => item.grant).sort()).toEqual(
        grants.map((item) => item.grant).sort()
      );
    } finally {
      await host.stop();
    }
  });

  it("sorts picked files exactly as it sorts a picked folder", async () => {
    const { host, client, library, pickFolder, pickFiles } = setup();
    try {
      const seed = await pickFolder([{ name: "Seen.pdf", bytes: pdfBytes("seen") }]);
      await runImport({ client, library }, seed, { kind: "folder", name: "Library" });
      const files = [
        { name: "Seen again.pdf", bytes: pdfBytes("seen") },
        { name: "New.epub", bytes: epubBytes("not really a zip") },
        { name: "Twin.pdf", bytes: pdfBytes("twin") },
        { name: "Twin copy.pdf", bytes: pdfBytes("twin") },
        { name: "Store.mobi", bytes: fixture("drm.mobi") },
      ];
      const viaFiles = names(
        await runImport({ client, library }, await pickFiles(files), { kind: "files" })
      );

      const other = setup();
      try {
        const otherSeed = await other.pickFolder([{ name: "Seen.pdf", bytes: pdfBytes("seen") }]);
        await runImport({ client: other.client, library: other.library }, otherSeed, {
          kind: "folder",
          name: "Library",
        });
        const viaFolder = names(
          await runImport(
            { client: other.client, library: other.library },
            await other.pickFolder(files),
            { kind: "folder", name: "Library" }
          )
        );
        expect(viaFiles).toEqual(viaFolder);
        expect(viaFiles).toEqual({
          added: ["Twin.pdf"],
          alreadyOnShelf: ["Seen again.pdf"],
          relinked: [],
          unreadable: ["New.epub:corrupt", "Store.mobi:drm"],
          duplicates: 1,
        });
      } finally {
        await other.host.stop();
      }
    } finally {
      await host.stop();
    }
  });

  it("reports progress after every file, with running counts", async () => {
    const { host, client, library, pickFolder } = setup();
    try {
      const grants = await pickFolder([
        { name: "A.pdf", bytes: pdfBytes("a") },
        { name: "B.pdf", bytes: pdfBytes("b") },
      ]);
      const seen: [number, number][] = [];
      await runImport(
        { client, library },
        grants,
        { kind: "folder", name: "Library" },
        {
          onProgress: (report) => seen.push([report.processed, report.added.length]),
        }
      );
      expect(seen).toEqual([
        [1, 1],
        [2, 2],
      ]);
    } finally {
      await host.stop();
    }
  });

  it("Cancel keeps every Document already added and stops the rest", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const grants = await pickFolder([
        { name: "A.pdf", bytes: pdfBytes("a") },
        { name: "B.pdf", bytes: pdfBytes("b") },
        { name: "C.pdf", bytes: pdfBytes("c") },
        { name: "D.pdf", bytes: pdfBytes("d") },
      ]);
      const controller = new AbortController();
      const report = await runImport(
        { client, library },
        grants,
        { kind: "folder", name: "Library" },
        {
          signal: controller.signal,
          onProgress: (progress) => {
            if (progress.processed === 2) controller.abort();
          },
        }
      );
      expect(report.cancelled).toBe(true);
      expect(report.processed).toBe(2);
      expect(names(report).added).toEqual(["A.pdf", "B.pdf"]);
      expect(
        shelf()
          .map((entry) => entry.title)
          .sort()
      ).toEqual(["A", "B"]);
      expect((await client.files.list()).map((grant) => grant.grant).sort()).toEqual(
        shelf()
          .map((entry) => entry.grant)
          .sort()
      );
    } finally {
      await host.stop();
    }
  });

  it("never loses a Reading Position saved while the Import is writing the Shelf", async () => {
    const { host, client, library, pickFolder, shelf } = setup();
    try {
      const seed = await pickFolder([{ name: "Open.pdf", bytes: pdfBytes("open") }]);
      await runImport({ client, library }, seed, { kind: "folder", name: "Library" });
      const openId = shelf()[0].id;
      const grants = await pickFolder(
        Array.from({ length: 6 }, (_, index) => ({
          name: `Book ${index}.pdf`,
          bytes: pdfBytes(`book ${index}`),
        }))
      );
      const running = runImport({ client, library }, grants, { kind: "folder", name: "Library" });
      await library.updateShelf((current) =>
        current.map((entry) =>
          entry.id === openId ? { ...entry, progress: { fraction: 0.5 } } : entry
        )
      );
      await running;
      expect(shelf()).toHaveLength(7);
      expect(shelf().find((entry) => entry.id === openId)?.progress).toMatchObject({
        fraction: 0.5,
      });
    } finally {
      await host.stop();
    }
  });
});

describe("collisions (#949)", () => {
  const folder = { kind: "folder", name: "Library" } as const;

  async function shelfWithMiddlemarch(ctx: ReturnType<typeof setup>) {
    const { client, library, pickFiles, storage, shelf } = ctx;
    await runImport(
      { client, library },
      await pickFiles([
        { name: "middlemarch.epub", bytes: metaEpub("Middlemarch", "George Eliot", "first") },
      ]),
      { kind: "files" }
    );
    const old = shelf()[0];
    storage.set(positionKey(old.id), { kind: "fixed", page: 3 });
    storage.set(bookmarksKey(old.id), [{ id: "b1" }, { id: "b2" }]);
    storage.set(highlightsKey(old.id), [{ id: "h1" }]);
    await library.updateShelf((rows) =>
      rows.map((row) => ({ ...row, progress: { page: 34, pageCount: 100 }, openedAt: 5 }))
    );
    await library.createCollection("Eliot", old.id);
    return shelf()[0];
  }

  it("compares titles and authors ignoring case, outer spaces, and runs of whitespace", () => {
    expect(collisionKey("  Don  Quijote ", "MIGUEL de\tCervantes")).toBe(
      collisionKey("don quijote", "Miguel de Cervantes")
    );
    expect(collisionKey("Emma", "Austen")).not.toBe(collisionKey("Emma", "Brontë"));
  });

  it("holds a file whose title and author match a Shelf Document but whose Fingerprint differs", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf } = ctx;
    try {
      const old = await shelfWithMiddlemarch(ctx);
      const before = shelf();
      const report = await runImport(
        { client, library },
        await pickFolder([
          {
            name: "middlemarch-illustrated.epub",
            bytes: metaEpub(" middlemarch ", "GEORGE  ELIOT", "second"),
          },
          { name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") },
        ]),
        folder
      );
      expect(report.added).toEqual(["Emma.epub"]);
      expect(report.collisions).toHaveLength(1);
      expect(report.collisions[0]).toMatchObject({
        title: "middlemarch",
        file: { name: "middlemarch-illustrated.epub" },
        existing: {
          id: old.id,
          title: "Middlemarch",
          author: "George Eliot",
          progress: { page: 34, pageCount: 100 },
          removal: { bookmarks: 2, highlights: 1 },
        },
      });
      expect(shelf().filter((row) => row.title.toLowerCase() === "middlemarch")).toEqual(before);
      expect((await client.files.list()).map((grant) => grant.grant)).toContain(
        report.collisions[0].file.grant
      );
      expect(shelf().find((row) => row.title === "Emma")?.author).toBe("Jane Austen");
    } finally {
      await host.stop();
    }
  });

  it("Keep both adds the file as its own Document; Skip leaves the Shelf unchanged and lets the file go", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const files = [
        { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
      ];
      const skipped = await runImport({ client, library }, await pickFolder(files), folder);
      const before = shelf();
      const afterSkip = await applyCollisionChoices({ client, library }, skipped, {
        [skipped.collisions[0].id]: "skip",
      });
      expect(afterSkip.collisions).toEqual([]);
      expect(shelf()).toEqual(before);
      expect((await client.files.list()).map((grant) => grant.grant)).not.toContain(
        skipped.collisions[0].file.grant
      );

      const kept = await runImport({ client, library }, await pickFolder(files), folder);
      const afterKeep = await applyCollisionChoices({ client, library }, kept, {
        [kept.collisions[0].id]: "keep",
      });
      expect(afterKeep.added).toEqual(["middlemarch-2.epub"]);
      expect(shelf()).toHaveLength(2);
      expect(shelf().every((row) => row.title === "Middlemarch")).toBe(true);
      expect(before.every((row) => shelf().some((now) => now.id === row.id))).toBe(true);
    } finally {
      await host.stop();
    }
  });

  it("rejects when a collision's File Grant cannot be released", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      const failure = Object.assign(new Error("denied"), { code: "permission-denied" });
      const failing = {
        ...client,
        files: {
          ...client.files,
          release: async () => {
            throw failure;
          },
        },
      } as ReaderClient;

      await expect(
        applyCollisionChoices({ client: failing, library }, report, {
          [report.collisions[0].id]: "skip",
        })
      ).rejects.toBe(failure);
    } finally {
      await host.stop();
    }
  });

  it("Replace keeps the old Document's Collections and drops its Reading Position, Bookmarks, and Highlights", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf, storage } = ctx;
    try {
      const old = await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "replace",
      });
      expect(next.collisions).toEqual([]);
      const rows = shelf();
      expect(rows).toHaveLength(1);
      expect(rows[0].id).not.toBe(old.id);
      expect(rows[0]).toMatchObject({ title: "Middlemarch", progress: null, coverPending: true });
      expect(rows[0].fingerprint).toBe(report.collisions[0].fingerprint);
      const collections = storage.get(COLLECTIONS_KEY) as Collection[];
      expect(collections.find((item) => item.name === "Eliot")?.documentIds).toEqual([rows[0].id]);
      for (const key of [positionKey(old.id), bookmarksKey(old.id), highlightsKey(old.id)]) {
        expect(storage.has(key)).toBe(false);
      }
      const live = (await client.files.list()).map((grant) => grant.grant);
      expect(live).toEqual([rows[0].grant]);
    } finally {
      await host.stop();
    }
  });

  it("files a folder's added Documents in a Collection named after it, reusing one with that name", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf, storage } = ctx;
    try {
      await library.createCollection("Library");
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") },
          { name: "Dune.pdf", bytes: pdfBytes("dune") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(report.collection).toBe("Library");
      const collections = storage.get(COLLECTIONS_KEY) as Collection[];
      expect(collections).toHaveLength(1);
      expect([...collections[0].documentIds].sort()).toEqual(
        shelf()
          .map((row) => row.id)
          .sort()
      );

      const second = await runImport(
        { client, library },
        await pickFolder(
          [{ name: "Emma 2.epub", bytes: metaEpub("Emma", "Jane Austen", "two") }],
          "Classics"
        ),
        { kind: "folder", name: "Classics", collect: true }
      );
      await applyCollisionChoices({ client, library }, second, {
        [second.collisions[0].id]: "keep",
      });
      const after = storage.get(COLLECTIONS_KEY) as Collection[];
      expect(after.map((item) => item.name)).toEqual(["Library", "Classics"]);
      expect(after[1].documentIds).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("names the folder's Collection only when it filed something, and files a Replace in it", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf, storage } = ctx;
    try {
      const old = await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(report.collection).toBeUndefined();
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "replace",
      });
      expect(next.collection).toBe("Library");
      const replaced = shelf()[0];
      expect(replaced.id).not.toBe(old.id);
      const collections = storage.get(COLLECTIONS_KEY) as Collection[];
      expect(collections.map((item) => [item.name, item.documentIds])).toEqual([
        ["Eliot", [replaced.id]],
        ["Library", [replaced.id]],
      ]);
    } finally {
      await host.stop();
    }
  });

  it("records a folder Collection filing that failed instead of dropping it", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, storage } = ctx;
    try {
      const failing = {
        ...library,
        fileInCollection: async () => {
          throw new Error("collection write failed");
        },
      };
      const report = await runImport(
        { client, library: failing },
        await pickFolder([{ name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") }]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(report.collection).toBeUndefined();
      expect(report.collectionFailed).toBe("Library");
      expect(storage.has(COLLECTIONS_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("records a folder Collection filing that failed while resolving collisions", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      const failing = {
        ...library,
        fileInCollection: async () => {
          throw new Error("collection write failed");
        },
      };
      const next = await applyCollisionChoices({ client, library: failing }, report, {
        [report.collisions[0].id]: "keep",
      });
      expect(next.collection).toBeUndefined();
      expect(next.collectionFailed).toBe("Library");
    } finally {
      await host.stop();
    }
  });

  it("clears the Collection name when a later filing fails", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await library.createCollection("Library");
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") },
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(report.collection).toBe("Library");
      expect(report.collectionFailed).toBeUndefined();
      const failing = {
        ...library,
        fileInCollection: async () => {
          throw new Error("collection write failed");
        },
      };
      const next = await applyCollisionChoices({ client, library: failing }, report, {
        [report.collisions[0].id]: "keep",
      });
      expect(next.collection).toBeUndefined();
      expect(next.collectionFailed).toBe("Library");
    } finally {
      await host.stop();
    }
  });

  it("clears the filing failure when a later filing succeeds", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const failing = {
        ...library,
        fileInCollection: async () => {
          throw new Error("collection write failed");
        },
      };
      const report = await runImport(
        { client, library: failing },
        await pickFolder([
          { name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") },
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(report.collection).toBeUndefined();
      expect(report.collectionFailed).toBe("Library");
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "keep",
      });
      expect(next.collection).toBe("Library");
      expect(next.collectionFailed).toBeUndefined();
    } finally {
      await host.stop();
    }
  });

  it("records no filing outcome when nothing was added or Collection filing is off", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const collided = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        { kind: "folder", name: "Library", collect: true }
      );
      expect(collided.collection).toBeUndefined();
      expect(collided.collectionFailed).toBeUndefined();
      const notCollected = await runImport(
        { client, library },
        await pickFolder([{ name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") }]),
        { kind: "folder", name: "Library" }
      );
      expect(notCollected.collection).toBeUndefined();
      expect(notCollected.collectionFailed).toBeUndefined();
    } finally {
      await host.stop();
    }
  });

  it("Replace adds the file as its own Document when the old one left the Shelf meanwhile", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder, shelf } = ctx;
    try {
      const old = await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      await library.removeFromShelf(old.id);
      expect(await library.replaceDocument(old.id, { ...old, id: "other" })).toBe(false);
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "replace",
      });
      expect(next.added).toEqual(["middlemarch-2.epub"]);
      expect(shelf().map((row) => row.fingerprint)).toEqual([report.collisions[0].fingerprint]);
    } finally {
      await host.stop();
    }
  });

  it("names a file whose Shelf write failed while applying a choice as a storage failure and lets its grant go", async () => {
    const storage = new FlakyStorage();
    const ctx = setup(storage);
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      const grant = report.collisions[0].file.grant;
      storage.failSets = 1;
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "keep",
      });
      expect(next.storageFailures).toEqual(["middlemarch-2.epub"]);
      expect(next.unreadable).toEqual([]);
      expect(next.collisions).toEqual([]);
      expect((await client.files.list()).map((item) => item.grant)).not.toContain(grant);
      expect(storage.get(SHELF_KEY)).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("names a file whose replace failed as a storage failure", async () => {
    const storage = new FlakyStorage();
    const ctx = setup(storage);
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      storage.failSets = 1;
      const next = await applyCollisionChoices({ client, library }, report, {
        [report.collisions[0].id]: "replace",
      });
      expect(next.storageFailures).toEqual(["middlemarch-2.epub"]);
      expect(next.unreadable).toEqual([]);
      expect(next.added).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("still contains a failure that is not a Shelf failure as unreadable", async () => {
    const ctx = setup();
    const { host, client, library, pickFolder } = ctx;
    try {
      await shelfWithMiddlemarch(ctx);
      const report = await runImport(
        { client, library },
        await pickFolder([
          { name: "middlemarch-2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "second") },
        ]),
        folder
      );
      const next = await applyCollisionChoices(
        {
          client,
          library,
          now: () => {
            throw new Error("clock failed");
          },
        },
        report,
        { [report.collisions[0].id]: "replace" }
      );
      expect(next.unreadable).toEqual([{ name: "middlemarch-2.epub", reason: "unreadable" }]);
      expect(next.storageFailures).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("fileInCollection writes nothing for a blank name or ids not on the Shelf", async () => {
    const { host, library, storage } = setup();
    try {
      await library.fileInCollection("   ", ["doc-1"]);
      await library.fileInCollection("Library", ["not-on-shelf"]);
      expect(storage.has(COLLECTIONS_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("does not file anything when the author left the option off", async () => {
    const { host, client, library, pickFolder, storage } = setup();
    try {
      await runImport(
        { client, library },
        await pickFolder([{ name: "Emma.epub", bytes: metaEpub("Emma", "Jane Austen") }]),
        folder
      );
      expect(storage.has(COLLECTIONS_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });
});

describe("createImporter() collisions (#949)", () => {
  it("applies only when every collision has a choice, and apply to all sets every row", async () => {
    const ctx = setup();
    const { host, client, library, pickFiles, pickFolder, shelf } = ctx;
    try {
      await runImport(
        { client, library },
        await pickFiles([
          { name: "a.epub", bytes: metaEpub("Middlemarch", "George Eliot", "a") },
          { name: "b.epub", bytes: metaEpub("Dracula", "Bram Stoker", "a") },
        ]),
        { kind: "files" }
      );
      const importer = createImporter({ client, library });
      importer.start(
        await pickFolder([
          { name: "a2.epub", bytes: metaEpub("Middlemarch", "George Eliot", "b") },
          { name: "b2.epub", bytes: metaEpub("Dracula", "Bram Stoker", "b") },
        ]),
        { kind: "folder", name: "Library" }
      );
      await importer.idle();
      const [first, second] = importer.state?.report.collisions ?? [];
      expect(second).toBeDefined();

      expect(await importer.resolve({ [first.id]: "skip" })).toBe(false);
      importer.dismiss();
      expect(importer.state?.report.collisions).toHaveLength(2);
      expect(importer.start([], { kind: "files" })).toBe(false);

      expect(await importer.resolve({ [first.id]: "keep", [second.id]: "keep" })).toBe(true);
      expect(importer.state?.report.collisions).toEqual([]);
      expect(shelf()).toHaveLength(4);
      importer.dismiss();
      expect(importer.state).toBeNull();
    } finally {
      await host.stop();
    }
  });
});
