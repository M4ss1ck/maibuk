import { getPluginApproval, listPluginApprovals } from "@/features/plugins/approvals";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { usePluginManagementStore } from "@/features/plugins/management";
import type {
  EndpointListenerState,
  EndpointRequestMessage,
  PluginApproval,
  PluginEndpointSink,
  PluginManifest,
  PluginRuntime,
} from "@/features/plugins/types";
import { getPluginEndpoint } from "@/lib/platform";
import type { EndpointAdapter } from "@/lib/platform/types";
import { base64ToBytes } from "@/plugin-sdk/protocol";

export interface EndpointDispatchDeps {
  runtime(pluginId: string): PluginRuntime | null;
  approval(pluginId: string): PluginApproval | null;
}

function declaresServe(manifest: PluginManifest): boolean {
  const { required, optional } = manifest.permissions;
  return required.includes("serve") || optional.includes("serve");
}

export function boundEndpointPort(state: EndpointListenerState): number | null {
  return state.state === "listening" ? state.port : null;
}

export function endpointUrlFor(state: EndpointListenerState, pluginId: string): string | null {
  const port = boundEndpointPort(state);
  return port === null ? null : `http://127.0.0.1:${port}/plugin/${pluginId}/`;
}

function notFound(sink: PluginEndpointSink): void {
  sink.respond(404, [], undefined, false);
}

function joinBytes(pieces: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    joined.set(piece, offset);
    offset += piece.length;
  }
  return joined;
}

export interface CollectedEndpointAnswer {
  status: number;
  headers: [string, string][];
  body: Uint8Array;
  chunks: Uint8Array[];
  streamed: boolean;
}

export function collectEndpointAnswer(
  run: (sink: PluginEndpointSink) => void
): Promise<CollectedEndpointAnswer> {
  return new Promise((resolve) => {
    let status = 0;
    let headers: [string, string][] = [];
    let streamed = false;
    const chunks: Uint8Array[] = [];
    let whole: Uint8Array = new Uint8Array();
    let settled = false;

    function settle() {
      if (settled) return;
      settled = true;
      resolve({ status, headers, body: streamed ? joinBytes(chunks) : whole, chunks, streamed });
    }

    run({
      respond(nextStatus, nextHeaders, body, nextStreaming) {
        status = nextStatus;
        headers = nextHeaders;
        streamed = nextStreaming;
        if (nextStreaming) return;
        whole = body === undefined ? new Uint8Array() : base64ToBytes(body);
        settle();
      },
      chunk(chunk) {
        chunks.push(base64ToBytes(chunk));
        return true;
      },
      end() {
        settle();
      },
    });
  });
}

export function dispatchEndpointRequest(
  deps: EndpointDispatchDeps,
  message: EndpointRequestMessage,
  sink: PluginEndpointSink
): void {
  const runtime = deps.runtime(message.pluginId);
  if (!runtime) {
    notFound(sink);
    return;
  }
  const approval = deps.approval(message.pluginId);
  if (!approval?.enabled || !approval.granted.includes("serve")) {
    notFound(sink);
    return;
  }
  if (!declaresServe(runtime.manifest)) {
    notFound(sink);
    return;
  }
  runtime.broker.requestEndpoint(message.request, sink);
}

function installedManifest(pluginId: string): PluginManifest | null {
  const lifecycle = getPluginLifecycle();
  if (!lifecycle) return null;
  return lifecycle.installed().find((plugin) => plugin.pluginId === pluginId)?.manifest ?? null;
}

export interface PluginEndpointSupervisorOptions {
  adapter?: EndpointAdapter;
  runtime?: (pluginId: string) => PluginRuntime | null;
  approval?: (pluginId: string) => PluginApproval | null;
  approvals?: () => readonly PluginApproval[];
  manifest?: (pluginId: string) => PluginManifest | null;
  subscribe?: (listener: () => void) => () => void;
  record?: (state: EndpointListenerState) => void;
  log?: (message: string, details?: unknown) => void;
}

export function startPluginEndpoint(options: PluginEndpointSupervisorOptions = {}): () => void {
  const runtimeFor =
    options.runtime ?? ((pluginId: string) => getPluginLifecycle()?.runtime(pluginId) ?? null);
  const approvalFor = options.approval ?? getPluginApproval;
  const approvals = options.approvals ?? listPluginApprovals;
  const manifestFor = options.manifest ?? installedManifest;
  const record =
    options.record ??
    ((state: EndpointListenerState) => usePluginManagementStore.getState().setEndpoint(state));
  const log =
    options.log ??
    ((message: string, details?: unknown) => console.error(`[plugins] ${message}`, details));
  const subscribe = options.subscribe ?? defaultSubscribe;

  let adapter: EndpointAdapter | null = options.adapter ?? null;
  let stopped = false;
  let lastKey: string | null = null;
  let chain: Promise<void> = Promise.resolve();

  function servingIds(): string[] {
    const ids: string[] = [];
    for (const approval of approvals()) {
      if (!approval.enabled) continue;
      if (!approval.granted.includes("serve")) continue;
      const manifest = manifestFor(approval.pluginId);
      if (!manifest || !declaresServe(manifest)) continue;
      ids.push(approval.pluginId);
    }
    return ids.sort();
  }

  function deliver(message: EndpointRequestMessage): void {
    const target = adapter;
    if (stopped || !target) return;
    const failed = (what: string) => (error: unknown) =>
      log(`Plugin Endpoint could not ${what} ${message.requestId}`, error);
    dispatchEndpointRequest({ runtime: runtimeFor, approval: approvalFor }, message, {
      respond: (status, headers, body, streaming) => {
        void target
          .respond(message.requestId, status, headers, body, streaming)
          .catch(failed("answer"));
      },
      chunk: (chunk) => target.chunk(message.requestId, chunk),
      end: () => {
        void target.end(message.requestId).catch(failed("end"));
      },
    });
  }

  async function runSync(): Promise<void> {
    if (stopped) return;
    const ids = servingIds();
    const key = ids.join("\n");
    if (key === lastKey) return;
    lastKey = key;
    try {
      adapter ??= await (options.adapter ?? getPluginEndpoint());
      if (stopped) return;
      const state = await adapter.sync(ids, deliver);
      if (stopped) return;
      record(state);
      if (state.state === "failed") {
        log(`Plugin Endpoint failed to listen on 127.0.0.1:${state.port}: ${state.reason}`);
      }
    } catch (error) {
      lastKey = null;
      throw error;
    }
  }

  function schedule(): void {
    chain = chain.then(runSync).catch((error) => {
      log("Plugin Endpoint could not sync the listener", error);
    });
  }

  schedule();
  const unsubscribe = subscribe(schedule);

  return () => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
    const current = adapter;
    if (current) {
      void current
        .sync([], () => {})
        .catch((error) => {
          log("Plugin Endpoint could not unbind", error);
        });
    }
  };
}

function defaultSubscribe(listener: () => void): () => void {
  const lifecycle = getPluginLifecycle();
  const offLifecycle = lifecycle?.subscribe(() => listener()) ?? (() => {});
  const offStore = usePluginManagementStore.subscribe((state, previous) => {
    if (state.plugins !== previous.plugins) listener();
  });
  return () => {
    offLifecycle();
    offStore();
  };
}
