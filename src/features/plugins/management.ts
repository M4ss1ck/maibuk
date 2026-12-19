import { create } from "zustand";
import { useDataTableViewStore } from "@/features/data-table/view-store";
import {
  approveBuiltInCopy,
  approvePluginCopy,
  clearStartupError,
  disablePlugin,
  enablePlugin,
  getPluginApproval,
  grantRuntimeNetworkHost,
  keepRuntimeNetworkHosts,
  recordStartupError,
  removePluginApproval,
  revokePermission,
  savePluginApproval,
} from "@/features/plugins/approvals";
import { createBuiltInPluginSource } from "@/features/plugins/builtin";
import { hashPluginDirectory, pluginFileDigests } from "@/features/plugins/directory-hash";
import {
  getKnownPlugin,
  listKnownPlugins,
  markPluginDataSizeWarned,
  markPluginRemoved,
  saveKnownPlugin,
} from "@/features/plugins/known";
import { manifestRunsOn } from "@/features/plugins/host-platform";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { planPluginModules } from "@/features/plugins/modules";
import { applyPluginLocale } from "@/features/plugins/manifest-constants";
import { reviewPluginCopy } from "@/features/plugins/review";
import { getPluginFileGrantStore } from "@/features/plugins/file-grants";
import { cancelPluginSystemNotifications } from "@/features/plugins/handlers";
import { getPluginSecretStore } from "@/features/plugins/secret-store";
import { clearPluginStorage, getPluginDataSize } from "@/features/plugins/storage";
import type {
  BuiltInPlugin,
  PluginActivationResult,
  PluginApproval,
  PluginFolder,
  PluginLifecycleStopReason,
  PluginLocale,
  PluginManagement,
  PluginManagementEntry,
  PluginManagementOptions,
  PluginManifest,
  PluginNotification,
  PluginPermissionId,
} from "@/features/plugins/types";
import { useSettingsStore } from "@/features/settings/store";
import type { Language } from "@/features/settings/types";
import { getPluginDirectory } from "@/lib/platform";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";

type DevicePlatform = PluginDirectoryAdapter["kind"];

export const PLUGIN_DATA_SIZE_WARNING_BYTES = 50 * 1024 * 1024;

export {
  PLUGIN_HOST_UNSUPPORTED_PLATFORMS,
  manifestRunsOn,
  pluginsRunOn,
} from "@/features/plugins/host-platform";

export function isSupported(manifest: PluginManifest, platform: DevicePlatform): boolean {
  return manifestRunsOn(manifest.platforms as readonly string[] | undefined, platform);
}

function stopShownReason(
  reason: PluginLifecycleStopReason | null
): PluginLifecycleStopReason | null {
  if (reason === null || reason === "requested" || reason === "idle") return null;
  return reason;
}

function defaultNotify(_notification: PluginNotification): void {}

let runtimeModule: Promise<typeof import("@/features/plugins/runtime")> | null = null;
function loadRuntime(): Promise<typeof import("@/features/plugins/runtime")> {
  runtimeModule ??= import("@/features/plugins/runtime");
  return runtimeModule;
}

let contributionsModule: Promise<typeof import("@/features/plugins/contributions")> | null = null;
function loadContributions(): Promise<typeof import("@/features/plugins/contributions")> {
  contributionsModule ??= import("@/features/plugins/contributions");
  return contributionsModule;
}

async function readFolderLocales(
  folder: PluginFolder,
  manifest: PluginManifest
): Promise<Partial<Record<Language, PluginLocale>>> {
  const { readPluginLocales } = await loadContributions();
  return readPluginLocales(folder, manifest);
}

export function localizedPluginManifest(
  entry: Pick<PluginManagementEntry, "manifest" | "locales">,
  language: Language
): PluginManifest {
  return applyPluginLocale(entry.manifest, entry.locales[language] ?? {});
}

export interface CurrentCopy {
  manifest: PluginManagementEntry["manifest"];
  digests: Map<string, string>;
  hash: string;
  locales?: Partial<Record<Language, PluginLocale>>;
}

export function repinnedBuiltInApproval(
  approval: PluginApproval,
  copy: CurrentCopy,
  builtIn: BuiltInPlugin
): PluginApproval {
  return {
    ...approval,
    pinnedHash: copy.hash,
    approvedVersion: copy.manifest.version,
    approvedPermissions: {
      required: [...copy.manifest.permissions.required],
      optional: [...copy.manifest.permissions.optional],
    },
    approvedFiles: Object.fromEntries(copy.digests),
    builtIn: { shippedHash: builtIn.hash },
    notifiedBuiltInHash: builtIn.hash,
  };
}

export function createPluginManagementStore(options: PluginManagementOptions = {}) {
  const getLifecycle = options.lifecycle ?? getPluginLifecycle;
  const notify = options.notify ?? defaultNotify;
  const builtInSource = options.builtInSource ?? createBuiltInPluginSource();
  const isDevelopmentMode =
    options.isDevelopmentMode ?? (() => useSettingsStore.getState().pluginDevelopmentMode);
  const debounceMs = options.debounceMs ?? 300;
  const notified = new Map<string, string>();
  const notifiedBuiltIn = new Map<string, string>();

  async function readCopy(pluginId: string): Promise<CurrentCopy | null> {
    const directory = options.directory ?? (await getPluginDirectory());
    const folder = await directory.readFolder(pluginId);
    if (!folder) return null;
    const isBuiltIn = (await listBuiltIns()).has(pluginId);
    const { readPluginManifest } = await loadRuntime();
    const read = readPluginManifest(folder, { builtIn: isBuiltIn });
    if (!read.ok) return null;
    try {
      const digests = await pluginFileDigests(folder.files);
      const hash = await hashPluginDirectory(folder.files);
      const locales = await readFolderLocales(folder, read.manifest);
      return { manifest: read.manifest, digests, hash, locales };
    } catch {
      return null;
    }
  }

  async function listBuiltIns(): Promise<Map<string, BuiltInPlugin>> {
    const list = await builtInSource.list();
    return new Map(list.map((entry) => [entry.id, entry]));
  }

  function running(pluginId: string): boolean {
    const state = getLifecycle()?.state(pluginId) ?? null;
    return state !== null && state.status !== "stopped";
  }

  function emitPermissionsChanged(pluginId: string): void {
    const broker = getLifecycle()?.runtime(pluginId)?.broker;
    const approval = getPluginApproval(pluginId);
    if (!broker || !approval) return;
    broker.emit("permissions.changed", { permissions: [...approval.granted] });
  }

  function stoppedOf(pluginId: string): PluginManagementEntry["stopped"] {
    const state = getLifecycle()?.state(pluginId) ?? null;
    if (state === null || state.status !== "stopped") return null;
    const reason = stopShownReason(state.reason);
    return reason === null ? null : { reason };
  }

  async function devicePlatform(): Promise<DevicePlatform> {
    return (options.directory ?? (await getPluginDirectory())).kind;
  }

  function buildEntry(input: {
    pluginId: string;
    copy: CurrentCopy;
    approval: PluginApproval | null;
    builtIn: BuiltInPlugin | undefined;
    platform: DevicePlatform;
    installed: boolean;
    removed: boolean;
    available: boolean;
    duplicateFolders: string[];
  }): PluginManagementEntry {
    const { pluginId, copy, approval, builtIn, platform, installed } = input;
    const review = reviewPluginCopy({
      approval,
      digests: copy.digests,
      hash: copy.hash,
      manifest: copy.manifest,
    });
    const modified = installed && builtIn !== undefined && copy.hash !== builtIn.hash;
    const updateAvailable =
      builtIn !== undefined &&
      modified &&
      approval?.builtIn !== undefined &&
      approval.builtIn.shippedHash !== builtIn.hash;
    return {
      pluginId,
      manifest: copy.manifest,
      approval,
      review,
      running: installed ? running(pluginId) : false,
      builtIn: builtIn !== undefined,
      modified,
      updateAvailable,
      installed,
      removed: input.removed,
      available: input.available,
      unsupported: !isSupported(copy.manifest, platform),
      duplicateFolders: input.duplicateFolders,
      stopped: installed ? stoppedOf(pluginId) : null,
      locales: copy.locales ?? {},
    };
  }

  async function installedEntry(
    pluginId: string,
    copy: CurrentCopy,
    approval: PluginApproval | null,
    builtIn: BuiltInPlugin | undefined
  ): Promise<PluginManagementEntry> {
    return buildEntry({
      pluginId,
      copy,
      approval,
      builtIn,
      platform: await devicePlatform(),
      installed: true,
      removed: false,
      available: false,
      duplicateFolders: [],
    });
  }

  async function modifiedBuiltInCopy(
    manifest: PluginManagementEntry["manifest"],
    builtIn: BuiltInPlugin
  ): Promise<PluginApproval> {
    const shippedDigests = await pluginFileDigests(builtIn.files);
    return {
      pluginId: manifest.id,
      pinnedHash: builtIn.hash,
      granted: [],
      enabled: false,
      approvedVersion: builtIn.manifest.version,
      approvedPermissions: {
        required: [...builtIn.manifest.permissions.required],
        optional: [...builtIn.manifest.permissions.optional],
      },
      approvedFiles: Object.fromEntries(shippedDigests),
      builtIn: { shippedHash: builtIn.hash },
    };
  }

  return create<PluginManagement>((set, get) => {
    let unsubscribe: (() => void) | null = null;
    let unwatch: (() => void) | null = null;
    const changeTimers = new Map<string, ReturnType<typeof setTimeout>>();

    async function reportChanged(pluginId: string): Promise<void> {
      const copy = await readCopy(pluginId);
      if (!copy) return;
      get().notifyChanged(pluginId, copy.hash);
    }

    function withdrawNotice(pluginId: string, kinds: PluginNotification["kind"][]): void {
      set((state) => ({
        notifications: state.notifications.filter(
          (current) => current.pluginId !== pluginId || !kinds.includes(current.kind)
        ),
      }));
    }

    function warnDataSizeOnce(pluginId: string, size: number): void {
      if (size < PLUGIN_DATA_SIZE_WARNING_BYTES) return;
      if (getKnownPlugin(pluginId)?.dataSizeWarned === true) return;
      markPluginDataSizeWarned(pluginId);
      const name = get().plugins[pluginId]?.manifest.name ?? pluginId;
      const notification: PluginNotification = { pluginId, name, hash: "", kind: "size" };
      set((state) => ({
        notifications: [
          ...state.notifications.filter((current) => current.pluginId !== pluginId),
          notification,
        ],
      }));
      notify(notification);
    }

    function ensureSubscribed(): void {
      if (unsubscribe) return;
      const lifecycle = getLifecycle();
      if (!lifecycle) return;
      unsubscribe = lifecycle.subscribe((change) => {
        const state = change.state;
        const reason = state.status === "stopped" ? stopShownReason(state.reason) : null;
        set((current) => {
          const entry = current.plugins[change.pluginId];
          if (!entry) return {};
          const running = state.status !== "stopped";
          const stopped = reason === null ? null : { reason };
          if (entry.running === running && entry.stopped?.reason === stopped?.reason) return {};
          return {
            plugins: {
              ...current.plugins,
              [change.pluginId]: { ...entry, running, stopped },
            },
          };
        });
        if (state.status === "stopped" && state.refusal?.code === "review-required") {
          void reportChanged(change.pluginId);
        }
      });
    }

    async function applyApproval(
      pluginId: string,
      copy: CurrentCopy,
      approval: PluginApproval,
      builtIn: BuiltInPlugin | undefined
    ): Promise<void> {
      const entry = await installedEntry(pluginId, copy, approval, builtIn);
      set((state) => ({ plugins: { ...state.plugins, [pluginId]: entry } }));
    }

    async function start(pluginId: string): Promise<void> {
      const lifecycle = getLifecycle();
      if (!lifecycle) return;
      const result = await lifecycle.install(pluginId, "enable");
      await applyStartResult(pluginId, result);
      set((state) => {
        const entry = state.plugins[pluginId];
        if (!entry) return {};
        return {
          plugins: {
            ...state.plugins,
            [pluginId]: {
              ...entry,
              approval: getPluginApproval(pluginId) ?? entry.approval,
              running: running(pluginId),
              stopped: stoppedOf(pluginId),
            },
          },
        };
      });
    }

    async function applyStartResult(
      pluginId: string,
      result: PluginActivationResult
    ): Promise<void> {
      if (!result.ok) {
        recordStartupError(pluginId, result.refusal);
        return;
      }
      clearStartupError(pluginId);
    }

    function stopWatching(): void {
      if (unwatch !== null) {
        unwatch();
        unwatch = null;
      }
      for (const timer of changeTimers.values()) clearTimeout(timer);
      changeTimers.clear();
    }

    function syncWatcher(directory: PluginDirectoryAdapter): void {
      if (!isDevelopmentMode()) {
        stopWatching();
        return;
      }
      if (unwatch !== null || !directory.watch) return;
      unwatch = directory.watch((pluginId) => scheduleChange(pluginId));
    }

    function scheduleChange(pluginId: string): void {
      const existing = changeTimers.get(pluginId);
      if (existing !== undefined) clearTimeout(existing);
      changeTimers.set(
        pluginId,
        setTimeout(() => {
          changeTimers.delete(pluginId);
          void reloadDevelopmentCopy(pluginId);
        }, debounceMs)
      );
    }

    async function reloadDevelopmentCopy(pluginId: string): Promise<void> {
      if (!isDevelopmentMode()) return;
      const approval = getPluginApproval(pluginId);
      if (!approval || !approval.enabled) return;
      const directory = options.directory ?? (await getPluginDirectory());
      const first = await directory.readFolder(pluginId);
      if (!first) return;
      const second = await directory.readFolder(pluginId);
      if (!second) return;
      let firstHash: string;
      let secondHash: string;
      try {
        firstHash = await hashPluginDirectory(first.files);
        secondHash = await hashPluginDirectory(second.files);
      } catch {
        return;
      }
      if (firstHash !== secondHash) return;
      const builtIn = (await listBuiltIns()).get(pluginId);
      const { readPluginManifest } = await loadRuntime();
      const read = readPluginManifest(second, { builtIn: builtIn !== undefined });
      if (!read.ok) return;
      let plan: Awaited<ReturnType<typeof planPluginModules>>;
      try {
        plan = await planPluginModules(second.files, read.manifest.entry);
      } catch {
        return;
      }
      if (!plan.ok) return;
      const digests = await pluginFileDigests(second.files);
      const locales = await readFolderLocales(second, read.manifest);
      const missing = read.manifest.permissions.required.filter(
        (permission) => !approval.granted.includes(permission)
      );
      if (missing.length > 0) {
        const entry = await installedEntry(
          pluginId,
          { manifest: read.manifest, digests, hash: secondHash, locales },
          approval,
          builtIn
        );
        set((state) => ({ plugins: { ...state.plugins, [pluginId]: entry } }));
        return;
      }
      const next: PluginApproval = {
        ...approval,
        pinnedHash: secondHash,
        approvedVersion: read.manifest.version,
        approvedPermissions: {
          required: [...read.manifest.permissions.required],
          optional: [...read.manifest.permissions.optional],
        },
        approvedFiles: Object.fromEntries(digests),
      };
      delete next.startupError;
      savePluginApproval(next);
      const lifecycle = getLifecycle();
      if (lifecycle) {
        lifecycle.stop(pluginId);
        const result = await lifecycle.install(pluginId, "update");
        await applyStartResult(pluginId, result);
      }
      const refreshed = await installedEntry(
        pluginId,
        { manifest: read.manifest, digests, hash: secondHash, locales },
        getPluginApproval(pluginId) ?? next,
        builtIn
      );
      set((state) => ({ plugins: { ...state.plugins, [pluginId]: refreshed } }));
    }

    function notifyBuiltInUpdate(pluginId: string, name: string, shippedHash: string): void {
      const approval = getPluginApproval(pluginId);
      if (!approval) return;
      if (approval.builtIn?.keptModifiedHash === shippedHash) return;
      if (
        approval.notifiedBuiltInHash === shippedHash ||
        notifiedBuiltIn.get(pluginId) === shippedHash
      ) {
        return;
      }
      notifiedBuiltIn.set(pluginId, shippedHash);
      const record: PluginApproval = { ...approval, notifiedBuiltInHash: shippedHash };
      savePluginApproval(record);
      set((state) => ({
        plugins: state.plugins[pluginId]
          ? { ...state.plugins, [pluginId]: { ...state.plugins[pluginId], approval: record } }
          : state.plugins,
        notifications: [
          ...state.notifications.filter((current) => current.pluginId !== pluginId),
          { pluginId, name, hash: shippedHash, kind: "available" },
        ],
      }));
      notify({ pluginId, name, hash: shippedHash, kind: "available" });
    }

    const store: PluginManagement = {
      plugins: {},
      notifications: [],
      dataSizes: {},
      endpoint: { state: "off" },

      setEndpoint(state) {
        set({ endpoint: state });
      },

      async refresh() {
        ensureSubscribed();
        const directory = options.directory ?? (await getPluginDirectory());
        syncWatcher(directory);
        const platform = directory.kind;
        const names = await directory.listFolders();
        const builtIns = await listBuiltIns();
        const { readPluginManifest } = await loadRuntime();
        const plugins: Record<string, PluginManagementEntry> = {};
        const changed: { pluginId: string; hash: string }[] = [];
        const available: { pluginId: string; name: string; hash: string }[] = [];

        const copiesById = new Map<string, { name: string; copy: CurrentCopy }[]>();
        for (const name of names) {
          const folder = await directory.readFolder(name);
          if (!folder) continue;
          const shipped = builtIns.get(name);
          const read = readPluginManifest(folder, { builtIn: shipped !== undefined });
          if (!read.ok) continue;
          let digests: Map<string, string>;
          let hash: string;
          try {
            digests = await pluginFileDigests(folder.files);
            hash = await hashPluginDirectory(folder.files);
          } catch {
            continue;
          }
          const copies = copiesById.get(read.manifest.id) ?? [];
          copies.push({
            name,
            copy: {
              manifest: read.manifest,
              digests,
              hash,
              locales: await readFolderLocales(folder, read.manifest),
            },
          });
          copiesById.set(read.manifest.id, copies);
        }

        for (const [pluginId, copies] of copiesById) {
          const duplicateFolders = copies.length > 1 ? copies.map((entry) => entry.name) : [];
          const copy = copies[0].copy;
          const manifest = copy.manifest;
          const builtIn = builtIns.get(pluginId);
          let approval = getPluginApproval(pluginId);
          const knownRemoved = getKnownPlugin(pluginId)?.removed === true;
          if (builtIn && approval === null && duplicateFolders.length === 0 && !knownRemoved) {
            approval =
              copy.hash === builtIn.hash
                ? approveBuiltInCopy(manifest, copy.hash, copy.digests, builtIn.hash)
                : await modifiedBuiltInCopy(manifest, builtIn);
            savePluginApproval(approval);
          }
          const stillRemoved = knownRemoved && approval === null;
          saveKnownPlugin({
            pluginId,
            manifest,
            builtIn: builtIn !== undefined,
            removed: stillRemoved,
          });
          const entry = buildEntry({
            pluginId,
            copy,
            approval,
            builtIn,
            platform,
            installed: true,
            removed: stillRemoved,
            available: false,
            duplicateFolders,
          });
          plugins[pluginId] = entry;
          if (builtIn) {
            if (entry.updateAvailable) {
              available.push({ pluginId, name: manifest.name, hash: builtIn.hash });
            }
          } else if (entry.review.status === "review-required") {
            changed.push({ pluginId, hash: copy.hash });
          }
        }

        for (const known of listKnownPlugins()) {
          if (plugins[known.pluginId]) continue;
          const builtIn = builtIns.get(known.pluginId);
          plugins[known.pluginId] = buildEntry({
            pluginId: known.pluginId,
            copy: { manifest: known.manifest, digests: new Map(), hash: "", locales: {} },
            approval: getPluginApproval(known.pluginId),
            builtIn,
            platform,
            installed: false,
            removed: known.removed,
            available: builtIn !== undefined && isSupported(known.manifest, platform),
            duplicateFolders: [],
          });
        }

        for (const [id, builtIn] of builtIns) {
          if (plugins[id]) continue;
          plugins[id] = buildEntry({
            pluginId: id,
            copy: { manifest: builtIn.manifest, digests: new Map(), hash: "", locales: {} },
            approval: getPluginApproval(id),
            builtIn,
            platform,
            installed: false,
            removed: false,
            available: isSupported(builtIn.manifest, platform),
            duplicateFolders: [],
          });
        }

        set({ plugins });
        if (isDevelopmentMode()) {
          for (const entry of Object.values(plugins)) {
            if (entry.installed && entry.review.status === "review-required") {
              await reloadDevelopmentCopy(entry.pluginId);
            }
          }
        } else {
          for (const { pluginId, hash } of changed) get().notifyChanged(pluginId, hash);
        }
        for (const { pluginId, name, hash } of available) {
          notifyBuiltInUpdate(pluginId, name, hash);
        }
      },

      async addFromZip() {
        const directory = options.directory ?? (await getPluginDirectory());
        const pluginId = directory.addFromZip ? await directory.addFromZip() : null;
        await get().refresh();
        return pluginId;
      },

      async addFromFolder() {
        const directory = options.directory ?? (await getPluginDirectory());
        const pluginId = directory.addFromFolder ? await directory.addFromFolder() : null;
        await get().refresh();
        return pluginId;
      },

      async approve(pluginId, optionalGranted = []) {
        const copy = await readCopy(pluginId);
        if (!copy) return { ok: false, reason: "copy-unavailable" };
        const current = getPluginApproval(pluginId);
        const review = reviewPluginCopy({
          approval: current,
          digests: copy.digests,
          hash: copy.hash,
          manifest: copy.manifest,
        });
        if (review.status === "review-required") {
          return { ok: false, reason: "review-required" };
        }
        const approval = keepRuntimeNetworkHosts(
          current,
          approvePluginCopy(copy.manifest, copy.hash, copy.digests, optionalGranted),
          copy.manifest
        );
        const builtIn = (await listBuiltIns()).get(pluginId);
        if (builtIn) approval.builtIn = { shippedHash: builtIn.hash };
        savePluginApproval(approval);
        await applyApproval(pluginId, copy, approval, builtIn);
        await start(pluginId);
        emitPermissionsChanged(pluginId);
        return { ok: true };
      },

      async revoke(pluginId, permission: PluginPermissionId) {
        const entry = get().plugins[pluginId];
        if (!entry?.approval) return;
        const next = revokePermission(entry.approval, permission, entry.manifest);
        if (next === entry.approval) return;
        if (permission === "files:pick") {
          await getPluginFileGrantStore()?.clearPlugin(pluginId);
        }
        savePluginApproval(next);
        if (permission === "system-notifications" || !next.enabled) {
          void cancelPluginSystemNotifications(pluginId);
        }
        if (!next.enabled) {
          getLifecycle()?.uninstall(pluginId);
        } else {
          emitPermissionsChanged(pluginId);
        }
        set((state) => ({
          plugins: {
            ...state.plugins,
            [pluginId]: {
              ...state.plugins[pluginId],
              approval: next,
              running: next.enabled ? state.plugins[pluginId].running : false,
            },
          },
        }));
      },

      async grantRuntimeHost(pluginId, host) {
        const approval = getPluginApproval(pluginId);
        if (!approval) return;
        const next = grantRuntimeNetworkHost(approval, host);
        if (next === approval) return;
        savePluginApproval(next);
        emitPermissionsChanged(pluginId);
        if (get().plugins[pluginId] === undefined) return;
        set((state) => ({
          plugins: {
            ...state.plugins,
            [pluginId]: {
              ...state.plugins[pluginId],
              approval: next,
            },
          },
        }));
      },

      async enable(pluginId) {
        const entry = get().plugins[pluginId];
        if (!entry?.approval) return;
        if (!entry.installed || entry.duplicateFolders.length > 0 || entry.unsupported) return;
        const result = enablePlugin(entry.approval, entry.manifest);
        if (!result.ok) return;
        savePluginApproval(result.approval);
        set((state) => ({
          plugins: {
            ...state.plugins,
            [pluginId]: {
              ...state.plugins[pluginId],
              approval: result.approval,
              stopped: null,
            },
          },
        }));
        await start(pluginId);
      },

      disable(pluginId) {
        const entry = get().plugins[pluginId];
        if (!entry?.approval) return;
        const next = disablePlugin(entry.approval);
        savePluginApproval(next);
        void cancelPluginSystemNotifications(pluginId);
        getLifecycle()?.uninstall(pluginId);
        set((state) => ({
          plugins: {
            ...state.plugins,
            [pluginId]: {
              ...state.plugins[pluginId],
              approval: next,
              running: false,
              stopped: null,
            },
          },
        }));
      },

      async restart(pluginId) {
        const lifecycle = getLifecycle();
        if (!lifecycle) return;
        const result = await lifecycle.start(pluginId, "restart");
        if (!result.ok) return;
        set((state) => {
          const entry = state.plugins[pluginId];
          if (!entry) return {};
          return {
            plugins: {
              ...state.plugins,
              [pluginId]: {
                ...entry,
                approval: getPluginApproval(pluginId) ?? entry.approval,
                running: running(pluginId),
                stopped: null,
              },
            },
          };
        });
      },

      async markReviewed(pluginId, optionalGranted) {
        const copy = await readCopy(pluginId);
        if (!copy) return;
        const approval = getPluginApproval(pluginId);
        if (!approval) return;
        const keptOptional: PluginPermissionId[] =
          optionalGranted === undefined
            ? approval.granted.filter((permission) =>
                copy.manifest.permissions.optional.includes(permission)
              )
            : copy.manifest.permissions.optional.filter((permission) =>
                optionalGranted.includes(permission)
              );
        const next = keepRuntimeNetworkHosts(
          approval,
          approvePluginCopy(copy.manifest, copy.hash, copy.digests, keptOptional),
          copy.manifest
        );
        const builtIn = (await listBuiltIns()).get(pluginId);
        if (builtIn) next.builtIn = approval.builtIn ?? { shippedHash: builtIn.hash };
        savePluginApproval(next);
        withdrawNotice(pluginId, ["changed"]);
        await applyApproval(pluginId, copy, next, builtIn);
        await start(pluginId);
        emitPermissionsChanged(pluginId);
      },

      async keepMyCopy(pluginId) {
        const entry = get().plugins[pluginId];
        const approval = getPluginApproval(pluginId);
        if (!entry?.builtIn || !approval?.builtIn) return;
        const builtIn = (await listBuiltIns()).get(pluginId);
        if (!builtIn) return;
        const next: PluginApproval = {
          ...approval,
          builtIn: { ...approval.builtIn, keptModifiedHash: builtIn.hash },
        };
        savePluginApproval(next);
        withdrawNotice(pluginId, ["available"]);
        set((state) => ({
          plugins: {
            ...state.plugins,
            [pluginId]: { ...state.plugins[pluginId], approval: next },
          },
        }));
      },

      async replaceBuiltIn(pluginId, confirmed) {
        if (!confirmed) return false;
        const entry = get().plugins[pluginId];
        if (!entry?.builtIn) return false;
        const approval = getPluginApproval(pluginId);
        if (!approval) return false;
        const builtIn = (await listBuiltIns()).get(pluginId);
        if (!builtIn) return false;
        const directory = options.directory ?? (await getPluginDirectory());
        if (!directory.replaceFolder) return false;
        let replaced: boolean;
        try {
          replaced = await directory.replaceFolder(pluginId, builtIn.files);
        } catch {
          return false;
        }
        if (!replaced) return false;
        const copy = await readCopy(pluginId);
        if (!copy) return false;
        const next = repinnedBuiltInApproval(approval, copy, builtIn);
        savePluginApproval(next);
        withdrawNotice(pluginId, ["changed", "available"]);
        await applyApproval(pluginId, copy, next, builtIn);
        return true;
      },

      async remove(pluginId, { deleteData: deleteDataOption }) {
        const entry = get().plugins[pluginId];
        get().disable(pluginId);
        const directory = options.directory ?? (await getPluginDirectory());
        if (directory.removeFolder) {
          const folders =
            entry && entry.duplicateFolders.length > 0 ? entry.duplicateFolders : [pluginId];
          for (const folder of folders) await directory.removeFolder(folder);
        }
        removePluginApproval(pluginId);
        useDataTableViewStore.getState().removePluginTables(pluginId);
        withdrawNotice(pluginId, ["changed", "available"]);
        markPluginRemoved(pluginId);
        await getPluginSecretStore()?.clearPlugin(pluginId);
        await getPluginFileGrantStore()?.clearPlugin(pluginId);
        if (deleteDataOption) await clearPluginStorage(pluginId);
        await get().refresh();
        await get().refreshDataSize(pluginId);
      },

      async deleteData(pluginId) {
        await clearPluginStorage(pluginId);
        await get().refreshDataSize(pluginId);
      },

      async reinstallBuiltIn(pluginId) {
        const entry = get().plugins[pluginId];
        if (!entry?.builtIn) return false;
        const builtIn = (await listBuiltIns()).get(pluginId);
        if (!builtIn) return false;
        const directory = options.directory ?? (await getPluginDirectory());
        if (!directory.replaceFolder) return false;
        let replaced: boolean;
        try {
          replaced = await directory.replaceFolder(pluginId, builtIn.files);
        } catch {
          return false;
        }
        if (!replaced) return false;
        const known = getKnownPlugin(pluginId);
        if (known) saveKnownPlugin({ ...known, removed: false });
        await get().refresh();
        return true;
      },

      async dataSize(pluginId) {
        return getPluginDataSize(pluginId);
      },

      async refreshDataSize(pluginId) {
        const size = await getPluginDataSize(pluginId);
        set((state) => ({ dataSizes: { ...state.dataSizes, [pluginId]: size } }));
        warnDataSizeOnce(pluginId, size);
      },

      notifyChanged(pluginId, hash) {
        const approval = getPluginApproval(pluginId);
        if (!approval) return;
        if (approval.notifiedHash === hash || notified.get(pluginId) === hash) return;
        notified.set(pluginId, hash);
        const name = get().plugins[pluginId]?.manifest.name ?? pluginId;
        const record = { ...approval, notifiedHash: hash };
        savePluginApproval(record);
        set((state) => ({
          plugins: state.plugins[pluginId]
            ? {
                ...state.plugins,
                [pluginId]: { ...state.plugins[pluginId], approval: record },
              }
            : state.plugins,
          notifications: [
            ...state.notifications.filter((current) => current.pluginId !== pluginId),
            { pluginId, name, hash, kind: "changed" },
          ],
        }));
        notify({ pluginId, name, hash, kind: "changed" });
      },

      dismissNotification(pluginId) {
        set((state) => ({
          notifications: state.notifications.filter((current) => current.pluginId !== pluginId),
        }));
      },
    };
    ensureSubscribed();
    return store;
  });
}

export const usePluginManagementStore = createPluginManagementStore();

export type PluginFilterCategory =
  | "installed"
  | "available"
  | "builtIn"
  | "disabled"
  | "removed"
  | "unsupported";

export const PLUGIN_FILTER_CATEGORIES = [
  "installed",
  "available",
  "builtIn",
  "disabled",
  "removed",
  "unsupported",
] as const satisfies readonly PluginFilterCategory[];

export function pluginFilterCategories(entry: PluginManagementEntry): PluginFilterCategory[] {
  const categories: PluginFilterCategory[] = [];
  if (entry.installed) categories.push("installed");
  if (entry.available) categories.push("available");
  if (entry.builtIn) categories.push("builtIn");
  if (entry.installed && entry.approval?.enabled !== true) categories.push("disabled");
  if (entry.removed) categories.push("removed");
  if (entry.unsupported) categories.push("unsupported");
  return categories;
}

export function countPluginsByCategory(
  entries: readonly PluginManagementEntry[]
): Record<PluginFilterCategory, number> {
  const counts: Record<PluginFilterCategory, number> = {
    installed: 0,
    available: 0,
    builtIn: 0,
    disabled: 0,
    removed: 0,
    unsupported: 0,
  };
  for (const entry of entries) {
    for (const category of pluginFilterCategories(entry)) counts[category] += 1;
  }
  return counts;
}

export function filterPluginsByCategories(
  entries: readonly PluginManagementEntry[],
  selected: readonly PluginFilterCategory[]
): PluginManagementEntry[] {
  if (selected.length === 0) return [];
  const chosen = new Set(selected);
  return entries
    .filter((entry) => pluginFilterCategories(entry).some((category) => chosen.has(category)))
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
}
