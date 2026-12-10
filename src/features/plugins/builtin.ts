import { IS_WEB } from "@/lib/platform/target";
import type {
  BuiltInPlugin,
  BuiltInPluginIndexEntry,
  BuiltInPluginSource,
  PluginFolderFile,
  PluginManifest,
} from "@/features/plugins/types";

export const E2E_BUILTIN_PLUGINS_DB = "maibuk-e2e-built-in-plugins";
export const E2E_BUILTIN_PLUGINS_STORE = "seed";
export const E2E_BUILTIN_PLUGINS_RECORD = "list";

interface E2EBuiltInFile {
  path: string;
  bytes: Uint8Array;
}

interface E2EBuiltInSeed {
  id: string;
  manifest: PluginManifest;
  hash: string;
  files?: E2EBuiltInFile[];
}

function isSeed(value: unknown): value is E2EBuiltInSeed {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.hash === "string" &&
    typeof record.manifest === "object" &&
    record.manifest !== null
  );
}

function seedFile(entry: E2EBuiltInFile): PluginFolderFile | null {
  const { path, bytes } = entry;
  if (typeof path !== "string" || !ArrayBuffer.isView(bytes)) return null;
  return { path, bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
}

function seedFiles(files: unknown): PluginFolderFile[] {
  if (!Array.isArray(files)) return [];
  return files.flatMap((entry) => {
    const file =
      typeof entry === "object" && entry !== null ? seedFile(entry as E2EBuiltInFile) : null;
    return file === null ? [] : [file];
  });
}

async function readE2EBuiltIns(): Promise<BuiltInPlugin[]> {
  if (import.meta.env.VITE_E2E_BUILTIN_SEED !== "1") return [];
  if (typeof indexedDB === "undefined") return [];
  try {
    return decodeE2EBuiltIns(await readE2ESeedRecord());
  } catch {
    return [];
  }
}

function readE2ESeedRecord(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(E2E_BUILTIN_PLUGINS_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(E2E_BUILTIN_PLUGINS_STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db
        .transaction(E2E_BUILTIN_PLUGINS_STORE, "readonly")
        .objectStore(E2E_BUILTIN_PLUGINS_STORE)
        .get(E2E_BUILTIN_PLUGINS_RECORD);
      read.onsuccess = () => {
        db.close();
        resolve(read.result);
      };
      read.onerror = () => {
        db.close();
        reject(read.error);
      };
    };
  });
}

let e2eSeedOnce: Promise<BuiltInPlugin[]> | null = null;

function e2eSeedOnceList(): Promise<BuiltInPlugin[]> {
  e2eSeedOnce ??= readE2EBuiltIns();
  return e2eSeedOnce;
}

function decodeE2EBuiltIns(record: unknown): BuiltInPlugin[] {
  if (typeof record !== "object" || record === null) return [];
  const plugins = (record as { plugins?: unknown }).plugins;
  if (!Array.isArray(plugins)) return [];
  return plugins.flatMap((entry) =>
    isSeed(entry)
      ? [
          {
            id: entry.id,
            manifest: entry.manifest,
            hash: entry.hash,
            files: seedFiles(entry.files),
          },
        ]
      : []
  );
}

const BUILT_IN_INDEX_PATH = "plugins/index.json";

function isIndexEntry(value: unknown): value is BuiltInPluginIndexEntry {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    record.id !== "" &&
    typeof record.hash === "string" &&
    typeof record.manifest === "object" &&
    record.manifest !== null &&
    Array.isArray(record.files) &&
    record.files.every((path) => typeof path === "string")
  );
}

function builtInUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}

async function fetchShippedBytes(fetchImpl: typeof fetch, url: string): Promise<Uint8Array> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function readIndexEntry(
  entry: BuiltInPluginIndexEntry,
  fetchImpl: typeof fetch
): Promise<BuiltInPlugin | null> {
  const { validateManifestValue } = await import("@/features/plugins/manifest-validate");
  const validation = validateManifestValue(entry.manifest, { builtIn: true });
  if (!validation.ok) {
    console.warn(`Built-in Plugin ${entry.id} ships an invalid manifest; skipping it`);
    return null;
  }
  const manifest: PluginManifest = validation.manifest;
  if (!IS_WEB) {
    return { id: entry.id, manifest, hash: entry.hash, files: [] };
  }
  try {
    const files: PluginFolderFile[] = [];
    for (const path of entry.files) {
      files.push({
        path,
        bytes: await fetchShippedBytes(fetchImpl, builtInUrl(`plugins/${entry.id}/${path}`)),
      });
    }
    return { id: entry.id, manifest, hash: entry.hash, files };
  } catch (error) {
    console.warn(`Built-in Plugin ${entry.id} could not be read; skipping it`, error);
    return null;
  }
}

async function loadBuiltInPlugins(fetchImpl: typeof fetch): Promise<BuiltInPlugin[]> {
  let parsed: unknown;
  try {
    const response = await fetchImpl(builtInUrl(BUILT_IN_INDEX_PATH));
    if (!response.ok) {
      console.warn(`No Built-in Plugins index (${response.status}); shipping none`);
      return [];
    }
    parsed = await response.json();
  } catch (error) {
    console.warn("No Built-in Plugins index; shipping none", error);
    return [];
  }
  const list =
    typeof parsed === "object" && parsed !== null
      ? (parsed as { plugins?: unknown }).plugins
      : undefined;
  if (!Array.isArray(list)) {
    console.warn("Built-in Plugins index carries no plugin list; shipping none");
    return [];
  }
  const read = await Promise.all(
    list.map((entry) =>
      isIndexEntry(entry) ? readIndexEntry(entry, fetchImpl) : Promise.resolve(null)
    )
  );
  return read.filter((plugin): plugin is BuiltInPlugin => plugin !== null);
}

let shippedBuiltIns: Promise<BuiltInPlugin[]> | null = null;

function shippedBuiltInsOnce(fetchImpl: typeof fetch): Promise<BuiltInPlugin[]> {
  shippedBuiltIns ??= loadBuiltInPlugins(fetchImpl);
  return shippedBuiltIns;
}

export function createBuiltInPluginSource(
  fetchImpl: typeof fetch = globalThis.fetch
): BuiltInPluginSource {
  return {
    async list(): Promise<BuiltInPlugin[]> {
      if (import.meta.env.VITE_E2E_BUILTIN_SEED === "1") return e2eSeedOnceList();
      return shippedBuiltInsOnce(fetchImpl);
    },
  };
}
