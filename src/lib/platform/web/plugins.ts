import { strFromU8, unzipSync } from "fflate";
import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import { PLUGIN_ID_PATTERN } from "@/features/plugins/ids";
import { webDialog } from "@/lib/platform/web/dialog";
import type { PluginDirectoryAdapter, PluginFolder, PluginFolderFile } from "@/lib/platform/types";

export const WEB_PLUGIN_DIRECTORY_NAME = "plugins";

const MAX_ENTRIES = 4096;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const OS_LITTER = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

const NEXT_SUFFIX = ".next";
const PREV_SUFFIX = ".prev";
const HASH_SUFFIX = ".next.hash";
const PREV_HASH_SUFFIX = ".prev.hash";
const LEGACY_STAGING_PREFIX = ".install-";

const textEncoder = new TextEncoder();

const installsInFlight = new Set<string>();

function stagedName(name: string): string {
  return `${name}${NEXT_SUFFIX}`;
}

function backupName(name: string): string {
  return `${name}${PREV_SUFFIX}`;
}

function stagedHashName(name: string): string {
  return `${name}${HASH_SUFFIX}`;
}

function backupHashName(name: string): string {
  return `${name}${PREV_HASH_SUFFIX}`;
}

function isStagedName(name: string): boolean {
  return (
    name.endsWith(NEXT_SUFFIX) ||
    name.endsWith(PREV_SUFFIX) ||
    name.startsWith(LEGACY_STAGING_PREFIX)
  );
}

async function removeIfPresent(directory: FileSystemDirectoryHandle, name: string): Promise<void> {
  try {
    await directory.removeEntry(name, { recursive: true });
  } catch {}
}

async function removeStagedSidecars(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<void> {
  await removeIfPresent(directory, stagedName(name));
  await removeIfPresent(directory, stagedHashName(name));
  await removeIfPresent(directory, backupName(name));
  await removeIfPresent(directory, backupHashName(name));
}

async function existingFolder(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await directory.getDirectoryHandle(name);
  } catch {
    return null;
  }
}

async function collectFolder(directory: FileSystemDirectoryHandle): Promise<PluginFolderFile[]> {
  const files: PluginFolderFile[] = [];
  await collectFiles(directory, "", files);
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return files;
}

async function verifyFolderCopy(
  folder: FileSystemDirectoryHandle,
  expectedFiles: readonly PluginFolderFile[],
  expectedHash: string
): Promise<PluginFolderFile[]> {
  const collected = await collectFolder(folder);
  const expectedPaths = expectedFiles.map((file) => file.path).sort();
  const collectedPaths = collected.map((file) => file.path);
  const sameList =
    expectedPaths.length === collectedPaths.length &&
    expectedPaths.every((path, index) => path === collectedPaths[index]);
  if (!sameList || (await hashPluginDirectory(collected)) !== expectedHash) {
    throw new Error("A Plugin folder copy did not verify");
  }
  return collected;
}

async function writeFolderFiles(
  folder: FileSystemDirectoryHandle,
  files: readonly PluginFolderFile[]
): Promise<void> {
  for (const file of files) await writeFile(folder, file.path, file.bytes);
}

async function readHashFile(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<string | null> {
  try {
    const handle = await directory.getFileHandle(name);
    const file = await handle.getFile();
    const hash = strFromU8(new Uint8Array(await file.arrayBuffer())).trim();
    return hash === "" ? null : hash;
  } catch {
    return null;
  }
}

async function verifiedCopy(
  directory: FileSystemDirectoryHandle,
  name: string,
  expectedHash: string
): Promise<PluginFolderFile[] | null> {
  const folder = await existingFolder(directory, name);
  if (!folder) return null;
  try {
    const collected = await collectFolder(folder);
    return (await hashPluginDirectory(collected)) === expectedHash ? collected : null;
  } catch {
    return null;
  }
}

async function placeVerifiedCopy(
  directory: FileSystemDirectoryHandle,
  id: string,
  files: readonly PluginFolderFile[],
  expectedHash: string
): Promise<void> {
  await removeIfPresent(directory, id);
  try {
    const target = await directory.getDirectoryHandle(id, { create: true });
    await writeFolderFiles(target, files);
    await verifyFolderCopy(target, files, expectedHash);
  } catch (error) {
    await removeIfPresent(directory, id);
    notifyWebPluginChanged(id);
    throw error;
  }
}

async function recoverStagedFolder(
  directory: FileSystemDirectoryHandle,
  id: string
): Promise<void> {
  const expectedHash = await readHashFile(directory, stagedHashName(id));
  const stagedFiles = expectedHash
    ? await verifiedCopy(directory, stagedName(id), expectedHash)
    : null;
  if (expectedHash) {
    const existing = await existingFolder(directory, id);
    if (existing) {
      try {
        const existingHash = await hashPluginDirectory(await collectFolder(existing));
        if (existingHash === expectedHash) {
          await removeStagedSidecars(directory, id);
          return;
        }
      } catch {}
    }
  }
  const previousHash = await readHashFile(directory, backupHashName(id));
  const previousFiles = previousHash
    ? await verifiedCopy(directory, backupName(id), previousHash)
    : null;
  if (previousFiles && previousHash) {
    await placeVerifiedCopy(directory, id, previousFiles, previousHash);
    await removeStagedSidecars(directory, id);
    notifyWebPluginChanged(id);
    return;
  }
  if (stagedFiles && expectedHash) {
    await placeVerifiedCopy(directory, id, stagedFiles, expectedHash);
    await removeStagedSidecars(directory, id);
    notifyWebPluginChanged(id);
    return;
  }
  await removeStagedSidecars(directory, id);
}

async function recoverStagedFolders(directory: FileSystemDirectoryHandle): Promise<void> {
  const directoryNames: string[] = [];
  const fileNames: string[] = [];
  try {
    for await (const entry of directory.values()) {
      if (entry.kind === "directory") directoryNames.push(entry.name);
      else fileNames.push(entry.name);
    }
  } catch {
    return;
  }
  const stagedIds = directoryNames
    .filter((name) => name.endsWith(NEXT_SUFFIX))
    .map((name) => name.slice(0, -NEXT_SUFFIX.length));
  for (const id of stagedIds) {
    if (installsInFlight.has(id)) continue;
    try {
      await recoverStagedFolder(directory, id);
    } catch (error) {
      console.warn(`The staged Plugin folder ${id} could not be recovered`, error);
    }
  }
  for (const name of directoryNames) {
    if (name.startsWith(LEGACY_STAGING_PREFIX)) {
      await removeIfPresent(directory, name);
    } else if (name.endsWith(PREV_SUFFIX)) {
      const id = name.slice(0, -PREV_SUFFIX.length);
      if (!stagedIds.includes(id) && !installsInFlight.has(id)) {
        await removeIfPresent(directory, name);
      }
    }
  }
  for (const name of fileNames) {
    const suffix = name.endsWith(HASH_SUFFIX)
      ? HASH_SUFFIX
      : name.endsWith(PREV_HASH_SUFFIX)
        ? PREV_HASH_SUFFIX
        : null;
    if (suffix && !stagedIds.includes(name.slice(0, -suffix.length))) {
      await removeIfPresent(directory, name);
    }
  }
}

interface RawEntry {
  path: string;
  bytes: Uint8Array;
}

const watchers = new Set<(id: string) => void>();

export function notifyWebPluginChanged(id: string): void {
  for (const watcher of [...watchers]) watcher(id);
}

async function opfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await navigator.storage.getDirectory()) ?? null;
  } catch {
    return null;
  }
}

async function collectFiles(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  files: PluginFolderFile[]
): Promise<void> {
  for await (const entry of directory.values()) {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.kind === "file") {
      const file = await entry.getFile();
      files.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
    } else {
      await collectFiles(entry, path, files);
    }
  }
}

async function collectRawEntries(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  entries: RawEntry[]
): Promise<void> {
  for await (const entry of directory.values()) {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.kind === "file") {
      const file = await entry.getFile();
      entries.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
    } else {
      await collectRawEntries(entry, path, entries);
    }
  }
}

function isSafeEntryPath(name: string): boolean {
  if (name === "" || name.startsWith("/")) return false;
  if (name.includes("\\") || name.includes(":") || name.includes("\0")) return false;
  const segments = name.split("/");
  const last = segments.length - 1;
  return segments.every((segment, index) => {
    if (index === last && segment === "") return true;
    return segment !== "" && segment !== "." && segment !== "..";
  });
}

function manifestPrefix(entries: readonly RawEntry[]): string | null {
  let root = false;
  const folders: string[] = [];
  for (const entry of entries) {
    if (entry.path.endsWith("/")) continue;
    const segments = entry.path.split("/");
    if (segments[segments.length - 1] !== "manifest.json") continue;
    if (segments.length === 1) root = true;
    else if (segments.length === 2) folders.push(segments[0]);
    else throw new Error("The Plugin has a manifest outside its root or one folder");
  }
  if (root && folders.length === 0) return null;
  if (!root && folders.length === 1) return folders[0];
  if (!root) throw new Error("The Plugin has no manifest.json");
  throw new Error("The Plugin has more than one manifest.json");
}

function preparePlugin(entries: readonly RawEntry[]): { id: string; files: PluginFolderFile[] } {
  if (entries.length > MAX_ENTRIES) throw new Error("The Plugin has too many files");
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!isSafeEntryPath(entry.path))
      throw new Error(`The Plugin has an unsafe path: ${entry.path}`);
    const folded = entry.path.toLowerCase();
    if (seen.has(folded))
      throw new Error(`The Plugin has two files with the same path: ${entry.path}`);
    seen.add(folded);
  }

  const prefix = manifestPrefix(entries);
  const manifestPath = prefix === null ? "manifest.json" : `${prefix}/manifest.json`;
  const manifest = entries.find((entry) => entry.path === manifestPath);
  if (!manifest) throw new Error("The Plugin has no manifest.json");

  let id: unknown;
  try {
    id = (JSON.parse(strFromU8(manifest.bytes)) as { id?: unknown }).id;
  } catch {
    throw new Error("The Plugin manifest is not valid JSON");
  }
  if (typeof id !== "string" || !PLUGIN_ID_PATTERN.test(id)) {
    throw new Error("The Plugin manifest does not name a valid id");
  }

  const files: PluginFolderFile[] = [];
  let total = 0;
  for (const entry of entries) {
    if (entry.path.endsWith("/")) continue;
    const basename = entry.path.slice(entry.path.lastIndexOf("/") + 1);
    if (OS_LITTER.has(basename)) continue;
    let relative = entry.path;
    if (prefix !== null) {
      if (entry.path === manifestPath) relative = "manifest.json";
      else if (entry.path.startsWith(`${prefix}/`)) relative = entry.path.slice(prefix.length + 1);
      else throw new Error(`The Plugin has a file outside its folder: ${entry.path}`);
    }
    if (relative === "") continue;
    if (entry.bytes.length > MAX_FILE_BYTES) {
      throw new Error(`A Plugin file is too large: ${relative}`);
    }
    total += entry.bytes.length;
    if (total > MAX_TOTAL_BYTES) throw new Error("The Plugin is too large");
    files.push({ path: relative, bytes: entry.bytes });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { id, files };
}

async function installPluginFolder(
  directory: FileSystemDirectoryHandle,
  id: string,
  files: readonly PluginFolderFile[]
): Promise<void> {
  installsInFlight.add(id);
  try {
    const next = stagedName(id);
    const prev = backupName(id);
    const hashName = stagedHashName(id);
    await removeStagedSidecars(directory, id);
    const expectedHash = await hashPluginDirectory(files);
    let stagedFiles: PluginFolderFile[];
    try {
      const staging = await directory.getDirectoryHandle(next, { create: true });
      await writeFolderFiles(staging, files);
      stagedFiles = await verifyFolderCopy(staging, files, expectedHash);
      await writeFile(directory, hashName, textEncoder.encode(expectedHash));
    } catch (error) {
      await removeStagedSidecars(directory, id);
      throw error;
    }
    let previousFiles: PluginFolderFile[] | null = null;
    let previousHash: string | null = null;
    try {
      const existing = await existingFolder(directory, id);
      if (existing) {
        previousFiles = await collectFolder(existing);
        previousHash = await hashPluginDirectory(previousFiles);
        const backup = await directory.getDirectoryHandle(prev, { create: true });
        await writeFolderFiles(backup, previousFiles);
        await verifyFolderCopy(backup, previousFiles, previousHash);
        await writeFile(directory, backupHashName(id), textEncoder.encode(previousHash));
      }
    } catch (error) {
      await removeStagedSidecars(directory, id);
      throw error;
    }
    try {
      await removeIfPresent(directory, id);
      const target = await directory.getDirectoryHandle(id, { create: true });
      await writeFolderFiles(target, stagedFiles);
      await verifyFolderCopy(target, stagedFiles, expectedHash);
    } catch (error) {
      await removeIfPresent(directory, id);
      if (previousFiles && previousHash) {
        try {
          const restored = await directory.getDirectoryHandle(id, { create: true });
          await writeFolderFiles(restored, previousFiles);
          await verifyFolderCopy(restored, previousFiles, previousHash);
          await removeStagedSidecars(directory, id);
        } catch {
          await removeIfPresent(directory, id);
        }
      } else {
        await removeStagedSidecars(directory, id);
      }
      notifyWebPluginChanged(id);
      throw error;
    }
    await removeStagedSidecars(directory, id);
    notifyWebPluginChanged(id);
  } finally {
    installsInFlight.delete(id);
  }
}

export function createWebPluginDirectory(root?: FileSystemDirectoryHandle): PluginDirectoryAdapter {
  async function pluginsDirectory(): Promise<FileSystemDirectoryHandle | null> {
    const base = root ?? (await opfsRoot());
    if (!base) return null;
    try {
      return await base.getDirectoryHandle(WEB_PLUGIN_DIRECTORY_NAME);
    } catch {
      return null;
    }
  }

  async function installBase(): Promise<FileSystemDirectoryHandle | null> {
    return root ?? (await opfsRoot());
  }

  let recovery: Promise<void> | null = null;

  function ensureRecovered(): Promise<void> {
    recovery ??= (async () => {
      const base = root ?? (await opfsRoot());
      if (!base) return;
      let directory: FileSystemDirectoryHandle;
      try {
        directory = await base.getDirectoryHandle(WEB_PLUGIN_DIRECTORY_NAME);
      } catch {
        return;
      }
      await recoverStagedFolders(directory);
    })().catch((error) => {
      recovery = null;
      console.warn("Staged Plugin folders could not be recovered", error);
    });
    return recovery;
  }

  async function installInto(
    base: FileSystemDirectoryHandle,
    id: string,
    files: readonly PluginFolderFile[]
  ): Promise<void> {
    await ensureRecovered();
    const directory = await base.getDirectoryHandle(WEB_PLUGIN_DIRECTORY_NAME, {
      create: true,
    });
    await installPluginFolder(directory, id, files);
  }

  const picker =
    typeof window !== "undefined" ? window.showDirectoryPicker?.bind(window) : undefined;
  const supportsFolderPicker = typeof picker === "function";

  const folderPicker: Pick<PluginDirectoryAdapter, "addFromFolder"> = supportsFolderPicker
    ? {
        async addFromFolder(): Promise<string | null> {
          const base = await installBase();
          if (!base) throw new Error("Plugin storage is not available");
          let picked: FileSystemDirectoryHandle;
          try {
            picked = await picker!();
          } catch {
            return null;
          }
          const entries: RawEntry[] = [];
          await collectRawEntries(picked, "", entries);
          const { id, files } = preparePlugin(entries);
          await installInto(base, id, files);
          return id;
        },
      }
    : {};

  return {
    kind: "web",
    supportsFolderPicker,

    async listFolders(): Promise<string[]> {
      await ensureRecovered();
      const directory = await pluginsDirectory();
      if (!directory) return [];
      const names: string[] = [];
      for await (const entry of directory.values()) {
        if (entry.kind === "directory" && !isStagedName(entry.name)) names.push(entry.name);
      }
      return names.sort();
    },

    async readFolder(name: string): Promise<PluginFolder | null> {
      await ensureRecovered();
      const directory = await pluginsDirectory();
      if (!directory) return null;
      let folder: FileSystemDirectoryHandle;
      try {
        folder = await directory.getDirectoryHandle(name);
      } catch {
        return null;
      }
      const files = await collectFolder(folder);
      return { name, files };
    },

    async replaceFolder(name: string, files: readonly PluginFolderFile[]): Promise<boolean> {
      const base = root ?? (await opfsRoot());
      if (!base) return false;
      let directory: FileSystemDirectoryHandle;
      try {
        directory = await base.getDirectoryHandle(WEB_PLUGIN_DIRECTORY_NAME, { create: true });
      } catch {
        return false;
      }
      await ensureRecovered();
      await installPluginFolder(directory, name, files);
      return true;
    },

    async addFromZip(): Promise<string | null> {
      const base = await installBase();
      if (!base) throw new Error("Plugin storage is not available");
      const picked = await webDialog.openWithData({
        filters: [{ name: "Plugin", extensions: ["zip"] }],
      });
      if (!picked) return null;
      if (picked.data.length > MAX_TOTAL_BYTES) throw new Error("The Plugin .zip is too large");
      let declaredTotal = 0;
      let declaredCount = 0;
      let violation: string | null = null;
      let unzipped: ReturnType<typeof unzipSync>;
      try {
        unzipped = unzipSync(picked.data, {
          filter: (file) => {
            if (violation !== null) return false;
            if (file.originalSize > MAX_FILE_BYTES) {
              violation = "A Plugin file is too large";
              return false;
            }
            declaredCount += 1;
            if (declaredCount > MAX_ENTRIES) {
              violation = "The Plugin has too many files";
              return false;
            }
            declaredTotal += file.originalSize;
            if (declaredTotal > MAX_TOTAL_BYTES) {
              violation = "The Plugin is too large";
              return false;
            }
            return true;
          },
        });
      } catch {
        throw new Error("The Plugin .zip could not be read");
      }
      if (violation !== null) throw new Error(violation);
      const entries: RawEntry[] = Object.entries(unzipped).map(([path, bytes]) => ({
        path,
        bytes,
      }));
      const { id, files } = preparePlugin(entries);
      await installInto(base, id, files);
      return id;
    },

    async removeFolder(name: string): Promise<boolean> {
      await ensureRecovered();
      const directory = await pluginsDirectory();
      if (!directory) return false;
      let removed = true;
      try {
        await directory.removeEntry(name, { recursive: true });
      } catch {
        removed = false;
      }
      await removeStagedSidecars(directory, name);
      if (!removed) return false;
      notifyWebPluginChanged(name);
      return true;
    },

    watch(onChanged: (id: string) => void): () => void {
      watchers.add(onChanged);
      return () => {
        watchers.delete(onChanged);
      };
    },

    ...folderPicker,
  };
}

async function writeFile(
  directory: FileSystemDirectoryHandle,
  path: string,
  bytes: Uint8Array
): Promise<void> {
  const segments = path.split("/");
  const name = segments.pop();
  if (!name) return;
  let parent = directory;
  for (const segment of segments) {
    if (segment === "") continue;
    parent = await parent.getDirectoryHandle(segment, { create: true });
  }
  const handle = await parent.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(new Uint8Array(bytes).buffer);
  await writable.close();
}
