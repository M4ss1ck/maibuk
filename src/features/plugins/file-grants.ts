/**
 * The seam a Plugin File Grant store fills (ADR 0036). A File Grant is a
 * device-local handle to a file the author picked, scoped by Plugin id: a grant
 * id from one Plugin never names another Plugin's file, and the host reads the
 * bytes in ranges, never handing a path to a Plugin. Grants live outside the
 * Library, so Backups, Database Files, and Sync never carry them.
 *
 * The app registers `createMemoryPluginFileGrantStore()` at startup, so a store
 * is always present. The desktop Rust-backed store and the web File System
 * Access store register themselves here later; each keeps its own device-local
 * record and reads through it.
 *
 * Removal, revoking `files:pick`, and Reset settings end grants through this
 * seam, so the orchestrator never reaches into a platform store directly.
 */

import type { PluginBroker } from "@/features/plugins/types";
import type {
  PluginDroppedFile,
  PluginFileGrant,
  PluginFileGrantStore,
  PluginFileStat,
  PluginFolderPick,
} from "@/lib/platform/types";
import { hasPluginFileExtension, uniqueGrants } from "@/lib/platform/plugin-file-extensions";
import type { PluginApiMethods } from "@/plugin-sdk/api.generated";
import { PluginApiError } from "@/plugin-sdk/protocol";

export type {
  PluginDroppedFile,
  PluginFileGrant,
  PluginFileGrantStore,
  PluginFileStat,
  PluginFolderPick,
} from "@/lib/platform/types";

let installedStore: PluginFileGrantStore | null = null;

/** Registers the store the handlers and Reset settings read; null clears it. */
export function registerPluginFileGrantStore(store: PluginFileGrantStore | null): void {
  installedStore = store;
}

/** The registered store, or null when none is. */
export function getPluginFileGrantStore(): PluginFileGrantStore | null {
  return installedStore;
}

/** One file a test hands the memory store's next `pick`, or seeds it with. */
export interface MemoryPluginFileGrantFile {
  name: string;
  bytes: Uint8Array;
  /** Milliseconds since the Unix epoch; defaults to when the grant is created. */
  modified?: number;
}

/** A folder a test hands the memory store's next `pickFolder`: its name and every file in it. */
export interface MemoryPluginFileGrantFolder {
  name: string;
  /** Every file in the folder and its subfolders, in walk order, matching or not. */
  files: readonly MemoryPluginFileGrantFile[];
}

/** A seeded grant: the file, already granted to one Plugin. */
export interface MemoryPluginFileGrantSeed extends MemoryPluginFileGrantFile {
  pluginId: string;
}

/** The memory store, with the test-only hooks a Plugin test drives it with. */
export interface MemoryPluginFileGrantStore extends PluginFileGrantStore {
  /** Queues the file the Plugin's next `pick` returns; null means the author cancelled. */
  queuePick(pluginId: string, file: MemoryPluginFileGrantFile | null): void;
  /**
   * Queues the files the Plugin's next `pickMany` returns, in dialog order;
   * null means the author cancelled, and an empty list picks nothing.
   */
  queueFilesPick(pluginId: string, files: readonly MemoryPluginFileGrantFile[] | null): void;
  /** Queues the folder the Plugin's next `pickFolder` returns; null means the author cancelled. */
  queueFolderPick(pluginId: string, folder: MemoryPluginFileGrantFolder | null): void;
  /** Makes the file behind `grant` unreadable: `read` and `stat` throw `file-missing`. */
  setMissing(grant: string): void;
}

interface GrantRecord {
  id: string;
  pluginId: string;
  name: string;
  bytes: Uint8Array;
  modified: number;
}

function fileMissing(): PluginApiError {
  return new PluginApiError({
    code: "file-missing",
    message: "The file behind this File Grant is gone or unreadable",
  });
}

/** Drops still being delivered, per Plugin, so a second one never overtakes the first. */
const dropChains = new Map<string, Promise<unknown>>();

/**
 * Delivers one drop to a Plugin that is subscribed to `files.dropped` and
 * holds `files:pick`: mints one File Grant per dropped file through the store,
 * then emits the event with the grants it minted. Resolves with whether the
 * event reached the Plugin; false when it would not (the broker's `accepts`
 * says so) without minting anything. Deliveries for one Plugin run strictly in
 * call order, so two quick drops arrive in the order the author made them, and
 * a mint that throws emits nothing and leaves the chain running.
 */
export function deliverPluginFileDrop(
  target: {
    pluginId: string;
    page: string;
    broker: Pick<PluginBroker, "accepts" | "emit">;
    store: PluginFileGrantStore;
  },
  files: readonly PluginDroppedFile[]
): Promise<boolean> {
  if (!target.broker.accepts("files.dropped")) return Promise.resolve(false);
  const previous = dropChains.get(target.pluginId) ?? Promise.resolve();
  const run = previous.then(async () => {
    let grants: PluginFileGrant[];
    try {
      grants = await target.store.drop(target.pluginId, files);
    } catch {
      return false;
    }
    return target.broker.emit("files.dropped", { page: target.page, grants });
  });
  // A drop that fails must not block the ones behind it.
  dropChains.set(
    target.pluginId,
    run.catch(() => false)
  );
  return run;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/**
 * The default session-only store: grants and their bytes live in memory, scoped
 * per Plugin. A test seeds files or queues picks, so it never needs a real
 * dialog or a platform store.
 */
/**
 * Answers `files.pick` from a store: `folder` wins over `multiple`, so a call
 * with both is a folder pick. The app's handlers and the Plugin test kit share it.
 */
export function pickPluginFiles(
  store: PluginFileGrantStore,
  pluginId: string,
  { extensions, folder, multiple }: PluginApiMethods["files.pick"]["input"]
): Promise<PluginApiMethods["files.pick"]["output"]> {
  if (folder) return store.pickFolder(pluginId, extensions);
  if (multiple) {
    return store
      .pickMany(pluginId, extensions)
      .then((grants) => (grants === null ? null : { grants }));
  }
  return store.pick(pluginId, extensions);
}

export function createMemoryPluginFileGrantStore(
  seed: readonly MemoryPluginFileGrantSeed[] = []
): MemoryPluginFileGrantStore {
  const byPlugin = new Map<string, Map<string, GrantRecord>>();
  const queues = new Map<string, (MemoryPluginFileGrantFile | null)[]>();
  const folderQueues = new Map<string, (MemoryPluginFileGrantFolder | null)[]>();
  const filesQueues = new Map<string, (readonly MemoryPluginFileGrantFile[] | null)[]>();
  const missing = new Set<string>();
  let nextGrant = 1;

  function grantsOf(pluginId: string): Map<string, GrantRecord> {
    let grants = byPlugin.get(pluginId);
    if (!grants) {
      grants = new Map<string, GrantRecord>();
      byPlugin.set(pluginId, grants);
    }
    return grants;
  }

  function requireGrant(pluginId: string, grant: string): GrantRecord {
    const record = byPlugin.get(pluginId)?.get(grant);
    if (!record || missing.has(grant)) throw fileMissing();
    return record;
  }

  function addGrant(pluginId: string, file: MemoryPluginFileGrantFile): PluginFileGrant {
    const existing = [...grantsOf(pluginId).values()].find(
      (record) => record.name === file.name && sameBytes(record.bytes, file.bytes)
    );
    if (existing) {
      missing.delete(existing.id);
      return { grant: existing.id, name: existing.name, size: existing.bytes.length };
    }
    const id = `grant-${nextGrant}`;
    nextGrant += 1;
    grantsOf(pluginId).set(id, {
      id,
      pluginId,
      name: file.name,
      bytes: file.bytes,
      modified: file.modified ?? Date.now(),
    });
    return { grant: id, name: file.name, size: file.bytes.length };
  }

  for (const entry of seed) addGrant(entry.pluginId, entry);

  return {
    queuePick(pluginId, file): void {
      const queue = queues.get(pluginId) ?? [];
      queue.push(file);
      queues.set(pluginId, queue);
    },
    queueFolderPick(pluginId, folder): void {
      const queue = folderQueues.get(pluginId) ?? [];
      queue.push(folder);
      folderQueues.set(pluginId, queue);
    },
    queueFilesPick(pluginId, files): void {
      const queue = filesQueues.get(pluginId) ?? [];
      queue.push(files);
      filesQueues.set(pluginId, queue);
    },
    setMissing(grant): void {
      missing.add(grant);
    },
    async pick(pluginId, _extensions): Promise<PluginFileGrant | null> {
      const file = queues.get(pluginId)?.shift() ?? null;
      if (file === null) return null;
      return addGrant(pluginId, file);
    },
    async pickMany(pluginId, extensions): Promise<PluginFileGrant[] | null> {
      const files = filesQueues.get(pluginId)?.shift() ?? null;
      if (files === null || files.length === 0) return null;
      return uniqueGrants(
        files
          .filter((file) => hasPluginFileExtension(file.name, extensions))
          .map((file) => addGrant(pluginId, file))
      );
    },
    async pickFolder(pluginId, extensions): Promise<PluginFolderPick | null> {
      const folder = folderQueues.get(pluginId)?.shift() ?? null;
      if (folder === null) return null;
      const grants = uniqueGrants(
        folder.files
          .filter((file) => hasPluginFileExtension(file.name, extensions))
          .map((file) => addGrant(pluginId, file))
      );
      return { folder: folder.name, grants };
    },
    async drop(pluginId, files: readonly PluginDroppedFile[]): Promise<PluginFileGrant[]> {
      const grants: PluginFileGrant[] = [];
      for (const entry of files) {
        // A path names a file only this device's own store can open; the memory
        // store has no desktop behind it, so it leaves those out.
        if ("path" in entry) continue;
        try {
          const bytes = new Uint8Array(await entry.file.arrayBuffer());
          grants.push(
            addGrant(pluginId, {
              name: entry.file.name,
              bytes,
              modified: entry.file.lastModified,
            })
          );
        } catch {
          // A File the browser cannot read is not one this store can grant.
        }
      }
      return grants;
    },
    async read(pluginId, grant, offset, length): Promise<ArrayBuffer> {
      const record = requireGrant(pluginId, grant);
      const start = Math.min(offset, record.bytes.length);
      const end = Math.min(start + length, record.bytes.length);
      const bytes = new ArrayBuffer(end - start);
      new Uint8Array(bytes).set(record.bytes.subarray(start, end));
      return bytes;
    },
    async stat(pluginId, grant): Promise<PluginFileStat> {
      const record = requireGrant(pluginId, grant);
      return { name: record.name, size: record.bytes.length, modified: record.modified };
    },
    async requestAccess(pluginId, grant): Promise<boolean> {
      const record = byPlugin.get(pluginId)?.get(grant);
      if (!record) throw fileMissing();
      // The memory store has no browser to ask, so a live grant is readable.
      return !missing.has(grant);
    },
    async release(pluginId, grant): Promise<void> {
      // A grant whose file is gone still ends here: the author removed a
      // Missing Document from the Shelf.
      const record = byPlugin.get(pluginId)?.get(grant);
      if (!record) throw fileMissing();
      byPlugin.get(pluginId)?.delete(grant);
      missing.delete(grant);
    },
    async list(pluginId): Promise<PluginFileGrant[]> {
      return [...(byPlugin.get(pluginId)?.values() ?? [])].map((record) => ({
        grant: record.id,
        name: record.name,
        size: record.bytes.length,
      }));
    },
    async clearPlugin(pluginId): Promise<void> {
      for (const grant of byPlugin.get(pluginId)?.keys() ?? []) {
        missing.delete(grant);
      }
      byPlugin.delete(pluginId);
      queues.delete(pluginId);
      folderQueues.delete(pluginId);
      filesQueues.delete(pluginId);
    },
    async clearAll(): Promise<void> {
      byPlugin.clear();
      queues.clear();
      folderQueues.clear();
      filesQueues.clear();
      missing.clear();
    },
  };
}
