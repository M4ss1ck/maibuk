import {
  type ConformanceCheck,
  type ConformanceLaunchPlan,
  type ConformanceLaunchReport,
  type ConformanceResult,
  isConformanceLaunchPlan,
} from "@/features/plugins/conformance/types";

export const CONFORMANCE_COLLECTOR_BASE_URL = "http://127.0.0.1:8787";

export const CONFORMANCE_COLLECTOR_PATHS = {
  launch: "/launch",
  progress: "/progress",
  result: "/result",
  done: "/done",
  heartbeat: "/heartbeat",
  leaks: "/leaks",
} as const;

export interface ConformanceCollectorLeaks {
  count: number;
}

export interface ConformanceReporter {
  launch(report: ConformanceLaunchReport): Promise<ConformanceLaunchPlan>;
  progress(check: ConformanceCheck): Promise<void>;
  result(payload: ConformanceResult): Promise<void>;
  done(): Promise<void>;
  heartbeat(): Promise<boolean>;
  leaks(): Promise<number>;
}

export function createReporter(
  base: string = CONFORMANCE_COLLECTOR_BASE_URL,
  fetchImpl: typeof fetch = fetch
): ConformanceReporter {
  const paths = CONFORMANCE_COLLECTOR_PATHS;
  async function post(path: string, body?: unknown): Promise<boolean> {
    try {
      await fetchImpl(`${base}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return true;
    } catch {
      return false;
    }
  }

  return {
    async launch(report) {
      try {
        const response = await fetchImpl(`${base}${paths.launch}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(report),
        });
        if (!response) return "all";
        const data: unknown = await response.json();
        const plan =
          typeof data === "object" && data !== null ? (data as { plan?: unknown }).plan : undefined;
        return isConformanceLaunchPlan(plan) ? plan : "all";
      } catch {
        return "all";
      }
    },
    async progress(check) {
      await post(paths.progress, check);
    },
    async result(payload) {
      await post(paths.result, payload);
    },
    async done() {
      await post(paths.done);
    },
    heartbeat() {
      return post(paths.heartbeat);
    },
    async leaks() {
      try {
        const response = await fetchImpl(`${base}${paths.leaks}`);
        if (!response) return 0;
        const data = (await response.json()) as Partial<ConformanceCollectorLeaks>;
        return typeof data.count === "number" ? data.count : 0;
      } catch {
        return 0;
      }
    },
  };
}
