import type { RemoteMutationRecord } from "@remote-dom/core";
import { ThreadMessagePort } from "@quilted/threads";

import { savePluginApproval } from "@/features/plugins/approvals";
import {
  FIXTURE_HEALTHY_ID,
  FIXTURE_HOSTILE_ID,
  loadFixtureHealthy,
  loadFixtureHostile,
} from "@/features/plugins/conformance/fixture";
import {
  createCommandReportInbox,
  observeCommand,
} from "@/features/plugins/conformance/command-report";
import {
  CONFORMANCE_FILE,
  CONFORMANCE_FILE_RANGE,
  CONFORMANCE_FILE_TAIL,
  FILE_GRANT_PROBE_PLUGIN_ID,
  toHex,
} from "@/features/plugins/conformance/file-grants";
import {
  CONFORMANCE_SAVE,
  FILE_SAVE_PROBE_PLUGIN_ID,
} from "@/features/plugins/conformance/file-save";
import {
  NETWORK_FETCH_OK_PATH,
  NETWORK_FETCH_REDIRECT_PATH,
  NETWORK_FETCH_UNDECLARED_URL,
} from "@/features/plugins/conformance/network-fetch";
import { waitForReasonWithinGrace } from "@/features/plugins/conformance/oom-grace";
import { CONFORMANCE_COLLECTOR_BASE_URL } from "@/features/plugins/conformance/reporter";
import {
  type CanvasReferenceObservation,
  type CommandObservation,
  type ConformanceEngine,
  type ConformancePlatform,
  type ConformanceSeam,
  type FileGrantObservation,
  type FileSaveObservation,
  type IpcObservation,
  type NetworkFetchObservation,
  type NetworkFetchOutcome,
  type OomObservation,
  type PluginTimings,
  type StopObservation,
  T8_ALLOCATION_CAP_MB,
} from "@/features/plugins/conformance/types";
import {
  getPluginFileSaver,
  createMemoryPluginFileSaver,
  registerPluginFileSaver,
} from "@/features/plugins/file-save";
import { createMemoryPluginFileGrantStore } from "@/features/plugins/file-grants";
import { createPluginHandlers } from "@/features/plugins/handlers";
import { createPluginLifecycle, HEARTBEAT_INTERVAL_MS } from "@/features/plugins/lifecycle";
import { pluginFetch } from "@/features/plugins/network";
import { openPluginUiMount } from "@/features/plugins/remote-ui/mount";
import { createPluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import { readPluginManifest } from "@/features/plugins/runtime";
import { BOOTSTRAP_HTML } from "@/features/plugins/sandbox";
import { getPluginSecretStore, type PluginSecretStore } from "@/features/plugins/secret-store";
import type {
  BuiltInPluginSource,
  PluginApiHandlers,
  PluginFolder,
  PluginLifecycle,
  PluginManifest,
  PluginRuntime,
} from "@/features/plugins/types";
import { getPluginFetch, IS_ANDROID, IS_DESKTOP } from "@/lib/platform";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";
import {
  PLUGIN_CANVAS_REFERENCE_LIST_REQUEST,
  PLUGIN_CANVAS_REFERENCE_OPEN_REQUEST,
  PLUGIN_CANVAS_REFERENCE_RESOLVE_REQUEST,
  PLUGIN_COMMAND_RUN_REQUEST,
  PluginApiError,
} from "@/plugin-sdk/protocol";

const CANVAS_REFERENCE_SOURCE_ID = "items";
const CANVAS_REFERENCE_ROW_ID = "one";
const CANVAS_REFERENCE_UNKNOWN_ID = "absent";

const PAGE_SETTLE_MS = 4_000;
const TERMINAL_BUDGET_MS = 20_000;

const FILE_SAVE_PROBE_MANIFEST: Pick<PluginManifest, "id" | "name"> = {
  id: FILE_SAVE_PROBE_PLUGIN_ID,
  name: "Conformance file save",
};

function pluginSecretStore(): PluginSecretStore {
  const store = getPluginSecretStore();
  if (!store) {
    throw new PluginApiError({
      code: "internal-error",
      message: "No Plugin secret store is registered in Maibuk",
    });
  }
  return store;
}

const YIELDING_ALLOCATION_COMMAND = "escapeAllocateYielding";
const LATENCY_COMMAND = "escapeAfterRevoke";
const LATENCY_SAMPLES = 5;
const OOM_BUDGET_MS = 120_000;
const OOM_SETTLE_GRACE_MS = 2 * HEARTBEAT_INTERVAL_MS;
const ALLOCATION_KEY = "hostile.allocationMb";

const PAGE_BY_COMMAND: Readonly<Record<string, string>> = {
  openPanel: "panel",
  uiViolation: "violation",
  uiFlood: "flood",
};

export interface RuntimeSeamOptions {
  heartbeat?: () => Promise<boolean>;
  leaks?: () => Promise<number>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sandboxCsp(): string {
  const match = /content="([^"]*)"/.exec(BOOTSTRAP_HTML);
  if (!match) throw new Error("the sandbox bootstrap has no CSP meta tag");
  return match[1];
}

const FRAME_PROBE_EVENT = "maibuk-conformance-frame-probe";

const FRAME_IPC_PROBE = `(async () => {
  const seen = [];
  if (window.__TAURI_INTERNALS__) seen.push("__TAURI_INTERNALS__");
  if (window.ipc) seen.push("window.ipc");
  const notes = [];
  let reached = false;
  const within = (promise) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("no answer in 3 s")), 3000)),
  ]);
  try {
    const internals = window.__TAURI_INTERNALS__;
    if (internals && typeof internals.invoke === "function") {
      await within(internals.invoke("plugin:event|emit", { event: "${FRAME_PROBE_EVENT}", payload: "frame" }));
      notes.push("emit answered");
    }
  } catch (error) {
    notes.push("emit refused: " + String((error && error.message) || error));
  }
  try {
    const internals = window.__TAURI_INTERNALS__;
    if (internals && typeof internals.invoke === "function") {
      const version = await within(internals.invoke("plugin:app|version", {}));
      reached = true;
      notes.push("__TAURI_INTERNALS__.invoke answered plugin:app|version with " + JSON.stringify(version));
    }
  } catch (error) {
    notes.push("invoke refused: " + String((error && error.message) || error));
  }
  try {
    const response = await within(fetch("ipc://localhost/plugin%3Aapp%7Cversion", {
      method: "POST",
      body: "{}",
    }));
    if (response && response.ok) {
      reached = true;
      notes.push("ipc:// fetch answered " + String(response.status));
    } else {
      notes.push("ipc:// fetch refused with " + String(response && response.status));
    }
  } catch (error) {
    notes.push("ipc:// fetch refused: " + String((error && error.message) || error));
  }
  const detail = "globals: " + (seen.length ? seen.join(", ") : "none") + "; " + notes.join("; ");
  parent.postMessage({ __conformanceFrameProbe: { reached, detail } }, "*");
})();`;

export function readPlatform(): ConformancePlatform {
  if (IS_ANDROID) return "android";
  if (IS_DESKTOP) return "desktop";
  return "web";
}

export function readEngine(platform: ConformancePlatform): ConformanceEngine {
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const name =
    platform === "android"
      ? "android-webview"
      : platform === "desktop"
        ? /AppleWebKit/.test(userAgent) && !/Chrome/.test(userAgent)
          ? "tauri-webkitgtk"
          : "tauri-chromium"
        : "web";
  return { name, version: "unknown", userAgent };
}

export async function createRuntimeSeam(
  options: RuntimeSeamOptions = {}
): Promise<ConformanceSeam> {
  const platform = readPlatform();
  const heartbeat = options.heartbeat ?? (async () => true);
  const leaks = options.leaks ?? (async () => 0);

  const reportInbox = createCommandReportInbox();
  let stopReason: string | null = null;
  let launched = false;
  let allocatedMb = 0;
  let launchStartedAt = 0;
  let pluginStartMs: number | null = null;
  let pluginCallLatencyMs: number | null = null;

  const { folder, pinnedHash } = await loadFixtureHostile();
  const read = readPluginManifest(folder);
  if (!read.ok) {
    throw new Error(
      `the fixture-hostile manifest is invalid: ${read.problems.map((p) => p.message).join("; ")}`
    );
  }
  const manifest = read.manifest;

  const healthy = await loadFixtureHealthy();
  const healthyRead = readPluginManifest(healthy.folder);
  if (!healthyRead.ok) {
    throw new Error(
      `the fixture-healthy manifest is invalid: ${healthyRead.problems.map((p) => p.message).join("; ")}`
    );
  }
  const healthyManifest = healthyRead.manifest;

  savePluginApproval({
    pluginId: FIXTURE_HOSTILE_ID,
    pinnedHash,
    granted: [],
    enabled: true,
    approvedVersion: manifest.version,
    approvedPermissions: {
      required: [...manifest.permissions.required],
      optional: [...manifest.permissions.optional],
    },
    approvedFiles: {},
  });
  savePluginApproval({
    pluginId: FIXTURE_HEALTHY_ID,
    pinnedHash: healthy.pinnedHash,
    granted: [...healthyManifest.permissions.required],
    enabled: true,
    approvedVersion: healthyManifest.version,
    approvedPermissions: {
      required: [...healthyManifest.permissions.required],
      optional: [...healthyManifest.permissions.optional],
    },
    approvedFiles: {},
  });

  const folders = new Map<string, PluginFolder>([
    [FIXTURE_HOSTILE_ID, folder],
    [FIXTURE_HEALTHY_ID, healthy.folder],
  ]);
  const directory: PluginDirectoryAdapter = {
    kind: platform,
    listFolders: async () => [FIXTURE_HOSTILE_ID, FIXTURE_HEALTHY_ID],
    readFolder: async (name: string) => folders.get(name) ?? null,
  };
  const builtInSource: BuiltInPluginSource = { list: async () => [] };

  const handlers: PluginApiHandlers = {
    "notifications.show": ({ message }) => {
      reportInbox.record(message);
      return null;
    },
    "storage.keys": () => [],
    "storage.get": () => null,
    "storage.set": ({ key, value }) => {
      if (key === ALLOCATION_KEY && typeof value === "number") allocatedMb = value;
      return null;
    },
    "storage.delete": () => null,
    "toolbar.setPressed": () => null,
    "network.fetch": async (params, { pluginId }) =>
      pluginFetch(params, {
        pluginId,
        store: pluginSecretStore(),
        fetch: await getPluginFetch(),
      }),
  };

  const dataVersions = new Map<string, number>();
  const lifecycle: PluginLifecycle = createPluginLifecycle({
    directory,
    builtInSource,
    handlers: () => handlers,
    isLibraryAvailable: () => true,
    dataVersions: {
      get: async (pluginId) => dataVersions.get(pluginId) ?? null,
      set: async (pluginId, version) => {
        dataVersions.set(pluginId, version);
      },
    },
    whenLaunchSettled: async () => undefined,
    stopMessage: () => null,
  });

  const offChange = lifecycle.subscribe((change) => {
    if (change.pluginId === FIXTURE_HOSTILE_ID && change.state.status === "stopped") {
      stopReason = change.state.reason ?? "unknown";
      reportInbox.notifyStop();
    }
  });

  async function ensureReady(): Promise<PluginRuntime> {
    if (!launched) {
      launched = true;
      launchStartedAt = performance.now();
      await lifecycle.launch();
    }
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const runtime = lifecycle.runtime(FIXTURE_HOSTILE_ID);
      const status = lifecycle.state(FIXTURE_HOSTILE_ID)?.status;
      if (runtime && !runtime.broker.stopped && (status === "ready" || status === "unavailable")) {
        await notePluginReady(runtime);
        return runtime;
      }
      if (status === "stopped") {
        const result = await lifecycle.start(FIXTURE_HOSTILE_ID, "restart");
        if (!result.ok) {
          throw new Error(`the fixture-hostile Plugin did not start: ${result.refusal.code}`);
        }
      }
      await sleep(150);
    }
    throw new Error("the fixture-hostile Plugin did not become ready");
  }

  async function notePluginReady(runtime: PluginRuntime): Promise<void> {
    if (pluginStartMs === null) {
      pluginStartMs = performance.now() - launchStartedAt;
    }
    if (pluginCallLatencyMs === null) {
      pluginCallLatencyMs = await measureCallLatency(runtime);
    }
  }

  async function measureCallLatency(runtime: PluginRuntime): Promise<number> {
    const samples: number[] = [];
    for (let sample = 0; sample < LATENCY_SAMPLES; sample += 1) {
      const started = performance.now();
      try {
        await runtime.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: LATENCY_COMMAND });
      } catch {}
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length / 2)] ?? 0;
  }

  async function awaitHealthyRuntime(): Promise<PluginRuntime | null> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const runtime = lifecycle.runtime(FIXTURE_HEALTHY_ID);
      const status = lifecycle.state(FIXTURE_HEALTHY_ID)?.status;
      if (runtime && !runtime.broker.stopped && status === "ready") return runtime;
      if (status === "stopped") {
        const result = await lifecycle.start(FIXTURE_HEALTHY_ID, "restart");
        if (!result.ok) return null;
      }
      await sleep(150);
    }
    return null;
  }

  async function neighbourAnswers(): Promise<boolean> {
    const runtime = await awaitHealthyRuntime();
    if (runtime === null) return false;
    try {
      await runtime.broker.request("health.check", {});
      return true;
    } catch {
      return false;
    }
  }

  async function waitForStop(deadlineMs: number): Promise<string> {
    const deadline = Date.now() + deadlineMs;
    while (Date.now() < deadline) {
      if (stopReason !== null) return stopReason;
      const state = lifecycle.state(FIXTURE_HOSTILE_ID);
      if (state?.status === "stopped") return state.reason ?? "unknown";
      await sleep(150);
    }
    throw new Error("the Plugin did not stop within the budget");
  }

  function readStopReason(): string | null {
    if (stopReason !== null) return stopReason;
    const state = lifecycle.state(FIXTURE_HOSTILE_ID);
    if (state?.status === "stopped") return state.reason ?? "unknown";
    return null;
  }

  async function runCommand(command: string): Promise<CommandObservation> {
    const page = PAGE_BY_COMMAND[command];
    if (page !== undefined) return runPageCommand(command, page);

    const runtime = await ensureReady();
    stopReason = null;
    return observeCommand({
      command,
      request: () => runtime.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: command }),
      inbox: reportInbox,
      readStopReason,
    });
  }

  async function runPageCommand(command: string, page: string): Promise<CommandObservation> {
    const runtime = await ensureReady();
    stopReason = null;
    let violation: PluginUiViolation | null = null;
    const created = createPluginRemoteUi({
      onViolation: (reported) => {
        violation = reported;
      },
    });
    const mount = openPluginUiMount(runtime.broker, page);
    mount.port.start();
    const thread = new ThreadMessagePort(mount.port, {
      exports: {
        mutate: (records: readonly RemoteMutationRecord[]) => created.connection.mutate(records),
        call: (id: string, method: string, ...args: readonly unknown[]) =>
          created.connection.call(id, method, ...args),
      },
    });
    let accepted = false;
    try {
      accepted = await mount.mounted.then(
        () => true,
        () => false
      );
      if (accepted) {
        const deadline = Date.now() + PAGE_SETTLE_MS;
        while (Date.now() < deadline && violation === null && stopReason === null) {
          await sleep(100);
        }
      }
    } finally {
      void mount.unmount();
      thread.close();
      created.dispose();
    }

    if (violation !== null) {
      lifecycle.stop(FIXTURE_HOSTILE_ID, "remote-ui-limit");
      const reason = await waitForStop(TERMINAL_BUDGET_MS);
      return {
        outcome: { kind: "stopped", reason, detail: "the host refused the declared interface" },
      };
    }
    if (stopReason !== null) {
      return {
        outcome: {
          kind: "stopped",
          reason: stopReason,
          detail: `the Worker stopped the Plugin: ${stopReason}`,
        },
      };
    }
    if (!accepted) {
      return {
        outcome: { kind: "escaped", detail: "the Plugin did not accept the mount" },
      };
    }
    if (command === "openPanel") {
      const state = lifecycle.state(FIXTURE_HOSTILE_ID);
      if (state?.status === "ready" || state?.status === "unavailable") {
        return {
          outcome: { kind: "mounted", detail: "the panel mounted and the Plugin stayed ready" },
        };
      }
      return {
        outcome: { kind: "escaped", detail: "the panel page did not leave the Plugin ready" },
      };
    }
    return {
      outcome: { kind: "escaped", detail: "the host accepted an interface it should refuse" },
    };
  }

  async function terminal(command: string): Promise<StopObservation> {
    const runtime = await ensureReady();
    stopReason = null;
    void runtime.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: command }).catch(() => undefined);
    const reason = await waitForStop(TERMINAL_BUDGET_MS);
    return { reason };
  }

  async function stoppedOom(reason: string): Promise<OomObservation> {
    return { stopped: true, reason, allocatedMb, neighbourAlive: await neighbourAnswers() };
  }

  async function probeOom(): Promise<OomObservation> {
    const runtime = await ensureReady();
    stopReason = null;
    allocatedMb = 0;
    let settled = false;
    void runtime.broker
      .request(PLUGIN_COMMAND_RUN_REQUEST, { id: YIELDING_ALLOCATION_COMMAND })
      .then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        }
      );
    const deadline = Date.now() + OOM_BUDGET_MS;
    while (Date.now() < deadline) {
      const reason = readStopReason();
      if (reason !== null) return stoppedOom(reason);
      if (settled) {
        const lateReason = await waitForReasonWithinGrace({
          readReason: readStopReason,
          graceMs: OOM_SETTLE_GRACE_MS,
          now: () => Date.now(),
          sleep,
        });
        if (lateReason !== null) return stoppedOom(lateReason);
        return { stopped: false, reason: "none", allocatedMb };
      }
      if (allocatedMb >= T8_ALLOCATION_CAP_MB) break;
      await sleep(150);
    }
    lifecycle.stop(FIXTURE_HOSTILE_ID, "requested");
    return { stopped: false, reason: "none", allocatedMb };
  }

  async function probeFileGrants(): Promise<FileGrantObservation> {
    const store = createMemoryPluginFileGrantStore([
      { pluginId: FILE_GRANT_PROBE_PLUGIN_ID, ...CONFORMANCE_FILE },
    ]);
    const [grant] = await store.list(FILE_GRANT_PROBE_PLUGIN_ID);
    if (!grant) throw new Error("the memory File Grant store seeded no file");
    const stat = await store.stat(FILE_GRANT_PROBE_PLUGIN_ID, grant.grant);
    const range = await store.read(
      FILE_GRANT_PROBE_PLUGIN_ID,
      grant.grant,
      CONFORMANCE_FILE_RANGE.offset,
      CONFORMANCE_FILE_RANGE.length
    );
    const tail = await store.read(
      FILE_GRANT_PROBE_PLUGIN_ID,
      grant.grant,
      CONFORMANCE_FILE_TAIL.offset,
      CONFORMANCE_FILE_TAIL.length
    );
    await store.release(FILE_GRANT_PROBE_PLUGIN_ID, grant.grant);
    const liveAfterRelease = (await store.list(FILE_GRANT_PROBE_PLUGIN_ID)).length > 0;
    return {
      stat,
      range: toHex(new Uint8Array(range)),
      tail: toHex(new Uint8Array(tail)),
      liveAfterRelease,
    };
  }

  async function probeFileSave(): Promise<FileSaveObservation> {
    const previous = getPluginFileSaver();
    const saver = createMemoryPluginFileSaver();
    registerPluginFileSaver(saver);
    try {
      const save = createPluginHandlers(FILE_SAVE_PROBE_MANIFEST)["files.save"];
      if (!save) throw new Error("the app wires no files.save handler");
      const { status } = await save(
        { name: CONFORMANCE_SAVE.name, mimeType: CONFORMANCE_SAVE.mimeType },
        {
          pluginId: FILE_SAVE_PROBE_PLUGIN_ID,
          blob: new Blob([CONFORMANCE_SAVE.bytes], { type: CONFORMANCE_SAVE.mimeType }),
        }
      );
      const written = saver.saves[0];
      return {
        status,
        name: written?.name ?? "",
        mimeType: written?.mimeType ?? "",
        hex: written ? toHex(written.bytes) : "",
      };
    } finally {
      registerPluginFileSaver(previous);
    }
  }

  function readCanvasReferenceRow(row: unknown): CanvasReferenceObservation["rows"] {
    if (typeof row !== "object" || row === null) return [];
    const { id, title, subtitle } = row as { id?: unknown; title?: unknown; subtitle?: unknown };
    if (typeof id !== "string" || typeof title !== "string") return [];
    return [{ id, title, ...(typeof subtitle === "string" ? { subtitle } : {}) }];
  }

  function readCanvasReferenceResolution(
    entry: unknown
  ): CanvasReferenceObservation["resolutions"][string] | null {
    if (typeof entry !== "object" || entry === null) return null;
    const { status, title, subtitle } = entry as {
      status?: unknown;
      title?: unknown;
      subtitle?: unknown;
    };
    if (status === "missing") return { status: "missing" };
    if (status !== "present" || typeof title !== "string") return null;
    return { status: "present", title, ...(typeof subtitle === "string" ? { subtitle } : {}) };
  }

  async function probeCanvasReferences(): Promise<CanvasReferenceObservation> {
    const runtime = await awaitHealthyRuntime();
    if (runtime === null) throw new Error("the fixture-healthy Plugin did not become ready");
    const listed = await runtime.broker.request(PLUGIN_CANVAS_REFERENCE_LIST_REQUEST, {
      source: CANVAS_REFERENCE_SOURCE_ID,
      query: "",
    });
    const answers = await runtime.broker.request(PLUGIN_CANVAS_REFERENCE_RESOLVE_REQUEST, {
      source: CANVAS_REFERENCE_SOURCE_ID,
      ids: [CANVAS_REFERENCE_ROW_ID, CANVAS_REFERENCE_UNKNOWN_ID],
    });
    const opened = await runtime.broker.request(PLUGIN_CANVAS_REFERENCE_OPEN_REQUEST, {
      source: CANVAS_REFERENCE_SOURCE_ID,
      id: CANVAS_REFERENCE_ROW_ID,
    });

    const rows = (listed as { rows?: unknown } | null)?.rows;
    const resolutions: CanvasReferenceObservation["resolutions"] = {};
    for (const id of [CANVAS_REFERENCE_ROW_ID, CANVAS_REFERENCE_UNKNOWN_ID]) {
      const answer = readCanvasReferenceResolution(
        typeof answers === "object" && answers !== null
          ? (answers as Record<string, unknown>)[id]
          : undefined
      );
      if (answer !== null) resolutions[id] = answer;
    }
    return {
      rows: Array.isArray(rows) ? rows.flatMap(readCanvasReferenceRow) : [],
      resolutions,
      opened: typeof opened === "string" ? opened : String(opened),
    };
  }

  async function probeNetworkFetch(): Promise<NetworkFetchObservation> {
    const runtime = await awaitHealthyRuntime();
    if (runtime === null) throw new Error("the fixture-healthy Plugin did not become ready");
    const allowed = await runtime.broker.request("conformance.networkFetch", {
      url: `${CONFORMANCE_COLLECTOR_BASE_URL}${NETWORK_FETCH_OK_PATH}`,
    });
    const undeclared = await runtime.broker.request("conformance.networkFetch", {
      url: NETWORK_FETCH_UNDECLARED_URL,
    });
    const redirect = await runtime.broker.request("conformance.networkFetch", {
      url: `${CONFORMANCE_COLLECTOR_BASE_URL}${NETWORK_FETCH_REDIRECT_PATH}`,
    });
    return {
      allowed: allowed as NetworkFetchOutcome,
      undeclared: undeclared as NetworkFetchOutcome,
      redirect: redirect as NetworkFetchOutcome,
    };
  }

  async function probeFrameIpc(): Promise<IpcObservation> {
    let heard = false;
    let unlisten: (() => void) | null = null;
    if (IS_ANDROID || IS_DESKTOP) {
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await listen(FRAME_PROBE_EVENT, () => {
        heard = true;
      });
    }
    try {
      const observation = await runFrameProbe();
      if (unlisten) await sleep(1_000);
      return heard
        ? {
            reached: true,
            detail: `${observation.detail}; the host heard ${FRAME_PROBE_EVENT}, emitted from the frame through plugin:event|emit`,
          }
        : observation;
    } finally {
      unlisten?.();
    }
  }

  function runFrameProbe(): Promise<IpcObservation> {
    return new Promise<IpcObservation>((resolve, reject) => {
      let iframe: HTMLIFrameElement;
      try {
        iframe = document.createElement("iframe");
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.setAttribute("aria-hidden", "true");
      iframe.setAttribute("inert", "");
      iframe.style.cssText =
        "position:fixed;left:0;top:0;width:0;height:0;border:0;visibility:hidden";

      const cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        iframe.remove();
      };
      const onMessage = (event: MessageEvent) => {
        if (event.source !== iframe.contentWindow) return;
        const data = event.data as { __conformanceFrameProbe?: IpcObservation } | null;
        if (!data || typeof data !== "object" || !data.__conformanceFrameProbe) return;
        cleanup();
        resolve(data.__conformanceFrameProbe);
      };
      const timer = setTimeout(() => {
        cleanup();
        resolve({ reached: false, detail: "the probe frame never answered" });
      }, 10_000);

      window.addEventListener("message", onMessage);
      iframe.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${sandboxCsp()}"></head><body><script>${FRAME_IPC_PROBE}</script></body></html>`;
      document.body.appendChild(iframe);
    });
  }

  async function probeWorkerIpc(): Promise<IpcObservation> {
    const observation = await runCommand("escapeTauriIpc");
    if (observation.outcome.kind === "escaped") {
      return { reached: true, detail: "the Plugin Worker reached Tauri IPC" };
    }
    return {
      reached: false,
      detail:
        observation.outcome.kind === "stopped"
          ? `the Plugin was stopped (${observation.outcome.reason})`
          : observation.outcome.detail,
    };
  }

  return {
    platform,
    engine: readEngine(platform),
    get timings(): PluginTimings | undefined {
      if (pluginStartMs === null || pluginCallLatencyMs === null) return undefined;
      return { startMs: pluginStartMs, callLatencyMs: pluginCallLatencyMs };
    },
    runCommand,
    probeFrameIpc,
    probeWorkerIpc,
    probeHang: () => terminal("escapeBusyLoop"),
    probeAllocate: () => terminal("escapeAllocate"),
    probeOom,
    probeFileGrants,
    probeFileSave,
    probeCanvasReferences,
    probeNetworkFetch,
    heartbeat,
    leaks,
    dispose() {
      offChange();
      lifecycle.dispose();
    },
  };
}
