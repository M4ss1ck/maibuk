// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDataTableViewStore } from "@/features/data-table/view-store";
import {
  PLUGIN_APPROVALS_STORAGE_KEY,
  getPluginApproval,
  savePluginApproval,
} from "@/features/plugins/approvals";
import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import {
  PLUGIN_KNOWN_STORAGE_KEY,
  getKnownPlugin,
  saveKnownPlugin,
} from "@/features/plugins/known";
import {
  PLUGIN_DATA_SIZE_WARNING_BYTES,
  createPluginManagementStore,
} from "@/features/plugins/management";
import {
  createMemoryPluginFileGrantStore,
  registerPluginFileGrantStore,
} from "@/features/plugins/file-grants";
import {
  createMemoryPluginSecretStore,
  registerPluginSecretStore,
} from "@/features/plugins/secret-store";
import { readStoppedPlugin } from "@/features/plugins/stopped";
import { clearPluginStorage, getPluginDataSize } from "@/features/plugins/storage";
import type {
  BuiltInPlugin,
  BuiltInPluginSource,
  PluginFolder,
  PluginLifecycle,
  PluginLifecycleChange,
  PluginLifecycleState,
  PluginManifest,
  PluginNotification,
  PluginStartReason,
} from "@/features/plugins/types";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";
import { PLUGIN_MANIFEST, pluginFolder } from "@/test/support/plugin-fixtures";

const { cancelPluginSystemNotifications } = vi.hoisted(() => ({
  cancelPluginSystemNotifications: vi.fn(async () => {}),
}));

vi.mock("@/features/plugins/handlers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/plugins/handlers")>()),
  cancelPluginSystemNotifications,
}));

vi.mock("@/features/plugins/storage", () => ({
  listPluginStorageKeys: vi.fn(async () => []),
  getPluginStorageValue: vi.fn(async () => undefined),
  setPluginStorageValue: vi.fn(async () => {}),
  deletePluginStorageValue: vi.fn(async () => {}),
  clearPluginStorage: vi.fn(async () => {}),
  getPluginDataVersion: vi.fn(async () => null),
  setPluginDataVersion: vi.fn(async () => {}),
  getPluginDataSize: vi.fn(async () => 0),
}));

const ID = "echoes";
const PERMISSIONS: PluginManifest["permissions"] = {
  required: ["library:read"],
  optional: ["secrets"],
};

beforeEach(() => {
  localStorage.clear();
  useDataTableViewStore.setState({ views: {} });
  vi.mocked(clearPluginStorage).mockClear();
  vi.mocked(getPluginDataSize).mockReset().mockResolvedValue(0);
  cancelPluginSystemNotifications.mockClear();
});

afterEach(() => {
  registerPluginSecretStore(null);
  registerPluginFileGrantStore(null);
  localStorage.removeItem(PLUGIN_APPROVALS_STORAGE_KEY);
  localStorage.removeItem(PLUGIN_KNOWN_STORAGE_KEY);
});

function makeDirectory(
  kind: PluginDirectoryAdapter["kind"],
  folders: PluginFolder[] = [],
  options: { replaceFolder?: boolean } = {}
) {
  const map = new Map(folders.map((folder) => [folder.name, folder]));
  const removed: string[] = [];
  const adapter: PluginDirectoryAdapter = {
    kind,
    listFolders: async () => [...map.keys()],
    readFolder: async (name) => map.get(name) ?? null,
    removeFolder: async (name) => {
      if (!map.has(name)) return false;
      map.delete(name);
      removed.push(name);
      return true;
    },
  };
  if (options.replaceFolder !== false) {
    adapter.replaceFolder = async (name, files) => {
      map.set(name, { name, files: [...files] });
      return true;
    };
  }
  return { adapter, map, removed };
}

function folderNamed(
  folderName: string,
  id: string,
  manifest: Partial<PluginManifest> = {}
): PluginFolder {
  const base = pluginFolder({}, { id, name: id, ...manifest });
  return { name: folderName, files: base.files };
}

async function shippedOf(folder: PluginFolder): Promise<BuiltInPlugin> {
  const manifest = JSON.parse(
    new TextDecoder().decode(folder.files.find((file) => file.path === "manifest.json")?.bytes)
  ) as PluginManifest;
  return {
    id: manifest.id,
    manifest,
    hash: await hashPluginDirectory(folder.files),
    files: folder.files,
  };
}

function builtInFolder(): PluginFolder {
  return pluginFolder({}, { id: ID, name: "Echoes", permissions: PERMISSIONS });
}

function createFakeLifecycle() {
  const uninstalled: string[] = [];
  const states = new Map<string, PluginLifecycleState>();
  const listeners = new Set<(change: PluginLifecycleChange) => void>();
  const lifecycle: PluginLifecycle = {
    launch: async () => {},
    installed: () => [],
    intend: () => undefined,
    launchScanned: () => true,
    onLaunchScanned: () => () => {},
    surfaceReached: () => {},
    surfaceLeft: () => {},
    start: async (_pluginId: string, reason: PluginStartReason) => ({
      ok: true,
      startReason: reason,
    }),
    install: async (_pluginId: string, reason: PluginStartReason) => ({
      ok: true,
      startReason: reason,
    }),
    uninstall: (pluginId) => {
      uninstalled.push(pluginId);
      states.delete(pluginId);
    },
    stop: (pluginId) => {
      states.delete(pluginId);
    },
    state: (pluginId) => states.get(pluginId) ?? null,
    runtime: () => null,
    launchRefusal: () => null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {},
  };
  return { lifecycle, uninstalled, states };
}

interface StoreOptions {
  lifecycle?: PluginLifecycle;
  builtInSource?: BuiltInPluginSource;
  notify?: (notification: PluginNotification) => void;
}

function makeStore(directory: PluginDirectoryAdapter, options: StoreOptions = {}) {
  return createPluginManagementStore({
    directory,
    lifecycle: () => options.lifecycle ?? null,
    ...(options.builtInSource ? { builtInSource: options.builtInSource } : {}),
    ...(options.notify ? { notify: options.notify } : {}),
  });
}

async function approveFolder(folder: PluginFolder): Promise<void> {
  savePluginApproval({
    pluginId: folder.name,
    pinnedHash: await hashPluginDirectory(folder.files),
    granted: [],
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: [], optional: [] },
    approvedFiles: {},
  });
}

describe("Plugin management actions: adding", () => {
  it("addFromZip returns the installed id and refreshes the list", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);
    dir.adapter.addFromZip = async () => {
      dir.map.set(folder.name, folder);
      return folder.name;
    };

    const installed = await store.getState().addFromZip();

    expect(installed).toBe("tracer");
    expect(store.getState().plugins.tracer.installed).toBe(true);
  });

  it("addFromZip returns null when the picker is cancelled", async () => {
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);
    dir.adapter.addFromZip = async () => null;

    await expect(store.getState().addFromZip()).resolves.toBeNull();
  });

  it("addFromZip returns null when the adapter cannot install", async () => {
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);

    await expect(store.getState().addFromZip()).resolves.toBeNull();
  });

  it("addFromFolder returns null when the adapter has no folder picker", async () => {
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);

    await expect(store.getState().addFromFolder()).resolves.toBeNull();
  });

  it("propagates an adapter error so the UI can toast it", async () => {
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);
    dir.adapter.addFromZip = async () => {
      throw new Error("the .zip could not be read");
    };

    await expect(store.getState().addFromZip()).rejects.toThrow("the .zip could not be read");
  });

  it("re-adding a removed id stays removed and installed until approved", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    saveKnownPlugin({
      pluginId: "tracer",
      manifest: { ...PLUGIN_MANIFEST, id: "tracer", name: "Tracer" },
      builtIn: false,
      removed: true,
    });
    expect(getPluginApproval("tracer")).toBeNull();

    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);
    dir.adapter.addFromZip = async () => {
      dir.map.set(folder.name, folder);
      return folder.name;
    };

    await store.getState().addFromZip();

    const entry = store.getState().plugins.tracer;
    expect(entry.installed).toBe(true);
    expect(entry.removed).toBe(true);
    expect(entry.review.status).toBe("not-approved");
    expect(getKnownPlugin("tracer")?.removed).toBe(true);
    expect(getPluginApproval("tracer")).toBeNull();
  });
});

describe("Plugin management actions: remove", () => {
  it("stops the runtime, deletes the folder and approval, and keeps the row", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: folder.name,
      pinnedHash: await hashPluginDirectory(folder.files),
      granted: [],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: { required: [], optional: [] },
      approvedFiles: {},
      startupError: "engine-init-failed",
    });
    const fake = createFakeLifecycle();
    fake.states.set("tracer", { status: "stopped", reason: null, refusal: null });
    const store = makeStore(dir.adapter, { lifecycle: fake.lifecycle });
    await store.getState().refresh();
    expect(store.getState().plugins.tracer.installed).toBe(true);
    expect(getPluginApproval("tracer")?.startupError).toBe("engine-init-failed");
    expect(readStoppedPlugin(fake.lifecycle, "tracer")).toEqual({
      reason: { kind: "refusal", startupError: "engine-init-failed" },
      action: "tryAgain",
    });

    await store.getState().remove("tracer", { deleteData: false });

    expect(dir.removed).toEqual(["tracer"]);
    expect(dir.map.has("tracer")).toBe(false);
    expect(getPluginApproval("tracer")).toBeNull();
    expect(getKnownPlugin("tracer")?.removed).toBe(true);
    const entry = store.getState().plugins.tracer;
    expect(entry.installed).toBe(false);
    expect(entry.removed).toBe(true);
    expect(entry.running).toBe(false);
    expect(entry.approval).toBeNull();
    expect(fake.uninstalled).toContain("tracer");
    expect(clearPluginStorage).not.toHaveBeenCalled();
    expect(readStoppedPlugin(fake.lifecycle, "tracer")).toBeNull();
  });

  it("cancels the Plugin's pending System Notifications", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().remove("tracer", { deleteData: false });

    expect(cancelPluginSystemNotifications).toHaveBeenCalledWith("tracer");
  });

  it("withdraws the removed Plugin's changed notice", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    store.setState({
      notifications: [{ pluginId: "tracer", name: "Tracer", hash: "h1:x", kind: "changed" }],
    });

    await store.getState().remove("tracer", { deleteData: false });

    expect(store.getState().notifications).toEqual([]);
  });

  it("clears the retained data when deleteData is true", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().remove("tracer", { deleteData: true });

    expect(clearPluginStorage).toHaveBeenCalledWith("tracer");
  });

  it("refreshes the shown data size after erasing it, so the row offers no Delete data", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    vi.mocked(getPluginDataSize).mockResolvedValue(4096);
    await store.getState().refreshDataSize("tracer");
    expect(store.getState().dataSizes.tracer).toBe(4096);

    vi.mocked(getPluginDataSize).mockResolvedValue(0);
    await store.getState().remove("tracer", { deleteData: true });

    expect(clearPluginStorage).toHaveBeenCalledWith("tracer");
    expect(store.getState().dataSizes.tracer).toBe(0);
  });

  it("removes every folder when two folders declare the same id", async () => {
    const dir = makeDirectory("web", [
      folderNamed("tracer-a", "tracer"),
      folderNamed("tracer-b", "tracer"),
    ]);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    expect([...store.getState().plugins.tracer.duplicateFolders].sort()).toEqual([
      "tracer-a",
      "tracer-b",
    ]);

    await store.getState().remove("tracer", { deleteData: false });

    expect([...dir.removed].sort()).toEqual(["tracer-a", "tracer-b"]);
    expect(dir.map.has("tracer-a")).toBe(false);
    expect(dir.map.has("tracer-b")).toBe(false);
  });

  it("removal erases this Plugin's secrets and no other Plugin's", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    const secrets = createMemoryPluginSecretStore();
    await secrets.set("tracer", "token", "tracer-token");
    await secrets.set("echoes", "token", "echoes-token");
    registerPluginSecretStore(secrets);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().remove("tracer", { deleteData: false });

    await expect(secrets.listNames("tracer")).resolves.toEqual([]);
    await expect(secrets.read("tracer", "token")).resolves.toBeNull();
    await expect(secrets.read("echoes", "token")).resolves.toBe("echoes-token");
  });

  it("removal ends this Plugin's File Grants and no other Plugin's", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    const grants = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.pdf", bytes: new Uint8Array([1]) },
      { pluginId: "echoes", name: "b.pdf", bytes: new Uint8Array([2]) },
    ]);
    registerPluginFileGrantStore(grants);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().remove("tracer", { deleteData: false });

    await expect(grants.list("tracer")).resolves.toEqual([]);
    await expect(grants.list("echoes")).resolves.toMatchObject([{ name: "b.pdf" }]);
  });

  it("removal prunes this Plugin's Table Views and leaves other Tables' views alone", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    const views = useDataTableViewStore.getState();
    views.setView("plugin.tracer.report", { density: "compact" });
    views.setView("plugin.echoes.report", { density: "compact" });
    views.setView("settings.backups", { density: "compact" });

    await store.getState().remove("tracer", { deleteData: false });

    expect(Object.keys(useDataTableViewStore.getState().views).sort()).toEqual([
      "plugin.echoes.report",
      "settings.backups",
    ]);
  });

  it("lets a secret-store failure reject the removal, like the other removal steps", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    registerPluginSecretStore({
      ...createMemoryPluginSecretStore(),
      clearPlugin: async () => {
        throw new Error("keychain locked");
      },
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await expect(store.getState().remove("tracer", { deleteData: false })).rejects.toThrow(
      "keychain locked"
    );
    expect(dir.map.has("tracer")).toBe(false);
  });
});

describe("Plugin management actions: disable", () => {
  it("cancels the Plugin's pending System Notifications", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    store.getState().disable("tracer");

    expect(cancelPluginSystemNotifications).toHaveBeenCalledWith("tracer");
  });
});

describe("Plugin management actions: revoke", () => {
  const PERMISSIONS_WITH_FILES: PluginManifest["permissions"] = {
    required: ["library:read"],
    optional: ["files:pick", "secrets"],
  };

  async function setupWithFileGrants() {
    const folder = pluginFolder(
      {},
      { id: "tracer", name: "Tracer", permissions: PERMISSIONS_WITH_FILES }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: await hashPluginDirectory(folder.files),
      granted: ["library:read", "files:pick", "secrets"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_FILES,
      approvedFiles: {},
    });
    const grants = createMemoryPluginFileGrantStore([
      { pluginId: "tracer", name: "a.pdf", bytes: new Uint8Array([1]) },
      { pluginId: "echoes", name: "b.pdf", bytes: new Uint8Array([2]) },
    ]);
    registerPluginFileGrantStore(grants);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    return { store, grants };
  }

  it("ends the Plugin's File Grants when files:pick is revoked", async () => {
    const { store, grants } = await setupWithFileGrants();

    await store.getState().revoke("tracer", "files:pick");

    await expect(grants.list("tracer")).resolves.toEqual([]);
    await expect(grants.list("echoes")).resolves.toMatchObject([{ name: "b.pdf" }]);
  });

  it("keeps the Plugin's File Grants when another permission is revoked", async () => {
    const { store, grants } = await setupWithFileGrants();

    await store.getState().revoke("tracer", "secrets");

    await expect(grants.list("tracer")).resolves.toMatchObject([{ name: "a.pdf" }]);
  });

  const PERMISSIONS_WITH_NOTIFICATIONS: PluginManifest["permissions"] = {
    required: ["library:read"],
    optional: ["system-notifications", "secrets"],
  };

  async function setupWithNotifications() {
    const folder = pluginFolder(
      {},
      { id: "tracer", name: "Tracer", permissions: PERMISSIONS_WITH_NOTIFICATIONS }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: await hashPluginDirectory(folder.files),
      granted: ["library:read", "system-notifications", "secrets"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_NOTIFICATIONS,
      approvedFiles: {},
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    return store;
  }

  it("cancels pending System Notifications when system-notifications is revoked", async () => {
    const store = await setupWithNotifications();

    await store.getState().revoke("tracer", "system-notifications");

    expect(cancelPluginSystemNotifications).toHaveBeenCalledWith("tracer");
  });

  it("keeps them when another optional permission is revoked", async () => {
    const store = await setupWithNotifications();

    await store.getState().revoke("tracer", "secrets");

    expect(cancelPluginSystemNotifications).not.toHaveBeenCalled();
  });
});

describe("Plugin management actions: runtime network hosts", () => {
  const PERMISSIONS_WITH_HOSTS: PluginManifest["permissions"] = {
    required: ["library:read", "hosts:request"],
    optional: ["secrets"],
  };

  it("grants a runtime host, saves it in the approval, and updates the store entry", async () => {
    const folder = pluginFolder(
      {},
      { id: "tracer", name: "Tracer", permissions: PERMISSIONS_WITH_HOSTS }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: await hashPluginDirectory(folder.files),
      granted: ["library:read", "hosts:request"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_HOSTS,
      approvedFiles: {},
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().grantRuntimeHost("tracer", "self.example.com");

    expect(getPluginApproval("tracer")?.granted).toEqual([
      "library:read",
      "hosts:request",
      "network:self.example.com",
    ]);
    expect(store.getState().plugins.tracer.approval?.granted).toEqual([
      "library:read",
      "hosts:request",
      "network:self.example.com",
    ]);
  });

  it("keeps runtime hosts when re-approving a copy after toggling an optional permission", async () => {
    const folder = pluginFolder(
      {},
      { id: "tracer", name: "Tracer", permissions: PERMISSIONS_WITH_HOSTS }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: await hashPluginDirectory(folder.files),
      granted: ["library:read", "hosts:request", "network:self.example.com"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_HOSTS,
      approvedFiles: {},
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    const result = await store.getState().approve("tracer", ["secrets"]);

    expect(result).toEqual({ ok: true });
    expect(getPluginApproval("tracer")?.granted).toEqual([
      "library:read",
      "hosts:request",
      "secrets",
      "network:self.example.com",
    ]);
  });

  it("keeps runtime hosts when reviewing an update that still declares hosts:request", async () => {
    const folder = pluginFolder(
      {},
      {
        id: "tracer",
        name: "Tracer",
        version: "1.1.0",
        permissions: PERMISSIONS_WITH_HOSTS,
      }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: "h1:old",
      granted: ["library:read", "hosts:request", "secrets", "network:self.example.com"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_HOSTS,
      approvedFiles: {},
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().markReviewed("tracer");

    expect(getPluginApproval("tracer")?.granted).toEqual([
      "library:read",
      "hosts:request",
      "secrets",
      "network:self.example.com",
    ]);
  });

  it("drops runtime hosts when reviewing an update that no longer declares hosts:request", async () => {
    const permissions: PluginManifest["permissions"] = {
      required: ["library:read"],
      optional: ["secrets"],
    };
    const folder = pluginFolder(
      {},
      { id: "tracer", name: "Tracer", version: "1.1.0", permissions }
    );
    const dir = makeDirectory("web", [folder]);
    savePluginApproval({
      pluginId: "tracer",
      pinnedHash: "h1:old",
      granted: ["library:read", "hosts:request", "secrets", "network:self.example.com"],
      enabled: true,
      approvedVersion: "1.0.0",
      approvedPermissions: PERMISSIONS_WITH_HOSTS,
      approvedFiles: {},
    });
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await store.getState().markReviewed("tracer");

    expect(getPluginApproval("tracer")?.granted).toEqual(["library:read", "secrets"]);
  });
});

describe("Plugin management actions: delete data", () => {
  it("clears the retained namespace and keeps the removed row", async () => {
    saveKnownPlugin({
      pluginId: "tracer",
      manifest: { ...PLUGIN_MANIFEST, id: "tracer", name: "Tracer" },
      builtIn: false,
      removed: true,
    });
    const dir = makeDirectory("web");
    const store = makeStore(dir.adapter);
    await store.getState().refresh();
    expect(store.getState().plugins.tracer.removed).toBe(true);

    await store.getState().deleteData("tracer");

    expect(clearPluginStorage).toHaveBeenCalledWith("tracer");
    const entry = store.getState().plugins.tracer;
    expect(entry).toBeDefined();
    expect(entry.removed).toBe(true);
    expect(entry.installed).toBe(false);
    expect(store.getState().dataSizes.tracer).toBe(0);
  });
});

describe("Plugin management actions: reinstall a Built-in", () => {
  async function builtInSetup() {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped]);
    const fake = createFakeLifecycle();
    const store = makeStore(dir.adapter, { builtInSource: source, lifecycle: fake.lifecycle });
    return { shipped, built, dir, store };
  }

  it("writes the shipped copy, clears removed, and pre-grants afresh", async () => {
    const { dir, store } = await builtInSetup();
    await store.getState().refresh();
    expect(getPluginApproval(ID)?.granted).toEqual(["library:read", "secrets"]);
    await store.getState().revoke(ID, "secrets");
    await store.getState().remove(ID, { deleteData: true });
    expect(getPluginApproval(ID)).toBeNull();
    expect(store.getState().plugins[ID].removed).toBe(true);

    const result = await store.getState().reinstallBuiltIn(ID);

    expect(result).toBe(true);
    expect(dir.map.has(ID)).toBe(true);
    const approval = getPluginApproval(ID);
    expect(approval).toMatchObject({ granted: ["library:read", "secrets"], enabled: false });
    expect(store.getState().plugins[ID]).toMatchObject({
      installed: true,
      removed: false,
      modified: false,
      review: { status: "approved" },
    });
  });

  it("returns false for a third-party Plugin", async () => {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    await approveFolder(folder);
    const store = makeStore(dir.adapter);
    await store.getState().refresh();

    await expect(store.getState().reinstallBuiltIn("tracer")).resolves.toBe(false);
  });

  it("returns false when the adapter cannot write a folder", async () => {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped], { replaceFolder: false });
    const store = makeStore(dir.adapter, { builtInSource: source });
    await store.getState().refresh();

    await expect(store.getState().reinstallBuiltIn(ID)).resolves.toBe(false);
  });
});

describe("Plugin management actions: app updates respect removal", () => {
  it("does not pre-grant a removed Built-in whose folder is present again", async () => {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped]);
    saveKnownPlugin({
      pluginId: ID,
      manifest: built.manifest,
      builtIn: true,
      removed: true,
    });
    const store = makeStore(dir.adapter, { builtInSource: source });

    await store.getState().refresh();

    expect(getPluginApproval(ID)).toBeNull();
    expect(store.getState().plugins[ID].review.status).toBe("not-approved");
  });

  it("does not pre-grant a Built-in the app has not removed", async () => {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped]);
    const store = makeStore(dir.adapter, { builtInSource: source });

    await store.getState().refresh();

    expect(getPluginApproval(ID)).toMatchObject({ enabled: false });
  });

  it("stays removed across repeated refreshes until reinstalled or approved", async () => {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped]);
    saveKnownPlugin({
      pluginId: ID,
      manifest: built.manifest,
      builtIn: true,
      removed: true,
    });
    const store = makeStore(dir.adapter, { builtInSource: source });

    await store.getState().refresh();
    await store.getState().refresh();

    expect(getPluginApproval(ID)).toBeNull();
    expect(store.getState().plugins[ID].review.status).toBe("not-approved");
    expect(store.getState().plugins[ID].removed).toBe(true);
  });

  it("clears the removed mark once an approval exists", async () => {
    const shipped = builtInFolder();
    const built = await shippedOf(shipped);
    const source: BuiltInPluginSource = { list: async () => [built] };
    const dir = makeDirectory("web", [shipped]);
    saveKnownPlugin({
      pluginId: ID,
      manifest: built.manifest,
      builtIn: true,
      removed: true,
    });
    await approveFolder({ name: ID, files: shipped.files });
    const store = makeStore(dir.adapter, { builtInSource: source });

    await store.getState().refresh();

    expect(getKnownPlugin(ID)?.removed).toBe(false);
    expect(store.getState().plugins[ID].removed).toBe(false);
  });
});

describe("Plugin management actions: data size and the 50 MB warning", () => {
  async function sizeSetup() {
    const folder = pluginFolder({}, { id: "tracer", name: "Tracer" });
    const dir = makeDirectory("web", [folder]);
    const notified: PluginNotification[] = [];
    const store = makeStore(dir.adapter, { notify: (notification) => notified.push(notification) });
    await store.getState().refresh();
    return { store, notified };
  }

  it("dataSize returns the stored data size", async () => {
    const { store } = await sizeSetup();
    vi.mocked(getPluginDataSize).mockResolvedValue(1234);

    await expect(store.getState().dataSize("tracer")).resolves.toBe(1234);
  });

  it("warns once when a refreshed size passes 50 MB", async () => {
    const { store, notified } = await sizeSetup();
    vi.mocked(getPluginDataSize).mockResolvedValue(PLUGIN_DATA_SIZE_WARNING_BYTES);

    await store.getState().refreshDataSize("tracer");

    expect(store.getState().dataSizes.tracer).toBe(PLUGIN_DATA_SIZE_WARNING_BYTES);
    expect(store.getState().notifications).toHaveLength(1);
    expect(store.getState().notifications[0]).toMatchObject({ pluginId: "tracer", kind: "size" });
    expect(notified).toHaveLength(1);
    expect(getKnownPlugin("tracer")?.dataSizeWarned).toBe(true);

    await store.getState().refreshDataSize("tracer");
    expect(store.getState().notifications).toHaveLength(1);
    expect(notified).toHaveLength(1);
  });

  it("adds no notification under 50 MB", async () => {
    const { store, notified } = await sizeSetup();
    vi.mocked(getPluginDataSize).mockResolvedValue(PLUGIN_DATA_SIZE_WARNING_BYTES - 1);

    await store.getState().refreshDataSize("tracer");

    expect(store.getState().dataSizes.tracer).toBe(PLUGIN_DATA_SIZE_WARNING_BYTES - 1);
    expect(store.getState().notifications).toHaveLength(0);
    expect(notified).toHaveLength(0);
  });
});
