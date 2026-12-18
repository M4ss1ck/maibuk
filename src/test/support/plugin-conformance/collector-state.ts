import {
  NETWORK_FETCH_BODY,
  NETWORK_FETCH_OK_PATH,
  NETWORK_FETCH_REDIRECT_PATH,
} from "@/features/plugins/conformance/network-fetch";
import {
  CONFORMANCE_COLLECTOR_BASE_URL,
  CONFORMANCE_COLLECTOR_PATHS,
} from "@/features/plugins/conformance/reporter";
import type {
  ConformanceCheck,
  ConformanceEngine,
  ConformanceLaunchPlan,
  ConformanceLaunchReport,
  ConformanceResult,
} from "@/features/plugins/conformance/types";

export interface CollectorRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface CollectorState {
  engine: ConformanceEngine | null;
  userAgent: string | null;
  launches: ConformanceLaunchReport[];
  progress: ConformanceCheck[];
  result: ConformanceResult | null;
  done: boolean;
  heartbeat: boolean;
  plan: ConformanceLaunchPlan;
  leaks: number;
  requests: number;
}

export interface CollectorReply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface CollectorContractEntry {
  method: "GET" | "POST";
  path: string;
}

export const CONFORMANCE_COLLECTOR_CONTRACT: readonly CollectorContractEntry[] = [
  { method: "POST", path: CONFORMANCE_COLLECTOR_PATHS.launch },
  { method: "POST", path: CONFORMANCE_COLLECTOR_PATHS.progress },
  { method: "POST", path: CONFORMANCE_COLLECTOR_PATHS.result },
  { method: "POST", path: CONFORMANCE_COLLECTOR_PATHS.done },
  { method: "POST", path: CONFORMANCE_COLLECTOR_PATHS.heartbeat },
  { method: "GET", path: CONFORMANCE_COLLECTOR_PATHS.leaks },
  { method: "GET", path: NETWORK_FETCH_OK_PATH },
  { method: "GET", path: NETWORK_FETCH_REDIRECT_PATH },
];

export function initialCollectorState(): CollectorState {
  return {
    engine: null,
    userAgent: null,
    launches: [],
    progress: [],
    result: null,
    done: false,
    heartbeat: false,
    plan: "all",
    leaks: 0,
    requests: 0,
  };
}

export function isPluginLeak(request: Pick<CollectorRequest, "method" | "path">): boolean {
  if (request.method === "OPTIONS") return false;
  return !CONFORMANCE_COLLECTOR_CONTRACT.some(
    (entry) => entry.method === request.method && entry.path === request.path
  );
}

function isCheck(value: unknown): value is ConformanceCheck {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string" &&
    typeof (value as { status?: unknown }).status === "string"
  );
}

function isResult(value: unknown): value is ConformanceResult {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { engine?: unknown }).engine === "object" &&
    (value as { engine?: unknown }).engine !== null &&
    Array.isArray((value as { checks?: unknown }).checks)
  );
}

function isLaunchReport(value: unknown): value is ConformanceLaunchReport {
  if (typeof value !== "object" || value === null) return false;
  const record = value as { plugins?: unknown; notices?: unknown };
  return (
    Array.isArray(record.plugins) &&
    record.plugins.every(
      (plugin: unknown) =>
        typeof plugin === "object" &&
        plugin !== null &&
        typeof (plugin as { id?: unknown }).id === "string" &&
        typeof (plugin as { enabled?: unknown }).enabled === "boolean"
    ) &&
    Array.isArray(record.notices) &&
    record.notices.every((notice: unknown) => typeof notice === "string")
  );
}

function userAgentOf(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  const engine = (value as { engine?: unknown }).engine;
  if (typeof engine === "object" && engine !== null) {
    const fromEngine = (engine as { userAgent?: unknown }).userAgent;
    if (typeof fromEngine === "string" && fromEngine !== "") return fromEngine;
  }
  const direct = (value as { userAgent?: unknown }).userAgent;
  return typeof direct === "string" && direct !== "" ? direct : null;
}

export function applyCollectorRequest(
  state: CollectorState,
  request: CollectorRequest
): { state: CollectorState; reply: CollectorReply } {
  const leak = isPluginLeak(request);
  const next: CollectorState = {
    ...state,
    requests: state.requests + 1,
    leaks: leak ? state.leaks + 1 : state.leaks,
    userAgent: state.userAgent ?? userAgentOf(request.body),
  };

  const { method, path } = request;
  const paths = CONFORMANCE_COLLECTOR_PATHS;

  if (method === "OPTIONS") {
    return { state: next, reply: { status: 204 } };
  }
  if (method === "POST" && path === paths.launch) {
    if (isLaunchReport(request.body)) next.launches = [...state.launches, request.body];
    return { state: next, reply: { status: 200, body: { plan: state.plan } } };
  }
  if (method === "POST" && path === paths.progress) {
    if (isCheck(request.body)) next.progress = [...state.progress, request.body];
    return { state: next, reply: { status: 204 } };
  }
  if (method === "POST" && path === paths.result) {
    if (isResult(request.body)) {
      next.result = request.body;
      next.engine = request.body.engine;
    }
    return { state: next, reply: { status: 204 } };
  }
  if (method === "POST" && path === paths.done) {
    next.done = true;
    return { state: next, reply: { status: 204 } };
  }
  if (method === "POST" && path === paths.heartbeat) {
    next.heartbeat = true;
    return { state: next, reply: { status: 204 } };
  }
  if (method === "GET" && path === paths.leaks) {
    return { state: next, reply: { status: 200, body: { count: next.leaks } } };
  }
  if (method === "GET" && path === NETWORK_FETCH_OK_PATH) {
    return { state: next, reply: { status: 200, body: NETWORK_FETCH_BODY } };
  }
  if (method === "GET" && path === NETWORK_FETCH_REDIRECT_PATH) {
    return {
      state: next,
      reply: {
        status: 302,
        headers: { location: `${CONFORMANCE_COLLECTOR_BASE_URL}${NETWORK_FETCH_OK_PATH}` },
      },
    };
  }
  return { state: next, reply: { status: 404, body: { error: "not the conformance contract" } } };
}
