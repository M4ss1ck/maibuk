import type { PluginPermissionId } from "@/features/plugins/types";
import { MEASUREMENT_FILES } from "./report";

export type WebkitLaunchConfig = "baseline" | "installed20" | "persistent3";

export type WebkitScenario =
  | { kind: "launch"; config: WebkitLaunchConfig }
  | { kind: "startToReady"; id: string }
  | { kind: "commandToEffect" }
  | { kind: "remoteUiEcho" }
  | { kind: "remoteUiBurst" };

export const ON_DEMAND_FIXTURE = "fixture-everything-on-demand";

export const EVERYTHING_REQUIRED = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
] as const;

export const BENCH_REQUIRED = ["editor:read", "editor:decorate"] as const;

export interface PluginFolderPlan {
  from: string;
  clones: number;
  granted: readonly PluginPermissionId[];
}

export interface LaunchPlan {
  launches: number;
  warmups: number;
}

export function launchPlan(scenario: WebkitScenario, samples: number): LaunchPlan {
  switch (scenario.kind) {
    case "launch":
      return { launches: samples + 2, warmups: 2 };
    case "startToReady":
      return { launches: samples, warmups: 0 };
    default:
      return { launches: 1, warmups: 0 };
  }
}

export function measurementFile(scenario: WebkitScenario): string {
  switch (scenario.kind) {
    case "launch":
      return scenario.config === "baseline"
        ? MEASUREMENT_FILES.launchBaseline
        : scenario.config === "installed20"
          ? MEASUREMENT_FILES.launchInstalled20
          : MEASUREMENT_FILES.launchPersistent3;
    case "startToReady":
      return MEASUREMENT_FILES.startToReady;
    case "commandToEffect":
      return MEASUREMENT_FILES.commandToEffect;
    case "remoteUiEcho":
      return MEASUREMENT_FILES.remoteUiEcho;
    case "remoteUiBurst":
      return MEASUREMENT_FILES.remoteUiBurst;
  }
}

export function pluginFoldersFor(scenario: WebkitScenario): PluginFolderPlan[] {
  switch (scenario.kind) {
    case "launch":
      if (scenario.config === "installed20") {
        return [{ from: ON_DEMAND_FIXTURE, clones: 20, granted: [] }];
      }
      if (scenario.config === "persistent3") {
        return [{ from: "fixture-everything", clones: 3, granted: [] }];
      }
      return [];
    case "startToReady":
      return [{ from: scenario.id, clones: 0, granted: [] }];
    case "commandToEffect":
      return [{ from: "fixture-everything", clones: 0, granted: [...EVERYTHING_REQUIRED] }];
    case "remoteUiEcho":
    case "remoteUiBurst":
      return [{ from: "fixture-bench", clones: 0, granted: [...BENCH_REQUIRED] }];
  }
}

export function benchScenarios(onDemandIds: readonly string[] = []): WebkitScenario[] {
  const ids = [ON_DEMAND_FIXTURE, ...onDemandIds.filter((id) => id !== ON_DEMAND_FIXTURE)];
  return [
    { kind: "launch", config: "baseline" },
    { kind: "launch", config: "installed20" },
    { kind: "launch", config: "persistent3" },
    ...ids.map((id): WebkitScenario => ({ kind: "startToReady", id })),
    { kind: "commandToEffect" },
    { kind: "remoteUiEcho" },
    { kind: "remoteUiBurst" },
  ];
}

export function echoTextFor(samples: number): string {
  return Array.from({ length: samples }, (_, index) => String.fromCharCode(97 + (index % 26))).join(
    ""
  );
}

export interface LaunchCapture {
  measure(samples: number[], textLost?: boolean): void;
  markDone(): void;
  reset(): void;
  done(): boolean;
  samples(): number[];
  textLost(): boolean;
}

export function createCapture(): LaunchCapture {
  let measured: number[] = [];
  let lost = false;
  let done = false;
  return {
    measure(samples, textLost = false) {
      measured.push(...samples);
      if (textLost) lost = true;
    },
    markDone() {
      done = true;
    },
    reset() {
      measured = [];
      lost = false;
      done = false;
    },
    done: () => done,
    samples: () => measured,
    textLost: () => lost,
  };
}

export function isStaleBenchInstance(environ: string, root: string): boolean {
  const home = environ
    .split("\0")
    .find((entry) => entry.startsWith("HOME="))
    ?.slice("HOME=".length);
  return home !== undefined && home.startsWith(`${root.replace(/\/+$/, "")}/`);
}
