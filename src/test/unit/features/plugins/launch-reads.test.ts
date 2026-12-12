// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PLUGIN_APPROVALS_STORAGE_KEY,
  approveBuiltInCopy,
  getPluginApproval,
  savePluginApproval,
} from "@/features/plugins/approvals";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { hashPluginDirectory, pluginFileDigests } from "@/features/plugins/directory-hash";
import { launchReads, scanApprovedPlugins, syncBuiltInPlugins } from "@/features/plugins/launch";
import type {
  BuiltInPlugin,
  BuiltInPluginSource,
  PluginFolder,
  PluginManifest,
} from "@/features/plugins/types";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";
import { pluginFolder } from "@/test/support/plugin-fixtures";

const ID = "maibuk-reader";
const PERMISSIONS: PluginManifest["permissions"] = { required: [], optional: [] };

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.removeItem(PLUGIN_APPROVALS_STORAGE_KEY);
  resetPluginContributionsForTests();
});

function builtInFolder(): PluginFolder {
  return pluginFolder(
    { "index.js": "export const a = 1;" },
    { id: ID, name: "Reader", permissions: PERMISSIONS, platforms: ["web", "desktop", "android"] }
  );
}

async function shippedOf(folder: PluginFolder): Promise<BuiltInPlugin> {
  const manifest = JSON.parse(
    new TextDecoder().decode(folder.files.find((file) => file.path === "manifest.json")?.bytes)
  ) as PluginManifest;
  return { id: ID, manifest, hash: await hashPluginDirectory(folder.files), files: folder.files };
}

function countingDirectory(folders: PluginFolder[], failFirstRead = false) {
  const map = new Map(folders.map((folder) => [folder.name, folder]));
  const reads: string[] = [];
  let failed = false;
  const adapter: PluginDirectoryAdapter = {
    kind: "web",
    listFolders: async () => [...map.keys()],
    readFolder: async (name) => {
      reads.push(name);
      if (failFirstRead && !failed) {
        failed = true;
        throw new Error("read refused");
      }
      return map.get(name) ?? null;
    },
    replaceFolder: async (name, files) => {
      map.set(name, { name, files: [...files] });
      return true;
    },
  };
  return { adapter, reads };
}

describe("launchReads(): one folder read per launch", () => {
  it("serves the sync's read of an enabled Built-in to the scan", async () => {
    const folder = builtInFolder();
    const built = await shippedOf(folder);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = countingDirectory([folder]);
    const launch = launchReads(dir.adapter);
    savePluginApproval({
      ...approveBuiltInCopy(
        built.manifest,
        built.hash,
        await pluginFileDigests(folder.files),
        built.hash
      ),
      enabled: true,
    });

    await syncBuiltInPlugins({ directory: launch, builtInSource: source, info: () => {} });
    const scan = await scanApprovedPlugins({ directory: launch, builtInSource: source });

    expect(scan.plugins.map((plugin) => plugin.pluginId)).toEqual([ID]);
    expect(dir.reads).toEqual([ID]);
  });

  it("reads the folder again after the sync replaced it, so the scan sees the shipped copy", async () => {
    const folder = builtInFolder();
    const built = await shippedOf(folder);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = countingDirectory([]);
    const launch = launchReads(dir.adapter);

    await syncBuiltInPlugins({ directory: launch, builtInSource: source, info: () => {} });
    savePluginApproval({ ...getPluginApproval(ID)!, enabled: true });
    const scan = await scanApprovedPlugins({ directory: launch, builtInSource: source });

    expect(dir.reads).toEqual([ID, ID]);
    expect(scan.plugins[0]?.folder.files.map((file) => file.path)).toEqual(
      folder.files.map((file) => file.path)
    );
  });

  it("does not keep a failed read: the next step reads the folder again", async () => {
    const folder = builtInFolder();
    const dir = countingDirectory([folder], true);
    const launch = launchReads(dir.adapter);

    await expect(launch.readFolder(ID)).rejects.toThrow("read refused");
    await expect(launch.readFolder(ID)).resolves.toEqual(folder);
    expect(dir.reads).toEqual([ID, ID]);
  });
});
