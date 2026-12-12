// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PLUGIN_APPROVALS_STORAGE_KEY, getPluginApproval } from "@/features/plugins/approvals";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import { PLUGIN_KNOWN_STORAGE_KEY, saveKnownPlugin } from "@/features/plugins/known";
import { syncBuiltInPlugins } from "@/features/plugins/launch";
import { createPluginLifecycle } from "@/features/plugins/lifecycle";
import { createPluginManagementStore } from "@/features/plugins/management";
import type {
  BuiltInPlugin,
  BuiltInPluginSource,
  PluginFolder,
  PluginManifest,
} from "@/features/plugins/types";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";
import { pluginFolder } from "@/test/support/plugin-fixtures";

const ID = "maibuk-echoes";
const EVERYWHERE: PluginManifest["platforms"] = ["web", "desktop", "android"];
const PERMISSIONS: PluginManifest["permissions"] = {
  required: ["library:read"],
  optional: ["secrets"],
};

const decoder = new TextDecoder();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.removeItem(PLUGIN_APPROVALS_STORAGE_KEY);
  localStorage.removeItem(PLUGIN_KNOWN_STORAGE_KEY);
  resetPluginContributionsForTests();
});

function builtInFolder(
  entries: Record<string, string> = {},
  overrides: Partial<PluginManifest> = {}
): PluginFolder {
  return pluginFolder(entries, {
    id: ID,
    name: "Echoes",
    permissions: PERMISSIONS,
    platforms: EVERYWHERE,
    ...overrides,
  });
}

async function shippedOf(folder: PluginFolder): Promise<BuiltInPlugin> {
  const manifest = JSON.parse(
    decoder.decode(folder.files.find((file) => file.path === "manifest.json")?.bytes)
  ) as PluginManifest;
  return {
    id: manifest.id,
    manifest,
    hash: await hashPluginDirectory(folder.files),
    files: folder.files,
  };
}

function makeDirectory(
  kind: PluginDirectoryAdapter["kind"],
  folders: PluginFolder[] = [],
  options: { failIds?: readonly string[] } = {}
) {
  const map = new Map(folders.map((folder) => [folder.name, folder]));
  const writes: string[] = [];
  const adapter: PluginDirectoryAdapter = {
    kind,
    listFolders: async () => [...map.keys()],
    readFolder: async (name) => map.get(name) ?? null,
    replaceFolder: async (name, files) => {
      if (options.failIds?.includes(name)) throw new Error(`replace refused: ${name}`);
      map.set(name, { name, files: [...files] });
      writes.push(name);
      return true;
    },
  };
  return { adapter, map, writes };
}

function makeStore(directory: PluginDirectoryAdapter, source: BuiltInPluginSource) {
  return createPluginManagementStore({
    directory,
    lifecycle: () => null,
    builtInSource: source,
  });
}

const TRACE = (installed: number, replaced: number, kept: number, resumed = 0) =>
  `Built-in Plugins: installed ${installed}, replaced ${replaced}, resumed ${resumed}, kept modified ${kept}`;

describe("syncBuiltInPlugins(): install a missing Built-in", () => {
  it("writes the shipped copy, pre-grants it, and traces the install", async () => {
    const built = await shippedOf(builtInFolder());
    const dir = makeDirectory("web");
    const source: BuiltInPluginSource = { list: async () => [built] };
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: source,
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 1, replaced: 0, resumed: 0, keptModified: 0 });
    expect(dir.writes).toEqual([ID]);
    expect(dir.map.has(ID)).toBe(true);
    const approval = getPluginApproval(ID);
    expect(approval).toMatchObject({
      enabled: false,
      pinnedHash: built.hash,
      builtIn: { shippedHash: built.hash },
    });
    expect(approval?.granted).toEqual(["library:read", "secrets"]);
    expect(approval?.approvedPermissions).toEqual({
      required: ["library:read"],
      optional: ["secrets"],
    });
    expect(info).toEqual([TRACE(1, 0, 0)]);

    const store = makeStore(dir.adapter, source);
    await store.getState().refresh();
    expect(store.getState().plugins[ID]).toMatchObject({
      installed: true,
      builtIn: true,
      modified: false,
      updateAvailable: false,
      review: { status: "approved" },
    });
  });
});

describe("syncBuiltInPlugins(): untouched copy on update", () => {
  it("replaces it with the current shipped copy and re-pins its hash", async () => {
    const v1 = builtInFolder();
    const v1Shipped = await shippedOf(v1);
    const dir = makeDirectory("web", [v1]);
    const source: BuiltInPluginSource = { list: async () => [v1Shipped] };
    const store = makeStore(dir.adapter, source);
    await store.getState().refresh();
    await store.getState().revoke(ID, "secrets");
    expect(getPluginApproval(ID)?.granted).toEqual(["library:read"]);

    const v2 = builtInFolder({ "index.js": "export const a = 2;" });
    const v2Shipped = await shippedOf(v2);
    source.list = async () => [v2Shipped];
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: source,
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 0, replaced: 1, resumed: 0, keptModified: 0 });
    const installed = dir.map.get(ID)!;
    const index = installed.files.find((file) => file.path === "index.js");
    expect(decoder.decode(index?.bytes)).toBe("export const a = 2;");
    const approval = getPluginApproval(ID);
    expect(approval?.pinnedHash).toBe(await hashPluginDirectory(installed.files));
    expect(approval?.builtIn?.shippedHash).toBe(v2Shipped.hash);
    expect(approval?.granted).toEqual(["library:read"]);
    expect(info).toEqual([TRACE(0, 1, 0)]);

    await store.getState().refresh();
    expect(store.getState().plugins[ID]).toMatchObject({
      modified: false,
      updateAvailable: false,
      review: { status: "approved" },
    });
  });
});

describe("syncBuiltInPlugins(): update interrupted before the re-pin", () => {
  it("re-pins the record on the next launch, keeping the grants", async () => {
    const v1 = builtInFolder();
    const v1Shipped = await shippedOf(v1);
    const dir = makeDirectory("web", [v1]);
    const source: BuiltInPluginSource = { list: async () => [v1Shipped] };
    const store = makeStore(dir.adapter, source);
    await store.getState().refresh();
    await store.getState().revoke(ID, "secrets");
    const before = getPluginApproval(ID);
    expect(before?.pinnedHash).toBe(v1Shipped.hash);

    const v2 = builtInFolder({ "index.js": "export const a = 2;" });
    const v2Shipped = await shippedOf(v2);
    dir.map.set(ID, v2);
    source.list = async () => [v2Shipped];
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: source,
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 0, replaced: 0, resumed: 1, keptModified: 0 });
    expect(dir.writes).toEqual([]);
    const approval = getPluginApproval(ID);
    expect(approval?.pinnedHash).toBe(v2Shipped.hash);
    expect(approval?.builtIn?.shippedHash).toBe(v2Shipped.hash);
    expect(approval?.granted).toEqual(["library:read"]);
    expect(approval?.enabled).toBe(before?.enabled);
    expect(info).toEqual([TRACE(0, 0, 0, 1)]);

    await store.getState().refresh();
    expect(store.getState().plugins[ID]).toMatchObject({
      modified: false,
      updateAvailable: false,
      review: { status: "approved" },
    });

    const again = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: source,
      info: (message) => info.push(message),
    });
    expect(again).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 0 });
    expect(info).toHaveLength(1);
  });

  it("leaves a record the author approved for an edited copy to review", async () => {
    const v1 = builtInFolder();
    const v1Shipped = await shippedOf(v1);
    const dir = makeDirectory("web", [v1]);
    const source: BuiltInPluginSource = { list: async () => [v1Shipped] };
    const store = makeStore(dir.adapter, source);
    await store.getState().refresh();
    dir.map.set(ID, builtInFolder({ "index.js": "export const a = 99;" }));
    await store.getState().refresh();
    await store.getState().markReviewed(ID);
    const edited = getPluginApproval(ID);
    expect(edited?.pinnedHash).not.toBe(edited?.builtIn?.shippedHash);

    const v2 = builtInFolder({ "index.js": "export const a = 2;" });
    const v2Shipped = await shippedOf(v2);
    dir.map.set(ID, v2);
    source.list = async () => [v2Shipped];

    const result = await syncBuiltInPlugins({ directory: dir.adapter, builtInSource: source });

    expect(result).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 0 });
    expect(getPluginApproval(ID)).toEqual(edited);
    await store.getState().refresh();
    expect(store.getState().plugins[ID].review.status).toBe("review-required");
  });
});

describe("syncBuiltInPlugins(): edited copy", () => {
  it("keeps it untouched, and the store shows Modified with Update available", async () => {
    const v1 = builtInFolder();
    const v1Shipped = await shippedOf(v1);
    const dir = makeDirectory("web", [v1]);
    const source: BuiltInPluginSource = { list: async () => [v1Shipped] };
    const store = makeStore(dir.adapter, source);
    await store.getState().refresh();
    dir.map.set(ID, builtInFolder({ "index.js": "export const a = 99;" }));
    const v2 = builtInFolder({ "index.js": "export const a = 2;" });
    const v2Shipped = await shippedOf(v2);
    source.list = async () => [v2Shipped];
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: source,
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 1 });
    expect(dir.writes).toEqual([]);
    expect(info).toEqual([]);

    await store.getState().refresh();
    const entry = store.getState().plugins[ID];
    expect(entry.modified).toBe(true);
    expect(entry.updateAvailable).toBe(true);
    expect(entry.review.status).toBe("review-required");
  });
});

describe("syncBuiltInPlugins(): removal", () => {
  it("never reinstalls a removed Built-in, across repeated launches", async () => {
    const built = await shippedOf(builtInFolder());
    const dir = makeDirectory("web");
    saveKnownPlugin({ pluginId: ID, manifest: built.manifest, builtIn: true, removed: true });
    const info: string[] = [];

    const first = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: { list: async () => [built] },
      info: (message) => info.push(message),
    });
    const second = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: { list: async () => [built] },
      info: (message) => info.push(message),
    });

    expect(first).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 0 });
    expect(second).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 0 });
    expect(dir.writes).toEqual([]);
    expect(getPluginApproval(ID)).toBeNull();
    expect(info).toEqual([]);
  });
});

describe("syncBuiltInPlugins(): device platform", () => {
  it("skips a Built-in whose platforms exclude the device", async () => {
    const supported = await shippedOf(builtInFolder());
    const desktopOnly = await shippedOf(
      builtInFolder({}, { id: "maibuk-desktop", name: "Desktop only", platforms: ["desktop"] })
    );
    const dir = makeDirectory("web");
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: { list: async () => [desktopOnly, supported] },
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 1, replaced: 0, resumed: 0, keptModified: 0 });
    expect(dir.map.has(ID)).toBe(true);
    expect(dir.map.has("maibuk-desktop")).toBe(false);
  });
});

describe("syncBuiltInPlugins(): one failure does not block the rest", () => {
  it("keeps going to the next Built-in when a replace throws", async () => {
    const failing = await shippedOf(builtInFolder({}, { id: "maibuk-one", name: "One" }));
    const next = await shippedOf(builtInFolder({}, { id: "maibuk-two", name: "Two" }));
    const dir = makeDirectory("web", [], { failIds: ["maibuk-one"] });

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: { list: async () => [failing, next] },
    });

    expect(result).toEqual({ installed: 1, replaced: 0, resumed: 0, keptModified: 0 });
    expect(dir.map.has("maibuk-one")).toBe(false);
    expect(dir.map.has("maibuk-two")).toBe(true);
  });
});

describe("syncBuiltInPlugins(): zero Built-ins", () => {
  it("changes nothing and writes nothing", async () => {
    const dir = makeDirectory("web");
    const info: string[] = [];

    const result = await syncBuiltInPlugins({
      directory: dir.adapter,
      builtInSource: { list: async () => [] },
      info: (message) => info.push(message),
    });

    expect(result).toEqual({ installed: 0, replaced: 0, resumed: 0, keptModified: 0 });
    expect(dir.writes).toEqual([]);
    expect(info).toEqual([]);
  });
});

describe("syncBuiltInPlugins(): at launch", () => {
  it("installs a missing Built-in before the store first classifies it", async () => {
    const built = await shippedOf(builtInFolder({}, { lifecycle: "on-demand" }));
    const dir = makeDirectory("web");
    const source: BuiltInPluginSource = { list: async () => [built] };
    const lifecycle = createPluginLifecycle({
      directory: dir.adapter,
      builtInSource: source,
      scheduleIdle: (work) => work(),
      whenLaunchSettled: async () => undefined,
      dataVersions: { get: async () => null, set: async () => undefined },
    });

    try {
      await lifecycle.launch();

      expect(dir.map.has(ID)).toBe(true);
      const store = makeStore(dir.adapter, source);
      await store.getState().refresh();
      expect(store.getState().plugins[ID]).toMatchObject({
        installed: true,
        modified: false,
        updateAvailable: false,
        review: { status: "approved" },
      });
    } finally {
      lifecycle.dispose();
    }
  });
});
