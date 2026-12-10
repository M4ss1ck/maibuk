import { strFromU8, unzipSync } from "fflate";
import { PLUGIN_ID_PATTERN } from "@/features/plugins/ids";
import { webDialog } from "@/lib/platform/web/dialog";
import type { PluginDirectoryAdapter, PluginFolder, PluginFolderFile } from "@/lib/platform/types";

export const WEB_PLUGIN_DIRECTORY_NAME = "plugins";

const MAX_ENTRIES = 4096;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const OS_LITTER = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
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
      const file = await (entry as FileSystemFileHandle).getFile();
      files.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
    } else {
      await collectFiles(entry as FileSystemDirectoryHandle, path, files);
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
      const file = await (entry as FileSystemFileHandle).getFile();
      entries.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
    } else {
      await collectRawEntries(entry as FileSystemDirectoryHandle, path, entries);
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
  base: FileSystemDirectoryHandle,
  id: string,
  files: readonly PluginFolderFile[]
): Promise<void> {
  const directory = await base.getDirectoryHandle(WEB_PLUGIN_DIRECTORY_NAME, { create: true });
  const stagingName = `.install-${id}-${Date.now()}`;
  const staging = await directory.getDirectoryHandle(stagingName, { create: true });
  try {
    for (const file of files) await writeFile(staging, file.path, file.bytes);
    const staged: PluginFolderFile[] = [];
    await collectFiles(staging, "", staged);
    try {
      await directory.removeEntry(id, { recursive: true });
    } catch {}
    const target = await directory.getDirectoryHandle(id, { create: true });
    for (const file of staged) await writeFile(target, file.path, file.bytes);
    notifyWebPluginChanged(id);
  } finally {
    try {
      await directory.removeEntry(stagingName, { recursive: true });
    } catch {}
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

  const picker =
    typeof window !== "undefined"
      ? (window as WindowWithDirectoryPicker).showDirectoryPicker
      : undefined;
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
          await installPluginFolder(base, id, files);
          return id;
        },
      }
    : {};

  return {
    kind: "web",
    supportsFolderPicker,

    async listFolders(): Promise<string[]> {
      const directory = await pluginsDirectory();
      if (!directory) return [];
      const names: string[] = [];
      for await (const entry of directory.values()) {
        if (entry.kind === "directory") names.push(entry.name);
      }
      return names.sort();
    },

    async readFolder(name: string): Promise<PluginFolder | null> {
      const directory = await pluginsDirectory();
      if (!directory) return null;
      let folder: FileSystemDirectoryHandle;
      try {
        folder = await directory.getDirectoryHandle(name);
      } catch {
        return null;
      }
      const files: PluginFolderFile[] = [];
      await collectFiles(folder, "", files);
      files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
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
      try {
        await directory.removeEntry(name, { recursive: true });
      } catch {}
      const folder = await directory.getDirectoryHandle(name, { create: true });
      for (const file of files) {
        await writeFile(folder, file.path, file.bytes);
      }
      notifyWebPluginChanged(name);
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
      await installPluginFolder(base, id, files);
      return id;
    },

    async removeFolder(name: string): Promise<boolean> {
      const directory = await pluginsDirectory();
      if (!directory) return false;
      try {
        await directory.removeEntry(name, { recursive: true });
      } catch {
        return false;
      }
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
