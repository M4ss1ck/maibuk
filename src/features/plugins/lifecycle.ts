import { hasLaunchAutoSyncSettled, onLaunchAutoSyncSettled } from "@/features/sync/auto-sync";
import { hasLaunchBackupSettled, onLaunchBackupSettled } from "@/features/backup/lifecycle";
import {
  isBulkSignal,
  isEntityChange,
  isLibraryAvailability,
  onBeforeBulkReplace,
  onBulkReplaceCancelled,
  onChange,
  type BulkReason,
} from "@/features/sync/change-feed";
import { PLUGIN_API_VERSION } from "@/features/plugins/api-table";
import { PLUGIN_UI_NODE_LIMIT_MARKER } from "@/plugin-sdk/ui-node-limit";
import {
  clearStartupError,
  getPluginApproval,
  recordStartupError,
} from "@/features/plugins/approvals";
import { reportPluginActivity } from "@/features/plugins/activity-report";
import { currentPluginAppearance, onPluginAppearanceChange } from "@/features/plugins/appearance";
import { createBuiltInPluginSource } from "@/features/plugins/builtin";
import { registerPluginContributions } from "@/features/plugins/contributions";
import {
  dropSeededPluginContributions,
  getPluginTools,
  onPluginContributionsChange,
} from "@/features/plugins/contributions-registry";
import { applyDeathRecord } from "@/features/plugins/crash-containment";
import { hashPluginDigests, pluginFileDigests } from "@/features/plugins/directory-hash";
import {
  clearPluginHighlights,
  invalidatePluginEditorWork,
  onEditorContentChanged,
  onEditorFocusChanged,
} from "@/features/plugins/editor-host";
import {
  boundEndpointPort,
  endpointUrlFor,
  startPluginEndpoint,
} from "@/features/plugins/endpoint";
import { createPluginHandlers } from "@/features/plugins/handlers";
import { manifestRunsOn, pluginsRunOn } from "@/features/plugins/host-platform";
import { currentPluginLanguage, onPluginLanguageChange } from "@/features/plugins/language";
import {
  getPluginLifecycle,
  setPluginLifecycleInstance,
} from "@/features/plugins/lifecycle-instance";
import { launchReads, scanApprovedPlugins, syncBuiltInPlugins } from "@/features/plugins/launch";
import { usePluginManagementStore } from "@/features/plugins/management";
import { checkPluginCompatibility } from "@/features/plugins/manifest-compat";
import {
  onShownPluginReturnTargetChange,
  shownPluginReturnLabel,
} from "@/features/plugins/navigation";
import { reviewPluginCopy } from "@/features/plugins/review";
import { STARTUP_TIMEOUT_MS, readPluginManifest, startPlugin } from "@/features/plugins/runtime";
import { pluginStopMessageKey } from "@/features/plugins/stop-messages";
import { clearToolbarPressed } from "@/features/plugins/toolbar-pressed";
import { persistPluginSidebarSnapshot } from "@/features/plugins/sidebar-snapshot";
import { getPluginDataVersion, setPluginDataVersion } from "@/features/plugins/storage";
import {
  isTutorialLibraryActive,
  settleAuthorLibraryWork,
  trackAuthorLibraryWork,
} from "@/features/tutorial/library-switch";
import type {
  InstalledPlugin,
  PluginActivationRefusal,
  PluginActivationResult,
  PluginLifecycle,
  PluginLifecycleChange,
  PluginLifecycleOptions,
  PluginLifecycleState,
  PluginLifecycleStopReason,
  PluginRuntime,
  PluginReview,
  PluginStartReason,
  PluginStartRefusal,
  PluginStopReason,
} from "@/features/plugins/types";
import { toast } from "@/components/ui/Toast";
import { APP_VERSION } from "@/constants";
import { useSettingsStore } from "@/features/settings/store";
import { useSyncStore } from "@/features/sync/store";
import i18n from "@/i18n";
import { benchMarksEnabled, pluginHeartbeatMissMarkName } from "@/lib/bench-marks";
import { waitForDatabaseReady } from "@/lib/db";
import { getPluginDirectory } from "@/lib/platform";
import { PLUGIN_MIGRATE_DATA_REQUEST } from "@/plugin-sdk/protocol";
import { recordDiagnostic } from "@/features/diagnostics";

export const HEARTBEAT_INTERVAL_MS = 1_000;
export const HEARTBEAT_MISS_LIMIT = 5;
export const IDLE_STOP_MS = 5 * 60_000;
export const INTENT_IDLE_STOP_MS = 3_000;
export const RESTART_DELAY_MS = 1_000;

export { PLUGIN_STOP_MESSAGE_KEYS } from "@/features/plugins/stop-messages";

export function pluginStoppedMessage(
  name: string,
  reason: PluginLifecycleStopReason
): string | null {
  const key = pluginStopMessageKey(reason);
  return key === null ? null : i18n.t(key, { name });
}

function isLimitStop(reason: PluginLifecycleStopReason): boolean {
  return reason !== "requested" && reason !== "idle";
}

function workerStopReason(message: string): PluginLifecycleStopReason {
  if (message.includes(PLUGIN_UI_NODE_LIMIT_MARKER)) return "remote-ui-limit";
  return /out[- ]of[- ]memory|allocation failed|not enough memory/i.test(message)
    ? "out-of-memory"
    : "crashed";
}

function refusalStopReason(refusal: PluginStartRefusal): PluginLifecycleStopReason | null {
  switch (refusal.code) {
    case "startup-timeout":
      return "startup-timeout";
    case "worker-error":
      return workerStopReason(refusal.message);
    case "health-check-failed":
      return "unresponsive";
    default:
      return null;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function benchMark(name: string): void {
  if (!benchMarksEnabled()) return;
  if (typeof performance === "undefined" || typeof performance.mark !== "function") return;
  performance.mark(name);
}

function benchMeasure(name: string, startMark: string, endMark: string): void {
  if (!benchMarksEnabled()) return;
  if (typeof performance === "undefined" || typeof performance.measure !== "function") return;
  try {
    performance.measure(name, startMark, endMark);
  } catch {}
}

const STARTUP_DEADLINE_EXCEEDED = Symbol("startup-deadline-exceeded");

async function withinStartupBudget<T>(
  work: Promise<T>,
  deadline: number
): Promise<T | typeof STARTUP_DEADLINE_EXCEEDED> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return STARTUP_DEADLINE_EXCEEDED;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof STARTUP_DEADLINE_EXCEEDED>((resolve) => {
    timer = setTimeout(() => resolve(STARTUP_DEADLINE_EXCEEDED), remaining);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export const LAUNCH_AUTO_SYNC_START_GRACE_MS = 15_000;

function whenLaunchAutoSyncSettled(): Promise<void> {
  return new Promise<void>((resolve) => {
    const offs: Array<() => void> = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const off of offs) off();
      resolve();
    };
    const check = (): void => {
      if (hasLaunchAutoSyncSettled() || !navigator.onLine) finish();
    };
    offs.push(onLaunchAutoSyncSettled(finish));
    offs.push(useSyncStore.subscribe(check));
    timer = setTimeout(() => {
      if (!useSyncStore.getState().authVerified) finish();
    }, LAUNCH_AUTO_SYNC_START_GRACE_MS);
    check();
  });
}

export async function whenPluginLaunchSettled(): Promise<void> {
  await waitForDatabaseReady();
  await whenLaunchAutoSyncSettled();
  if (!hasLaunchBackupSettled()) {
    await new Promise<void>((resolve) => {
      const off = onLaunchBackupSettled(() => {
        off();
        resolve();
      });
    });
  }
}

function defaultScheduleIdle(work: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => work());
  else setTimeout(work, 0);
}

interface Entry {
  installed: InstalledPlugin;
  state: PluginLifecycleState;
  runtime: PluginRuntime | null;
  unregisterContributions: (() => void) | null;
  surfaces: Set<string>;
  heartbeat: ReturnType<typeof setInterval> | null;
  beatInFlight: boolean;
  lastTick: number;
  misses: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  restartTimer: ReturnType<typeof setTimeout> | null;
  autoRestarted: boolean;
  limitStopped: boolean;
  generation: number;
  pendingStart: Promise<PluginActivationResult> | null;
}

export function createPluginLifecycle(options: PluginLifecycleOptions = {}): PluginLifecycle {
  const dataVersions = options.dataVersions ?? {
    get: getPluginDataVersion,
    set: setPluginDataVersion,
  };
  const whenLaunchSettled = options.whenLaunchSettled ?? whenPluginLaunchSettled;
  const scheduleIdle = options.scheduleIdle ?? defaultScheduleIdle;
  const stopMessage = options.stopMessage ?? pluginStoppedMessage;
  const reportActivity = options.reportActivity ?? reportPluginActivity;
  const handlers = options.handlers ?? createPluginHandlers;
  const isLibraryAvailable = options.isLibraryAvailable ?? (() => !isTutorialLibraryActive());
  const trackLibraryWork = options.trackLibraryWork ?? trackAuthorLibraryWork;
  const settleLibraryWork = options.settleLibraryWork ?? settleAuthorLibraryWork;
  const builtInSource = options.builtInSource ?? createBuiltInPluginSource();
  const entries = new Map<string, Entry>();
  const listeners = new Set<(change: PluginLifecycleChange) => void>();
  let disposed = false;
  let launched = false;
  let scanned = false;
  const scanListeners = new Set<() => void>();
  let pendingBulkReplace: { reason: BulkReason; pluginIds: string[] } | null = null;

  let stopSidebarSnapshot: (() => void) | null = null;
  const launchRefusals = new Map<string, PluginStartRefusal>();

  function markScanned(): void {
    if (scanned) return;
    scanned = true;
    dropSeededPluginContributions((pluginId) => launchRefusals.has(pluginId));
    if (!disposed) stopSidebarSnapshot = persistPluginSidebarSnapshot();
    for (const listener of [...scanListeners]) listener();
  }

  const reachable = new Map<string, Set<string>>();

  function surfacesOf(pluginId: string): Set<string> {
    let set = reachable.get(pluginId);
    if (!set) {
      set = new Set();
      reachable.set(pluginId, set);
    }
    return set;
  }

  function isWarmingSurface(entry: Entry, surface: string): boolean {
    if (entry.installed.manifest.warmStart !== "intent") return true;
    return surface !== "context" && !surface.startsWith("sidebar:");
  }

  function hasWarmSurface(entry: Entry): boolean {
    for (const surface of entry.surfaces) {
      if (isWarmingSurface(entry, surface)) return true;
    }
    return false;
  }

  function notify(entry: Entry): void {
    const change: PluginLifecycleChange = {
      pluginId: entry.installed.pluginId,
      name: entry.installed.manifest.name,
      state: entry.state,
    };
    for (const listener of [...listeners]) listener(change);
  }

  function setState(entry: Entry, state: PluginLifecycleState): void {
    entry.state = state;
    if (state.status !== "ready") clearToolbarPressed(entry.installed.pluginId);
    notify(entry);
  }

  function clearTimers(entry: Entry): void {
    if (entry.heartbeat !== null) {
      clearInterval(entry.heartbeat);
      entry.heartbeat = null;
    }
    if (entry.idleTimer !== null) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    if (entry.restartTimer !== null) {
      clearTimeout(entry.restartTimer);
      entry.restartTimer = null;
    }
    entry.beatInFlight = false;
    entry.misses = 0;
  }

  function armIdle(entry: Entry): void {
    if (entry.idleTimer !== null) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    if (disposed) return;
    if (entry.installed.manifest.lifecycle !== "on-demand") return;
    if (hasWarmSurface(entry)) return;
    if (entry.state.status !== "ready" && entry.state.status !== "unavailable") return;
    const intent = entry.installed.manifest.warmStart === "intent";
    entry.idleTimer = setTimeout(
      () => {
        entry.idleTimer = null;
        if (entry.runtime?.broker.hasOpenWork()) {
          armIdle(entry);
          return;
        }
        stopEntry(entry, "idle");
      },
      intent ? INTENT_IDLE_STOP_MS : IDLE_STOP_MS
    );
  }

  function applyStopPolicy(entry: Entry, reason: PluginLifecycleStopReason): void {
    const message = stopMessage(entry.installed.manifest.name, reason);
    if (message !== null) toast.error(message);
    if (!isLimitStop(reason)) return;
    if (entry.installed.manifest.lifecycle === "on-demand") {
      entry.limitStopped = true;
      return;
    }
    if (entry.autoRestarted || disposed) return;
    entry.autoRestarted = true;
    entry.restartTimer = setTimeout(() => {
      entry.restartTimer = null;
      void startEntry(entry, "restart");
    }, RESTART_DELAY_MS);
  }

  function recordPluginStopped(entry: Entry, reason: PluginLifecycleStopReason): void {
    void recordDiagnostic({ kind: "plugin-stopped", pluginId: entry.installed.pluginId, reason });
  }

  function stopEntry(entry: Entry, reason: PluginLifecycleStopReason): void {
    if (entry.state.status === "stopped") return;
    const wasStarting = entry.state.status === "starting";
    const runtime = entry.runtime;
    entry.runtime = null;
    entry.generation += 1;
    entry.pendingStart = null;
    clearTimers(entry);
    setState(entry, { status: "stopped", reason, refusal: null });
    recordPluginStopped(entry, reason);
    runtime?.stop();
    if (!wasStarting) applyStopPolicy(entry, reason);
  }

  function refuseEntry(entry: Entry, refusal: PluginActivationRefusal): void {
    entry.runtime = null;
    entry.generation += 1;
    entry.pendingStart = null;
    clearTimers(entry);
    setState(entry, { status: "stopped", reason: null, refusal });
  }

  function failStart(
    entry: Entry,
    refusal: PluginActivationRefusal,
    reason: PluginLifecycleStopReason
  ): void {
    entry.runtime = null;
    entry.generation += 1;
    entry.pendingStart = null;
    clearTimers(entry);
    setState(entry, { status: "stopped", reason, refusal });
    recordPluginStopped(entry, reason);
    applyStopPolicy(entry, reason);
  }

  function workerError(entry: Entry, message: string): void {
    const status = entry.state.status;
    if (status !== "ready" && status !== "unavailable" && status !== "starting") return;
    const reason = workerStopReason(message);
    stopEntry(entry, reason);
    if (status === "starting") applyStopPolicy(entry, reason);
  }

  function brokerStopped(entry: Entry, reason: PluginStopReason): void {
    if (entry.state.status !== "ready" && entry.state.status !== "unavailable") return;
    stopEntry(entry, reason);
  }

  function noteCall(entry: Entry): void {
    if (entry.state.status !== "ready" && entry.state.status !== "unavailable") return;
    armIdle(entry);
    noteActivity(entry);
  }

  function noteActivity(entry: Entry): void {
    reportActivity(entry.installed.pluginId, entry.installed.manifest.version);
  }

  function hasOpenPage(entry: Entry): boolean {
    for (const surface of entry.surfaces) {
      if (surface.startsWith("page:")) return true;
    }
    return false;
  }

  function startHeartbeat(entry: Entry): void {
    entry.misses = 0;
    entry.beatInFlight = false;
    entry.lastTick = Date.now();
    entry.heartbeat = setInterval(() => {
      const now = Date.now();
      const tickLate = now - entry.lastTick >= HEARTBEAT_INTERVAL_MS * 1.5;
      entry.lastTick = now;
      if (entry.beatInFlight) {
        if (tickLate) return;
        benchMark(pluginHeartbeatMissMarkName(entry.installed.pluginId));
        entry.misses += 1;
        if (entry.misses >= HEARTBEAT_MISS_LIMIT) {
          stopEntry(entry, "unresponsive");
          return;
        }
        if (entry.state.status === "ready" || entry.state.status === "unavailable") {
          setState(entry, {
            status: "unavailable",
            startReason: entry.state.startReason,
            heartbeatMisses: entry.misses,
          });
        }
        return;
      }
      const broker = entry.runtime?.broker;
      if (!broker) return;
      if (broker.hasOpenWork() || hasOpenPage(entry)) noteActivity(entry);
      entry.beatInFlight = true;
      const answered = () => {
        entry.beatInFlight = false;
        entry.misses = 0;
        if (entry.state.status === "unavailable") {
          setState(entry, { status: "ready", startReason: entry.state.startReason });
        }
      };
      void broker.request("health.check", {}).then(answered, answered);
    }, HEARTBEAT_INTERVAL_MS);
  }

  function warmStopped(entry: Entry): void {
    if (entry.state.status !== "stopped") return;
    if (entry.installed.manifest.lifecycle !== "on-demand") return;
    if (entry.limitStopped || entry.state.refusal !== null || entry.state.reason === "requested") {
      return;
    }
    void startEntry(entry, "warmStart");
  }

  function startEntry(entry: Entry, reason: PluginStartReason): Promise<PluginActivationResult> {
    if (entry.pendingStart) return entry.pendingStart;
    const pending = runStart(entry, reason).finally(() => {
      if (entry.pendingStart === pending) entry.pendingStart = null;
    });
    entry.pendingStart = pending;
    return pending;
  }

  async function runStart(
    entry: Entry,
    reason: PluginStartReason
  ): Promise<PluginActivationResult> {
    const { pluginId, manifest, folder } = entry.installed;
    if (disposed) return { ok: false, refusal: { code: "not-installed" } };
    if (entry.state.status !== "stopped") {
      return { ok: true, startReason: entry.state.startReason };
    }
    entry.limitStopped = false;
    const generation = ++entry.generation;
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    const startMark = `plugin.start:${pluginId}:begin`;
    const handshakeMark = `plugin.start:${pluginId}:handshake`;

    const liveApproval = getPluginApproval(pluginId);
    let review: PluginReview | null = null;
    let knownHash: string | undefined;
    try {
      const digests = await pluginFileDigests(folder.files);
      knownHash = await hashPluginDigests(folder.files, digests);
      review = reviewPluginCopy({
        approval: liveApproval,
        digests,
        hash: knownHash,
        manifest,
      });
    } catch {
      review = null;
      knownHash = undefined;
    }
    if (entry.generation !== generation) return { ok: false, refusal: { code: "not-installed" } };
    if (review !== null && review.status !== "approved") {
      const refusal: PluginActivationRefusal = {
        code: "review-required",
        status: review.status,
      };
      refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }
    if (liveApproval === null && review === null) {
      const refusal: PluginActivationRefusal = { code: "review-required", status: "not-approved" };
      refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }

    benchMark(startMark);
    setState(entry, { status: "starting", startReason: reason });

    const compatibility = checkPluginCompatibility(manifest, {
      apiVersion: PLUGIN_API_VERSION,
      appVersion: APP_VERSION,
    });
    if (compatibility.verdict !== "ok") {
      const refusal: PluginActivationRefusal = { code: "incompatible", compatibility };
      refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }

    const manifestVersion = manifest.dataVersion ?? 1;
    let stored: number | null;
    try {
      stored = await dataVersions.get(pluginId);
    } catch (error) {
      const refusal: PluginActivationRefusal = {
        code: "data-version-unavailable",
        message: messageOf(error),
      };
      if (entry.generation === generation) refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }
    if (entry.generation !== generation) return { ok: false, refusal: { code: "not-installed" } };
    if (stored !== null && stored > manifestVersion) {
      const refusal: PluginActivationRefusal = {
        code: "data-newer",
        stored,
        manifest: manifestVersion,
      };
      refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }

    let result: Awaited<ReturnType<typeof startPlugin>>;
    try {
      result = await startPlugin({
        folder,
        pinnedHash: (liveApproval ?? entry.installed.approval).pinnedHash,
        knownHash,
        builtIn: entry.installed.builtIn,
        startReason: reason,
        granted: () => getPluginApproval(pluginId)?.granted ?? [],
        handlers,
        createFrame: options.createFrame,
        isLibraryAvailable,
        trackLibraryWork,
        eventSnapshot: (event) => {
          if (event === "language.changed") return { language: currentPluginLanguage() };
          if (event === "appearance.changed") return currentPluginAppearance();
          if (event === "endpoint.addressChanged") {
            return { url: endpointUrlFor(usePluginManagementStore.getState().endpoint, pluginId) };
          }
          if (event === "permissions.changed") {
            return { permissions: [...(getPluginApproval(pluginId)?.granted ?? [])] };
          }
          if (event === "navigation.returnTargetChanged") {
            return { label: shownPluginReturnLabel(pluginId) };
          }
          return undefined;
        },
        timeoutMs: Math.max(0, deadline - Date.now()),
        onWorkerError: (message) => workerError(entry, message),
        onBrokerStop: (brokerReason) => brokerStopped(entry, brokerReason),
        onCall: () => noteCall(entry),
      });
    } catch (error) {
      const refusal: PluginActivationRefusal = { code: "worker-error", message: messageOf(error) };
      if (entry.generation === generation) refuseEntry(entry, refusal);
      return { ok: false, refusal };
    }

    if (entry.generation !== generation) {
      if (result.ok) result.plugin.stop();
      return { ok: false, refusal: { code: "not-installed" } };
    }

    if (!result.ok) {
      const refusal = result.refusal;
      const stopReason = refusalStopReason(refusal);
      if (stopReason === null) {
        refuseEntry(entry, refusal);
        return { ok: false, refusal };
      }
      failStart(entry, refusal, stopReason);
      return { ok: false, refusal };
    }

    entry.runtime = result.plugin;
    benchMark(handshakeMark);
    benchMeasure(`plugin.start.host:${pluginId}`, startMark, handshakeMark);

    if (stored !== null && stored < manifestVersion) {
      try {
        const migration = await withinStartupBudget(
          result.plugin.broker.request(PLUGIN_MIGRATE_DATA_REQUEST, { from: stored }),
          deadline
        );
        if (migration === STARTUP_DEADLINE_EXCEEDED) {
          result.plugin.stop();
          if (entry.generation === generation) {
            failStart(entry, { code: "startup-timeout" }, "startup-timeout");
          }
          return { ok: false, refusal: { code: "startup-timeout" } };
        }
        await dataVersions.set(pluginId, manifestVersion);
      } catch (error) {
        result.plugin.stop();
        if (entry.generation === generation) {
          refuseEntry(entry, { code: "migration-failed", from: stored, message: messageOf(error) });
        }
        return {
          ok: false,
          refusal: { code: "migration-failed", from: stored, message: messageOf(error) },
        };
      }
    } else if (stored === null) {
      try {
        await dataVersions.set(pluginId, manifestVersion);
      } catch (error) {
        const refusal: PluginActivationRefusal = {
          code: "data-version-unavailable",
          message: messageOf(error),
        };
        result.plugin.stop();
        if (entry.generation === generation) refuseEntry(entry, refusal);
        return { ok: false, refusal };
      }
    }

    if (entry.generation !== generation || entry.runtime !== result.plugin) {
      result.plugin.stop();
      return { ok: false, refusal: { code: "not-installed" } };
    }
    clearStartupError(pluginId);
    setState(entry, { status: "ready", startReason: reason });
    startHeartbeat(entry);
    armIdle(entry);
    const readyMark = `plugin.start:${pluginId}:ready`;
    benchMark(readyMark);
    benchMeasure(`plugin.start:${pluginId}`, startMark, readyMark);
    benchMeasure(`plugin.start.gate:${pluginId}`, handshakeMark, readyMark);
    return { ok: true, startReason: reason };
  }

  function createEntry(installed: InstalledPlugin): Entry {
    return {
      installed,
      state: { status: "stopped", reason: null, refusal: null },
      runtime: null,
      unregisterContributions: null,
      surfaces: surfacesOf(installed.pluginId),
      heartbeat: null,
      beatInFlight: false,
      lastTick: Date.now(),
      misses: 0,
      idleTimer: null,
      restartTimer: null,
      autoRestarted: false,
      limitStopped: false,
      pendingStart: null,
      generation: 0,
    };
  }

  function nextIdle(): Promise<void> {
    return new Promise((resolve) => scheduleIdle(resolve));
  }

  function restartAfterBulkReplace(startReason: PluginStartReason): void {
    const pending = pendingBulkReplace;
    pendingBulkReplace = null;
    if (pending === null) return;
    for (const pluginId of pending.pluginIds) {
      const entry = entries.get(pluginId);
      if (!entry || disposed) continue;
      void startEntry(entry, startReason);
    }
  }

  const offBeforeBulkReplace = onBeforeBulkReplace(async (reason) => {
    const pluginIds: string[] = [];
    for (const entry of entries.values()) {
      const status = entry.state.status;
      if (status !== "ready" && status !== "unavailable" && status !== "starting") continue;
      stopEntry(entry, "requested");
      clearPluginHighlights(entry.installed.pluginId);
      pluginIds.push(entry.installed.pluginId);
    }
    pendingBulkReplace = { reason, pluginIds };
    await settleLibraryWork();
  });
  const offBulkReplaceCancelled = onBulkReplaceCancelled(() => {
    restartAfterBulkReplace("restart");
  });

  const offChange = onChange((signal) => {
    if (isLibraryAvailability(signal)) {
      invalidatePluginEditorWork();
    }
    if (isBulkSignal(signal) && pendingBulkReplace?.reason === signal.reason) {
      restartAfterBulkReplace(signal.reason);
    }
    for (const entry of entries.values()) {
      const broker = entry.runtime?.broker;
      if (!broker) continue;
      if (isLibraryAvailability(signal)) {
        broker.emit("library.availabilityChanged", {
          available: signal.available,
          ...(signal.reason !== undefined ? { reason: signal.reason } : {}),
        });
      } else if (isLibraryAvailable()) {
        if (isEntityChange(signal)) {
          if (signal.entity === "presentation") continue;
          broker.emit("library.changed", {
            entity: signal.entity,
            id: signal.id,
            origin: signal.origin,
            kind: signal.kind,
          });
        } else if (isBulkSignal(signal)) {
          broker.emit("library.changed", { scope: "all", reason: signal.reason });
        }
      }
    }
  });
  const offLanguage = onPluginLanguageChange((language) => {
    for (const entry of entries.values()) {
      entry.runtime?.broker.emit("language.changed", { language });
    }
  });
  const offAppearance = onPluginAppearanceChange((appearance) => {
    for (const entry of entries.values()) {
      entry.runtime?.broker.emit("appearance.changed", appearance);
    }
  });
  const offReturnTarget = onShownPluginReturnTargetChange((pluginId, label) => {
    entries.get(pluginId)?.runtime?.broker.emit("navigation.returnTargetChanged", { label });
  });
  let boundPort = boundEndpointPort(usePluginManagementStore.getState().endpoint);
  const offEndpointAddress = usePluginManagementStore.subscribe((state) => {
    const port = boundEndpointPort(state.endpoint);
    if (port === boundPort) return;
    boundPort = port;
    for (const entry of entries.values()) {
      entry.runtime?.broker.emit("endpoint.addressChanged", {
        url: endpointUrlFor(state.endpoint, entry.installed.pluginId),
      });
    }
  });
  const offEditorContent = onEditorContentChanged((entity) => {
    if (!isLibraryAvailable()) return;
    for (const entry of entries.values()) {
      entry.runtime?.broker.emit("editor.contentChanged", { entity });
    }
  });
  let toolsSeen = JSON.stringify(getPluginTools());
  const offTools = onPluginContributionsChange(() => {
    const tools = JSON.stringify(getPluginTools());
    if (tools === toolsSeen) return;
    toolsSeen = tools;
    for (const entry of entries.values()) entry.runtime?.broker.emit("tools.changed", {});
  });
  const offEditorFocus = onEditorFocusChanged((entity) => {
    if (!isLibraryAvailable()) return;
    for (const entry of entries.values()) {
      entry.runtime?.broker.emit("editor.focusChanged", { entity });
    }
  });

  return {
    async launch(): Promise<void> {
      if (launched || disposed) return;
      launched = true;
      try {
        applyDeathRecord();
        const directory = launchReads(options.directory ?? (await getPluginDirectory()));
        await syncBuiltInPlugins({
          directory,
          builtInSource,
        });
        if (disposed) return;
        const scan = await scanApprovedPlugins({
          directory,
          builtInSource,
        });
        if (disposed) return;
        for (const { pluginId, refusal } of scan.refusals) {
          console.warn(`Plugin ${pluginId} did not load: ${refusal.code}`, refusal);
          recordStartupError(pluginId, refusal);
          launchRefusals.set(pluginId, refusal);
        }
        for (const plugin of scan.plugins) {
          const entry = createEntry(plugin);
          try {
            entry.unregisterContributions = registerPluginContributions({
              manifest: plugin.manifest,
              folder: plugin.folder,
            });
          } catch (error) {
            console.error(`Plugin ${plugin.pluginId} contributions failed to register`, error);
            continue;
          }
          entries.set(plugin.pluginId, entry);
        }
        markScanned();
        for (const plugin of scan.plugins) {
          if (plugin.manifest.lifecycle !== "on-demand") continue;
          const entry = entries.get(plugin.pluginId);
          if (entry && hasWarmSurface(entry)) void startEntry(entry, "warmStart");
        }
        await whenLaunchSettled();
        if (disposed) return;
        for (const plugin of scan.plugins) {
          if (plugin.manifest.lifecycle !== "persistent") continue;
          await nextIdle();
          if (disposed) return;
          const entry = entries.get(plugin.pluginId);
          if (!entry) continue;
          try {
            const result = await startEntry(entry, "launch");
            if (result.ok) clearStartupError(plugin.pluginId);
            else recordStartupError(plugin.pluginId, result.refusal);
          } catch (error) {
            console.error(`Plugin ${plugin.pluginId} failed to start`, error);
          }
        }
      } catch (error) {
        console.error("Plugin launch failed", error);
        markScanned();
      }
    },

    installed() {
      return [...entries.values()].map((entry) => entry.installed);
    },

    launchScanned() {
      return scanned;
    },

    onLaunchScanned(listener: () => void): () => void {
      scanListeners.add(listener);
      return () => {
        scanListeners.delete(listener);
      };
    },

    surfaceReached(pluginId: string, surface: string): void {
      surfacesOf(pluginId).add(surface);
      const entry = entries.get(pluginId);
      if (!entry) return;
      if (
        surface.startsWith("page:") &&
        (entry.state.status === "ready" || entry.state.status === "unavailable")
      ) {
        noteActivity(entry);
      }
      if (hasWarmSurface(entry)) {
        if (entry.idleTimer !== null) {
          clearTimeout(entry.idleTimer);
          entry.idleTimer = null;
        }
      } else if (entry.idleTimer === null) {
        armIdle(entry);
      }
      if (!hasWarmSurface(entry)) return;
      warmStopped(entry);
    },

    intend(pluginId: string): void {
      const entry = entries.get(pluginId);
      if (!entry || entry.installed.manifest.warmStart !== "intent") return;
      warmStopped(entry);
    },

    surfaceLeft(pluginId: string, surface: string): void {
      reachable.get(pluginId)?.delete(surface);
      const entry = entries.get(pluginId);
      if (!entry) return;
      armIdle(entry);
    },

    async start(pluginId: string, reason: PluginStartReason) {
      const entry = entries.get(pluginId);
      if (!entry) return { ok: false, refusal: { code: "not-installed" } };
      return startEntry(entry, reason);
    },

    async install(pluginId: string, reason: PluginStartReason) {
      if (disposed) return { ok: false, refusal: { code: "not-installed" } };
      const approval = getPluginApproval(pluginId);
      if (!approval || !approval.enabled) {
        return { ok: false, refusal: { code: "not-installed" } };
      }
      const directory = options.directory ?? (await getPluginDirectory());
      if (!pluginsRunOn(directory.kind)) return { ok: false, refusal: { code: "not-installed" } };
      const folder = await directory.readFolder(pluginId);
      if (!folder) return { ok: false, refusal: { code: "not-installed" } };
      const builtInIds = new Set((await builtInSource.list()).map((entry) => entry.id));
      const read = readPluginManifest(folder, { builtIn: builtInIds.has(pluginId) });
      if (!read.ok) {
        return { ok: false, refusal: { code: "manifest-invalid", problems: read.problems } };
      }
      if (
        !manifestRunsOn(read.manifest.platforms as readonly string[] | undefined, directory.kind)
      ) {
        return { ok: false, refusal: { code: "not-installed" } };
      }
      const installed: InstalledPlugin = {
        pluginId,
        approval,
        folder,
        manifest: read.manifest,
        builtIn: builtInIds.has(pluginId),
      };
      launchRefusals.delete(pluginId);
      let entry = entries.get(pluginId);
      if (!entry) {
        entry = createEntry(installed);
        try {
          entry.unregisterContributions = registerPluginContributions({
            manifest: installed.manifest,
            folder,
          });
        } catch (error) {
          console.error(`Plugin ${pluginId} contributions failed to register`, error);
          return { ok: false, refusal: { code: "module-refused", problems: [] } };
        }
        entries.set(pluginId, entry);
      } else {
        const previous = entry.installed.manifest;
        entry.installed = installed;
        if (JSON.stringify(previous) !== JSON.stringify(installed.manifest)) {
          entry.unregisterContributions?.();
          entry.unregisterContributions = null;
          try {
            entry.unregisterContributions = registerPluginContributions({
              manifest: installed.manifest,
              folder,
            });
          } catch (error) {
            console.error(`Plugin ${pluginId} contributions failed to register`, error);
            return { ok: false, refusal: { code: "module-refused", problems: [] } };
          }
        }
        entry.limitStopped = false;
        if (entry.state.status === "stopped" && entry.state.refusal !== null) {
          entry.state = { status: "stopped", reason: null, refusal: null };
        }
      }
      if (installed.manifest.lifecycle === "on-demand" && !hasWarmSurface(entry)) {
        return { ok: true, startReason: reason };
      }
      return startEntry(entry, reason);
    },

    uninstall(pluginId: string): void {
      if (launchRefusals.delete(pluginId)) {
        dropSeededPluginContributions((seeded) => seeded !== pluginId);
      }
      const entry = entries.get(pluginId);
      if (!entry) return;
      clearPluginHighlights(pluginId);
      entry.generation += 1;
      entry.pendingStart = null;
      clearTimers(entry);
      const runtime = entry.runtime;
      entry.runtime = null;
      runtime?.stop();
      entry.unregisterContributions?.();
      entry.unregisterContributions = null;
      setState(entry, { status: "stopped", reason: "requested", refusal: null });
      entries.delete(pluginId);
    },

    stop(pluginId: string, reason: PluginLifecycleStopReason = "requested"): void {
      const entry = entries.get(pluginId);
      if (!entry) return;
      clearPluginHighlights(pluginId);
      if (entry.state.status === "stopped") {
        if (entry.restartTimer === null) return;
        clearTimeout(entry.restartTimer);
        entry.restartTimer = null;
        setState(entry, { status: "stopped", reason: "requested", refusal: entry.state.refusal });
        return;
      }
      stopEntry(entry, reason);
    },

    state(pluginId: string) {
      return entries.get(pluginId)?.state ?? null;
    },

    runtime(pluginId: string) {
      return entries.get(pluginId)?.runtime ?? null;
    },

    launchRefusal(pluginId: string) {
      return launchRefusals.get(pluginId) ?? null;
    },

    subscribe(listener: (change: PluginLifecycleChange) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      offChange();
      offBeforeBulkReplace();
      offBulkReplaceCancelled();
      offLanguage();
      offAppearance();
      offReturnTarget();
      offEndpointAddress();
      offEditorContent();
      offEditorFocus();
      offTools();
      pendingBulkReplace = null;
      launchRefusals.clear();
      stopSidebarSnapshot?.();
      stopSidebarSnapshot = null;
      markScanned();
      scanListeners.clear();
      for (const entry of entries.values()) {
        entry.generation += 1;
        entry.pendingStart = null;
        clearTimers(entry);
        const runtime = entry.runtime;
        entry.runtime = null;
        runtime?.stop();
        entry.unregisterContributions?.();
        entry.unregisterContributions = null;
        entry.state = { status: "stopped", reason: "requested", refusal: null };
        clearToolbarPressed(entry.installed.pluginId);
      }
      entries.clear();
      reachable.clear();
      listeners.clear();
      options.onDispose?.();
    },
  };
}

export function installPluginLifecycle(options: PluginLifecycleOptions = {}): PluginLifecycle {
  const existing = getPluginLifecycle();
  if (existing) return existing;
  let stopEndpoint: (() => void) | null = null;
  const lifecycle = createPluginLifecycle({
    ...options,
    onDispose: () => {
      stopEndpoint?.();
      stopEndpoint = null;
      options.onDispose?.();
    },
  });
  setPluginLifecycleInstance(lifecycle);
  stopEndpoint = startPluginEndpoint();
  void lifecycle.launch().then(() => {
    if (!useSettingsStore.getState().pluginDevelopmentMode) return;
    return usePluginManagementStore.getState().refresh();
  });
  return lifecycle;
}

export {
  getPluginLifecycle,
  onPluginLifecycleInstalled,
  resetPluginLifecycleForTests,
} from "@/features/plugins/lifecycle-instance";
