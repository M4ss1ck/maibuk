import { hasPluginFileExtension, uniqueGrants } from "@/lib/platform/plugin-file-extensions";
import type {
  PluginDroppedFile,
  PluginFileGrant,
  PluginFileGrantStore,
  PluginFileStat,
  PluginFolderPick,
} from "@/lib/platform/types";
import { PluginApiError } from "@/plugin-sdk/protocol";

const DB_NAME = "maibuk-plugin-file-grants";
const STORE_NAME = "grants";

type GrantPermission = "denied" | "granted" | "prompt";

interface StoredFileGrant {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<File>;
  isSameEntry(other: StoredFileGrant): Promise<boolean>;
  queryPermission?(descriptor: { mode: "read" }): Promise<GrantPermission>;
  requestPermission?(descriptor: { mode: "read" }): Promise<GrantPermission>;
}

interface OpenFilePickerOptions {
  multiple: boolean;
  excludeAcceptAllOption: boolean;
  types: {
    description: string;
    accept: Record<string, string[]>;
  }[];
}

interface StoredDirectoryHandle {
  readonly kind: "directory";
  readonly name: string;
  values(): AsyncIterable<StoredFileGrant | StoredDirectoryHandle>;
}

type ShowOpenFilePicker = (options: OpenFilePickerOptions) => Promise<StoredFileGrant[]>;
type ShowDirectoryPicker = (options: { mode: "read" }) => Promise<StoredDirectoryHandle>;

export interface WebPluginFileGrantDeps {
  showOpenFilePicker?: ShowOpenFilePicker;
  showDirectoryPicker?: ShowDirectoryPicker;
  indexedDB?: IDBFactory;
  pickWithInput?: (extensions: readonly string[]) => Promise<File | null>;
  pickManyWithInput?: (extensions: readonly string[]) => Promise<File[] | null>;
  pickFolderWithInput?: () => Promise<File[] | null>;
  randomId?: () => string;
}

interface PersistedGrant {
  pluginId: string;
  grant: string;
  name: string;
  handle: StoredFileGrant;
}

interface SessionGrant {
  pluginId: string;
  grant: string;
  name: string;
  file: File;
}

function fileMissing(): PluginApiError {
  return new PluginApiError({
    code: "file-missing",
    message: "The file behind this File Grant is gone or unreadable",
  });
}

function internalError(): PluginApiError {
  return new PluginApiError({
    code: "internal-error",
    message: "The File Grant could not be removed from this device",
  });
}

function userActionRequired(): PluginApiError {
  return new PluginApiError({
    code: "user-action-required",
    message: "The browser opens its file picker only after a click or key press",
  });
}

function needsPermission(): PluginApiError {
  return new PluginApiError({
    code: "file-needs-permission",
    message: "The browser needs the author's permission before this File Grant can be read",
  });
}

function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error
    ? String((error as { name: unknown }).name)
    : "";
}

function grantKey(pluginId: string, grant: string): string {
  return `${pluginId}\u0000${grant}`;
}

function windowPicker(): ShowOpenFilePicker | null {
  const picker = (globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  return typeof picker === "function" ? (picker as ShowOpenFilePicker).bind(globalThis) : null;
}

function windowDirectoryPicker(): ShowDirectoryPicker | null {
  const picker = (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  return typeof picker === "function" ? (picker as ShowDirectoryPicker).bind(globalThis) : null;
}

function pickFilesWithFileInput(
  extensions: readonly string[],
  multiple: boolean
): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = extensions.map((extension) => `.${extension}`).join(",");
    input.multiple = multiple;
    input.style.display = "none";
    document.body.append(input);

    let settled = false;
    const finish = (files: File[] | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    const chosen = (): File[] => Array.from(input.files ?? []);

    input.addEventListener("change", () => finish(chosen().length > 0 ? chosen() : null), {
      once: true,
    });
    input.addEventListener("cancel", () => finish(null), { once: true });
    window.addEventListener(
      "focus",
      () => {
        setTimeout(() => finish(chosen().length > 0 ? chosen() : null), 0);
      },
      { once: true }
    );
    input.click();
  });
}

function pickWithFileInput(extensions: readonly string[]): Promise<File | null> {
  return pickFilesWithFileInput(extensions, false).then((files) => files?.[0] ?? null);
}

function pickFolderWithFileInput(): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.webkitdirectory = true;
    input.multiple = true;
    input.style.display = "none";
    document.body.append(input);

    let settled = false;
    const finish = (files: File[] | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };

    input.addEventListener("change", () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => finish(null), { once: true });
    window.addEventListener(
      "focus",
      () => {
        setTimeout(() => {
          const files = Array.from(input.files ?? []);
          finish(files.length > 0 ? files : null);
        }, 0);
      },
      { once: true }
    );
    input.click();
  });
}

function isPersistedGrant(value: unknown): value is PersistedGrant {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.pluginId === "string" &&
    typeof record.grant === "string" &&
    typeof record.name === "string" &&
    typeof record.handle === "object" &&
    record.handle !== null
  );
}

export function createWebPluginFileGrantStore(
  deps: WebPluginFileGrantDeps = {}
): PluginFileGrantStore {
  const session = new Map<string, SessionGrant>();
  const randomId = deps.randomId ?? (() => crypto.randomUUID());
  const pickWithInput = deps.pickWithInput ?? pickWithFileInput;
  const pickManyWithInput =
    deps.pickManyWithInput ?? ((extensions) => pickFilesWithFileInput(extensions, true));
  const pickFolderWithInput = deps.pickFolderWithInput ?? pickFolderWithFileInput;

  function factory(): IDBFactory | undefined {
    return deps.indexedDB ?? globalThis.indexedDB;
  }

  function openDatabase(): Promise<IDBDatabase> {
    const idb = factory();
    if (!idb) return Promise.reject(new Error("IndexedDB is unavailable"));
    return new Promise((resolve, reject) => {
      const request = idb.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open IndexedDB"));
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function request<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await openDatabase();
    try {
      return await new Promise<T>((resolve, reject) => {
        const op = run(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME));
        op.onsuccess = () => resolve(op.result);
        op.onerror = () => reject(op.error ?? new Error("IndexedDB request failed"));
      });
    } finally {
      db.close();
    }
  }

  async function write(run: (store: IDBObjectStore) => void): Promise<boolean> {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction(STORE_NAME, "readwrite");
          run(transaction.objectStore(STORE_NAME));
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }
      return true;
    } catch {
      return false;
    }
  }

  async function recordsOf(pluginId: string): Promise<PersistedGrant[]> {
    try {
      const all = await request<unknown[]>("readonly", (store) => store.getAll());
      return all.filter(
        (record): record is PersistedGrant =>
          isPersistedGrant(record) && record.pluginId === pluginId
      );
    } catch {
      return [];
    }
  }

  async function findRecord(pluginId: string, grant: string): Promise<PersistedGrant | null> {
    const records = await recordsOf(pluginId);
    return records.find((record) => record.grant === grant) ?? null;
  }

  async function findSameEntry(
    pluginId: string,
    handle: StoredFileGrant
  ): Promise<PersistedGrant | null> {
    for (const record of await recordsOf(pluginId)) {
      try {
        if (await record.handle.isSameEntry(handle)) return record;
      } catch {}
    }
    return null;
  }

  async function fileSize(handle: StoredFileGrant): Promise<number> {
    try {
      return (await handle.getFile()).size;
    } catch {
      return 0;
    }
  }

  async function permittedSize(handle: StoredFileGrant): Promise<number> {
    if (typeof handle.queryPermission === "function") {
      try {
        if ((await handle.queryPermission({ mode: "read" })) !== "granted") return 0;
      } catch {
        return 0;
      }
    }
    return fileSize(handle);
  }

  async function fileFromHandle(handle: StoredFileGrant): Promise<File> {
    if (typeof handle.queryPermission === "function") {
      let permission: GrantPermission = "granted";
      try {
        permission = await handle.queryPermission({ mode: "read" });
      } catch {}
      if (permission !== "granted") throw needsPermission();
    }
    try {
      return await handle.getFile();
    } catch {
      throw fileMissing();
    }
  }

  async function fileOf(pluginId: string, grant: string): Promise<File> {
    const sessionGrant = session.get(grantKey(pluginId, grant));
    if (sessionGrant) return sessionGrant.file;
    const record = await findRecord(pluginId, grant);
    if (!record) throw fileMissing();
    return fileFromHandle(record.handle);
  }

  async function rememberSessionFile(
    pluginId: string,
    grant: string,
    handle: StoredFileGrant
  ): Promise<void> {
    try {
      const file = await handle.getFile();
      session.set(grantKey(pluginId, grant), { pluginId, grant, name: handle.name, file });
    } catch {}
  }

  async function grantHandle(pluginId: string, handle: StoredFileGrant): Promise<PluginFileGrant> {
    const size = await fileSize(handle);
    const existing = await findSameEntry(pluginId, handle);
    if (existing) return { grant: existing.grant, name: existing.name, size };

    const grant = randomId();
    const record: PersistedGrant = { pluginId, grant, name: handle.name, handle };
    const persisted = await write((store) => store.put(record, grantKey(pluginId, grant)));
    if (!persisted) await rememberSessionFile(pluginId, grant, handle);
    return { grant, name: handle.name, size };
  }

  function sessionGrant(pluginId: string, file: File): PluginFileGrant {
    for (const entry of session.values()) {
      if (entry.pluginId !== pluginId) continue;
      if (
        entry.file.name === file.name &&
        entry.file.size === file.size &&
        entry.file.lastModified === file.lastModified
      ) {
        return { grant: entry.grant, name: entry.name, size: entry.file.size };
      }
    }
    const grant = randomId();
    session.set(grantKey(pluginId, grant), { pluginId, grant, name: file.name, file });
    return { grant, name: file.name, size: file.size };
  }

  async function pickHandles(
    extensions: readonly string[],
    showOpenFilePicker: ShowOpenFilePicker,
    multiple: boolean
  ): Promise<StoredFileGrant[] | null> {
    try {
      return await showOpenFilePicker({
        multiple,
        excludeAcceptAllOption: false,
        types: [
          {
            description: "Documents",
            accept: {
              "application/octet-stream": extensions.map((extension) => `.${extension}`),
            },
          },
        ],
      });
    } catch (error) {
      if (errorName(error) === "AbortError") return null;
      if (errorName(error) === "NotAllowedError") throw userActionRequired();
      throw error;
    }
  }

  async function pickHandle(
    pluginId: string,
    extensions: readonly string[],
    showOpenFilePicker: ShowOpenFilePicker
  ): Promise<PluginFileGrant | null> {
    const handles = await pickHandles(extensions, showOpenFilePicker, false);
    const handle = handles?.[0];
    if (!handle) return null;

    return grantHandle(pluginId, handle);
  }

  async function pickHandleMany(
    pluginId: string,
    extensions: readonly string[],
    showOpenFilePicker: ShowOpenFilePicker
  ): Promise<PluginFileGrant[] | null> {
    const handles = await pickHandles(extensions, showOpenFilePicker, true);
    if (!handles || handles.length === 0) return null;

    const grants: PluginFileGrant[] = [];
    for (const handle of handles) grants.push(await grantHandle(pluginId, handle));
    return uniqueGrants(grants);
  }

  async function grantFolderEntry(
    pluginId: string,
    entry: StoredFileGrant
  ): Promise<PluginFileGrant> {
    try {
      return await grantHandle(pluginId, entry);
    } catch {
      return sessionGrant(pluginId, await entry.getFile());
    }
  }

  async function grantFolderFiles(
    pluginId: string,
    extensions: readonly string[],
    directory: StoredDirectoryHandle,
    grants: PluginFileGrant[]
  ): Promise<void> {
    for await (const entry of directory.values()) {
      if (entry.kind === "directory") {
        await grantFolderFiles(pluginId, extensions, entry, grants);
        continue;
      }
      if (!hasPluginFileExtension(entry.name, extensions)) continue;
      grants.push(await grantFolderEntry(pluginId, entry));
    }
  }

  async function pickDirectory(
    pluginId: string,
    extensions: readonly string[],
    showDirectoryPicker: ShowDirectoryPicker
  ): Promise<PluginFolderPick | null> {
    let directory: StoredDirectoryHandle;
    try {
      directory = await showDirectoryPicker({ mode: "read" });
    } catch (error) {
      if (errorName(error) === "AbortError") return null;
      if (errorName(error) === "NotAllowedError") throw userActionRequired();
      throw error;
    }

    const grants: PluginFileGrant[] = [];
    await grantFolderFiles(pluginId, extensions, directory, grants);
    return { folder: directory.name, grants: uniqueGrants(grants) };
  }

  async function pickFolderSessionOnly(
    pluginId: string,
    extensions: readonly string[]
  ): Promise<PluginFolderPick | null> {
    const files = await pickFolderWithInput();
    if (!files) return null;

    const grants = uniqueGrants(
      files
        .filter((file) => hasPluginFileExtension(file.name, extensions))
        .map((file) => sessionGrant(pluginId, file))
    );
    const folder = files[0]?.webkitRelativePath.split("/")[0] ?? "";
    return { folder, grants };
  }

  async function pickSessionOnly(
    pluginId: string,
    extensions: readonly string[]
  ): Promise<PluginFileGrant | null> {
    const file = await pickWithInput(extensions);
    if (!file) return null;
    return sessionGrant(pluginId, file);
  }

  async function pickSessionOnlyMany(
    pluginId: string,
    extensions: readonly string[]
  ): Promise<PluginFileGrant[] | null> {
    const files = await pickManyWithInput(extensions);
    if (!files || files.length === 0) return null;

    return uniqueGrants(files.map((file) => sessionGrant(pluginId, file)));
  }

  return {
    async pick(pluginId, extensions): Promise<PluginFileGrant | null> {
      const showOpenFilePicker = deps.showOpenFilePicker ?? windowPicker();
      if (showOpenFilePicker) return pickHandle(pluginId, extensions, showOpenFilePicker);
      return pickSessionOnly(pluginId, extensions);
    },

    async pickMany(pluginId, extensions): Promise<PluginFileGrant[] | null> {
      const showOpenFilePicker = deps.showOpenFilePicker ?? windowPicker();
      if (showOpenFilePicker) return pickHandleMany(pluginId, extensions, showOpenFilePicker);
      return pickSessionOnlyMany(pluginId, extensions);
    },

    async pickFolder(pluginId, extensions): Promise<PluginFolderPick | null> {
      const showDirectoryPicker = deps.showDirectoryPicker ?? windowDirectoryPicker();
      if (showDirectoryPicker) return pickDirectory(pluginId, extensions, showDirectoryPicker);
      return pickFolderSessionOnly(pluginId, extensions);
    },

    async drop(pluginId, files: readonly PluginDroppedFile[]): Promise<PluginFileGrant[]> {
      const grants: PluginFileGrant[] = [];
      for (const entry of files) {
        if ("path" in entry) continue;
        const handle = entry.handle === null ? null : await entry.handle.catch(() => null);
        if (handle?.kind === "file") {
          try {
            grants.push(await grantHandle(pluginId, handle as unknown as StoredFileGrant));
            continue;
          } catch {}
        }
        grants.push(sessionGrant(pluginId, entry.file));
      }
      return grants;
    },

    async read(pluginId, grant, offset, length): Promise<ArrayBuffer> {
      const file = await fileOf(pluginId, grant);
      return file.slice(offset, offset + length).arrayBuffer();
    },

    async stat(pluginId, grant): Promise<PluginFileStat> {
      const file = await fileOf(pluginId, grant);
      return { name: file.name, size: file.size, modified: file.lastModified };
    },

    async requestAccess(pluginId, grant): Promise<boolean> {
      const sessionGrant = session.get(grantKey(pluginId, grant));
      if (sessionGrant) return true;
      const record = await findRecord(pluginId, grant);
      if (!record) throw fileMissing();
      if (typeof record.handle.requestPermission !== "function") return true;
      try {
        return (await record.handle.requestPermission({ mode: "read" })) === "granted";
      } catch {
        return false;
      }
    },

    async release(pluginId, grant): Promise<void> {
      const key = grantKey(pluginId, grant);
      if (!session.has(key) && !(await findRecord(pluginId, grant))) throw fileMissing();
      session.delete(key);
      const removed = await write((store) => {
        store.delete(key);
      });
      if (!removed) throw internalError();
    },

    async list(pluginId): Promise<PluginFileGrant[]> {
      const grants: PluginFileGrant[] = [];
      for (const entry of session.values()) {
        if (entry.pluginId !== pluginId) continue;
        grants.push({ grant: entry.grant, name: entry.name, size: entry.file.size });
      }
      for (const record of await recordsOf(pluginId)) {
        if (session.has(grantKey(pluginId, record.grant))) continue;
        grants.push({
          grant: record.grant,
          name: record.name,
          size: await permittedSize(record.handle),
        });
      }
      return grants;
    },

    async clearPlugin(pluginId): Promise<void> {
      for (const [key, entry] of [...session]) {
        if (entry.pluginId === pluginId) session.delete(key);
      }
      const records = await recordsOf(pluginId);
      if (records.length === 0) return;
      await write((store) => {
        for (const record of records) store.delete(grantKey(record.pluginId, record.grant));
      });
    },

    async clearAll(): Promise<void> {
      session.clear();
      await write((store) => {
        store.clear();
      });
    },
  };
}
