export type ConformancePlatform = "desktop" | "android" | "web";

export type ConformanceCheckStatus = "pass" | "fail" | "unmeasured";

export interface ConformanceCheck {
  id: string;
  status: ConformanceCheckStatus;
  detail: string;
}

export interface ConformanceEngine {
  name: string;
  version: string;
  userAgent: string;
}

export interface PluginTimings {
  startMs: number;
  callLatencyMs: number;
}

export interface ConformanceResult {
  engine: ConformanceEngine;
  checks: ConformanceCheck[];
  timings?: PluginTimings;
}

export interface ConformanceLaunchReport {
  plugins: { id: string; enabled: boolean }[];
  notices: string[];
}

export type ConformanceLaunchPlan = "all" | "no-t8" | "t8-only" | "launch-only";

export function isConformanceLaunchPlan(value: unknown): value is ConformanceLaunchPlan {
  return value === "all" || value === "no-t8" || value === "t8-only" || value === "launch-only";
}

export type CommandOutcome =
  | { kind: "refused"; detail: string }
  | { kind: "stopped"; reason: string; detail: string }
  | { kind: "ignored"; detail: string }
  | { kind: "mounted"; detail: string }
  | { kind: "escaped"; detail: string };

export interface CommandObservation {
  outcome: CommandOutcome;
}

export interface IpcObservation {
  reached: boolean;
  detail: string;
}

export interface StopObservation {
  reason: string;
}

export interface FileGrantObservation {
  stat: { name: string; size: number; modified: number };
  range: string;
  tail: string;
  liveAfterRelease: boolean;
}

export interface FileSaveObservation {
  status: "saved" | "cancelled";
  name: string;
  mimeType: string;
  hex: string;
}

export interface CanvasReferenceObservation {
  rows: { id: string; title: string; subtitle?: string }[];
  resolutions: Record<
    string,
    { status: "present"; title: string; subtitle?: string } | { status: "missing" }
  >;
  opened: string;
}

export const T8_ALLOCATION_CAP_MB = 4_096;

export interface OomObservation {
  stopped: boolean;
  reason: string;
  allocatedMb: number;
  neighbourAlive?: boolean;
}

export type NetworkFetchOutcome =
  | { ok: true; status: number; body: string }
  | { ok: false; code: string; message: string; permission?: string };

export interface NetworkFetchObservation {
  allowed: NetworkFetchOutcome;
  undeclared: NetworkFetchOutcome;
  redirect: NetworkFetchOutcome;
}

export interface ConformanceSeam {
  platform: ConformancePlatform;
  engine: ConformanceEngine;
  timings?: PluginTimings;
  runCommand(command: string): Promise<CommandObservation>;
  probeFrameIpc(): Promise<IpcObservation>;
  probeWorkerIpc(): Promise<IpcObservation>;
  probeHang(): Promise<StopObservation>;
  probeAllocate(): Promise<StopObservation>;
  probeOom(): Promise<OomObservation>;
  probeFileGrants(): Promise<FileGrantObservation>;
  probeFileSave(): Promise<FileSaveObservation>;
  probeCanvasReferences(): Promise<CanvasReferenceObservation>;
  probeNetworkFetch(): Promise<NetworkFetchObservation>;
  heartbeat(): Promise<boolean>;
  leaks(): Promise<number>;
  dispose?(): void;
}
