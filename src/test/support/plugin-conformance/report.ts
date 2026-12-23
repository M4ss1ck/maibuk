import {
  RENDERER_DIED_DETAIL,
  T7_CHECK_ID,
  T8_CHECK_ID,
} from "@/features/plugins/conformance/checks";
import type {
  ConformanceCheck,
  ConformanceEngine,
  PluginTimings,
} from "@/features/plugins/conformance/types";
import { readCargoLockVersions } from "../../../../scripts/plugin-conformance-gate.mjs";
import type { CollectorState } from "@/test/support/plugin-conformance/collector-state";

export const CONFORMANCE_RESULTS_SCHEMA = "maibuk-plugin-conformance/1";

export const CONFORMANCE_RESULTS_PATH = "docs/research/plugins-conformance.results.json";

export type ConformancePlatformName = "linux" | "android";

export interface ConformanceStack {
  tauri: string | null;
  wry: string | null;
  webkitgtk?: string;
  androidWebView?: string;
}

export interface PlatformRun {
  ranAt: string;
  engine: ConformanceEngine;
  device?: string;
  exit: ExitCode;
  timings?: PluginTimings;
  checks: ConformanceCheck[];
}

export interface ConformanceResultsFile {
  schema: string;
  recordedAt: string;
  stack: ConformanceStack;
  platforms: Partial<Record<ConformancePlatformName, PlatformRun>>;
}

export type ExitCode = 0 | 1 | 2;

export interface PlatformOutcome {
  checks: ConformanceCheck[];
  exitCode: ExitCode;
  note: string;
}

export function exitCodeForChecks(checks: ConformanceCheck[]): ExitCode {
  if (checks.length === 0) return 2;
  if (checks.some((check) => check.status === "unmeasured")) return 2;
  if (checks.some((check) => check.status === "fail")) return 1;
  return 0;
}

export type RunCompletion =
  | { kind: "done"; checks: ConformanceCheck[] }
  | { kind: "renderer-died"; checks: ConformanceCheck[] }
  | { kind: "incomplete" };

export function classifyRun(
  state: CollectorState,
  options: { processDied: boolean }
): RunCompletion {
  if (state.result) return { kind: "done", checks: state.result.checks };
  const settled = new Set(state.progress.map((check) => check.id));
  if (options.processDied && settled.has(T7_CHECK_ID) && !settled.has(T8_CHECK_ID)) {
    return {
      kind: "renderer-died",
      checks: [
        ...state.progress,
        { id: T8_CHECK_ID, status: "fail", detail: RENDERER_DIED_DETAIL },
      ],
    };
  }
  return { kind: "incomplete" };
}

export function finalizeRun(
  state: CollectorState,
  options: { processDied: boolean }
): PlatformOutcome {
  const completion = classifyRun(state, options);
  if (completion.kind === "incomplete") {
    return {
      checks: state.progress,
      exitCode: 2,
      note: state.progress.length === 0 ? "no checks arrived" : "run did not finish before /done",
    };
  }
  const exitCode = exitCodeForChecks(completion.checks);
  if (completion.kind === "renderer-died") {
    return { checks: completion.checks, exitCode, note: `renderer died during ${T8_CHECK_ID}` };
  }
  return {
    checks: completion.checks,
    exitCode,
    note: exitCode === 0 ? "all checks passed" : "check failed",
  };
}

export function canRecord(outcome: PlatformOutcome): boolean {
  return outcome.exitCode === 0 || outcome.exitCode === 1;
}

export function stackFromCargoLock(
  cargoLockText: string,
  extra: Omit<ConformanceStack, "tauri" | "wry"> = {}
): ConformanceStack {
  const { tauri, wry } = readCargoLockVersions(cargoLockText);
  return { tauri, wry, ...extra };
}

export function defaultEngineName(platform: ConformancePlatformName): string {
  return platform === "linux" ? "tauri-webkitgtk" : "android-webview";
}

export function mergeRunEngine(input: {
  run: ConformanceEngine | null;
  platform: ConformancePlatformName;
  version?: string;
  userAgent?: string | null;
}): ConformanceEngine {
  return {
    name: input.run?.name ?? defaultEngineName(input.platform),
    version: input.version ?? input.run?.version ?? "unknown",
    userAgent: input.userAgent ?? input.run?.userAgent ?? "unknown",
  };
}

export function buildPlatformRun(input: {
  platform: ConformancePlatformName;
  engine: ConformanceEngine;
  checks: ConformanceCheck[];
  ranAt: string;
  exit: ExitCode;
  device?: string;
  timings?: PluginTimings;
}): PlatformRun {
  return {
    ranAt: input.ranAt,
    engine: input.engine,
    ...(input.device === undefined ? {} : { device: input.device }),
    exit: input.exit,
    ...(input.timings === undefined ? {} : { timings: input.timings }),
    checks: input.checks,
  };
}

export function emptyResultsFile(
  recordedAt: string,
  stack: ConformanceStack
): ConformanceResultsFile {
  return { schema: CONFORMANCE_RESULTS_SCHEMA, recordedAt, stack, platforms: {} };
}

export function mergePlatformRun(
  file: ConformanceResultsFile | null,
  platform: ConformancePlatformName,
  run: PlatformRun,
  stack: ConformanceStack,
  recordedAt: string
): ConformanceResultsFile {
  const base = file ?? emptyResultsFile(recordedAt, stack);
  return {
    schema: CONFORMANCE_RESULTS_SCHEMA,
    recordedAt,
    stack: { ...base.stack, ...stack },
    platforms: { ...base.platforms, [platform]: run },
  };
}

export interface PlatformSummary {
  platform: ConformancePlatformName;
  outcome: PlatformOutcome;
  leaks: number;
  engine: ConformanceEngine | null;
  timings?: PluginTimings;
}

function counts(checks: ConformanceCheck[]): { pass: number; fail: number; unmeasured: number } {
  return {
    pass: checks.filter((check) => check.status === "pass").length,
    fail: checks.filter((check) => check.status === "fail").length,
    unmeasured: checks.filter((check) => check.status === "unmeasured").length,
  };
}

export function laneExitCode(summaries: PlatformSummary[]): ExitCode {
  if (summaries.length === 0) return 2;
  return summaries.reduce<ExitCode>((worst, summary) => {
    const { exitCode } = summary.outcome;
    if (exitCode > worst) return exitCode;
    return worst;
  }, 0);
}

export function formatConformanceTable(summaries: PlatformSummary[]): string {
  if (summaries.length === 0) return "Plugin conformance: no platform ran.";
  const out = [
    "Plugin conformance (#447)",
    "| platform | exit | pass | fail | unmeasured | leaks | engine | note |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |",
  ];
  for (const summary of summaries) {
    const { pass, fail, unmeasured } = counts(summary.outcome.checks);
    const engine = summary.engine
      ? `${summary.engine.name} ${summary.engine.version}`
      : "unknown engine";
    out.push(
      `| ${summary.platform} | ${summary.outcome.exitCode} | ${pass} | ${fail} | ${unmeasured} | ${summary.leaks} | ${engine} | ${summary.outcome.note} |`
    );
  }
  for (const summary of summaries) {
    if (summary.timings !== undefined) {
      out.push(
        `${summary.platform}: Plugin start ${summary.timings.startMs} ms, call latency ${summary.timings.callLatencyMs} ms`
      );
    }
    for (const check of summary.outcome.checks) {
      if (check.status !== "pass") {
        out.push(`${summary.platform}: ${check.id} ${check.status}: ${check.detail}`);
      }
    }
  }
  return out.join("\n");
}
