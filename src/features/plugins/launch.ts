import {
  approveBuiltInCopy,
  getPluginApproval,
  listPluginApprovals,
  savePluginApproval,
} from "@/features/plugins/approvals";
import { createBuiltInPluginSource } from "@/features/plugins/builtin";
import { hashPluginDirectory, pluginFileDigests } from "@/features/plugins/directory-hash";
import { manifestRunsOn, pluginsRunOn } from "@/features/plugins/host-platform";
import { getKnownPlugin } from "@/features/plugins/known";
import {
  isSupported,
  repinnedBuiltInApproval,
  type CurrentCopy,
} from "@/features/plugins/management";
import { readPluginManifest } from "@/features/plugins/runtime";
import type {
  BuiltInPlugin,
  BuiltInPluginSource,
  InstalledPlugin,
  PluginFolder,
  PluginFolderFile,
  PluginLaunchRefusal,
  PluginScanOptions,
  PluginScanResult,
} from "@/features/plugins/types";
import { getPluginDirectory } from "@/lib/platform";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";

export function launchReads(directory: PluginDirectoryAdapter): PluginDirectoryAdapter {
  const reads = new Map<string, Promise<PluginFolder | null>>();
  return {
    ...directory,
    readFolder(name: string): Promise<PluginFolder | null> {
      const cached = reads.get(name);
      if (cached !== undefined) return cached;
      const read = directory.readFolder(name);
      reads.set(name, read);
      read.catch(() => {
        if (reads.get(name) === read) reads.delete(name);
      });
      return read;
    },
    replaceFolder: directory.replaceFolder
      ? async (name: string, files: readonly PluginFolderFile[]): Promise<boolean> => {
          reads.delete(name);
          return directory.replaceFolder!(name, files);
        }
      : undefined,
  };
}

export async function scanApprovedPlugins(
  options: PluginScanOptions = {}
): Promise<PluginScanResult> {
  const approvals = listPluginApprovals().filter((approval) => approval.enabled);
  if (approvals.length === 0) return { plugins: [], refusals: [] };

  const directory = options.directory ?? (await getPluginDirectory());
  if (!pluginsRunOn(directory.kind)) return { plugins: [], refusals: [] };
  const folders = new Set(await directory.listFolders());
  const builtInSource = options.builtInSource ?? createBuiltInPluginSource();
  const builtInIds = new Set((await builtInSource.list()).map((entry) => entry.id));
  const plugins: InstalledPlugin[] = [];
  const refusals: PluginLaunchRefusal[] = [];

  for (const approval of approvals) {
    if (!folders.has(approval.pluginId)) continue;
    const folder = await directory.readFolder(approval.pluginId);
    if (!folder) continue;
    const manifest = readPluginManifest(folder, { builtIn: builtInIds.has(approval.pluginId) });
    if (!manifest.ok) {
      refusals.push({
        pluginId: approval.pluginId,
        refusal: { code: "manifest-invalid", problems: manifest.problems },
      });
      continue;
    }
    if (!manifestRunsOn(manifest.manifest.platforms, directory.kind)) continue;
    plugins.push({
      pluginId: approval.pluginId,
      approval,
      folder,
      manifest: manifest.manifest,
      builtIn: builtInIds.has(approval.pluginId),
    });
  }

  return { plugins, refusals };
}

export interface BuiltInSyncOptions {
  directory?: PluginDirectoryAdapter;
  builtInSource?: BuiltInPluginSource;
  info?: (message: string) => void;
}

export interface BuiltInSyncResult {
  installed: number;
  replaced: number;
  resumed: number;
  keptModified: number;
}

type BuiltInSyncOutcome = "installed" | "replaced" | "resumed" | "kept-modified" | "unchanged";

async function readInstalledCopy(
  directory: PluginDirectoryAdapter,
  pluginId: string
): Promise<CurrentCopy | null> {
  const folder = await directory.readFolder(pluginId);
  if (!folder) return null;
  const read = readPluginManifest(folder, { builtIn: true });
  if (!read.ok) return null;
  try {
    const digests = await pluginFileDigests(folder.files);
    const hash = await hashPluginDirectory(folder.files);
    return { manifest: read.manifest, digests, hash };
  } catch {
    return null;
  }
}

async function writeShippedCopy(
  directory: PluginDirectoryAdapter,
  builtIn: BuiltInPlugin
): Promise<boolean> {
  if (!directory.replaceFolder) return false;
  try {
    return await directory.replaceFolder(builtIn.id, builtIn.files);
  } catch {
    return false;
  }
}

async function syncInstalledApproval(
  directory: PluginDirectoryAdapter,
  builtIn: BuiltInPlugin
): Promise<void> {
  const copy = await readInstalledCopy(directory, builtIn.id);
  if (!copy) return;
  const approval = getPluginApproval(builtIn.id);
  if (approval === null) {
    savePluginApproval(approveBuiltInCopy(copy.manifest, copy.hash, copy.digests, builtIn.hash));
    return;
  }
  savePluginApproval(repinnedBuiltInApproval(approval, copy, builtIn));
}

async function syncBuiltIn(
  directory: PluginDirectoryAdapter,
  builtIn: BuiltInPlugin
): Promise<BuiltInSyncOutcome> {
  const folder = await directory.readFolder(builtIn.id);
  if (folder === null) {
    if (!(await writeShippedCopy(directory, builtIn))) return "unchanged";
    await syncInstalledApproval(directory, builtIn);
    return "installed";
  }
  let hash: string;
  try {
    hash = await hashPluginDirectory(folder.files);
  } catch {
    return "unchanged";
  }
  const approval = getPluginApproval(builtIn.id);
  if (hash === builtIn.hash) {
    const interrupted =
      approval !== null &&
      approval.pinnedHash !== hash &&
      approval.builtIn?.shippedHash === approval.pinnedHash;
    if (!interrupted) return "unchanged";
    await syncInstalledApproval(directory, builtIn);
    return "resumed";
  }
  if (approval?.builtIn?.shippedHash !== hash) return "kept-modified";
  if (!(await writeShippedCopy(directory, builtIn))) return "unchanged";
  await syncInstalledApproval(directory, builtIn);
  return "replaced";
}

export async function syncBuiltInPlugins(
  options: BuiltInSyncOptions = {}
): Promise<BuiltInSyncResult> {
  const result: BuiltInSyncResult = {
    installed: 0,
    replaced: 0,
    resumed: 0,
    keptModified: 0,
  };
  let builtIns: BuiltInPlugin[];
  try {
    const source = options.builtInSource ?? createBuiltInPluginSource();
    builtIns = await source.list();
  } catch (error) {
    console.warn("Built-in Plugins could not be listed; shipping none", error);
    return result;
  }
  if (builtIns.length === 0) return result;

  let directory: PluginDirectoryAdapter;
  try {
    directory = options.directory ?? (await getPluginDirectory());
  } catch (error) {
    console.warn("The Built-in Plugins could not be synced", error);
    return result;
  }

  for (const builtIn of builtIns) {
    if (!isSupported(builtIn.manifest, directory.kind)) continue;
    if (getKnownPlugin(builtIn.id)?.removed === true) continue;
    try {
      const outcome = await syncBuiltIn(directory, builtIn);
      if (outcome === "installed") result.installed += 1;
      else if (outcome === "replaced") result.replaced += 1;
      else if (outcome === "resumed") result.resumed += 1;
      else if (outcome === "kept-modified") result.keptModified += 1;
    } catch (error) {
      console.warn(`Built-in Plugin ${builtIn.id} could not be synced`, error);
    }
  }

  const { installed, replaced, resumed, keptModified } = result;
  if (installed + replaced + resumed > 0) {
    (options.info ?? console.info)(
      `Built-in Plugins: installed ${installed}, replaced ${replaced}, resumed ${resumed}, kept modified ${keptModified}`
    );
  }
  return result;
}
