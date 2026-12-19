import type { PluginsBenchReport } from "../../scripts/plugins-bench-budget.mjs";

export type PluginsBenchEngine = "chromium" | "webkitgtk";

export const PLUGINS_BENCH_ENGINES: readonly PluginsBenchEngine[] = ["chromium", "webkitgtk"];

export const PLUGINS_BENCH_USAGE = `usage: pnpm bench:plugins [options]
  --engine <chromium|webkitgtk>  lane to run, repeatable (default: both, chromium first)
  --samples <n>                  samples per measurement (default 20)
  --reuse-build                  skip the web build (as E2E_REUSE_BUILD=1)
  --headless                     run the browser headless`;

export class PluginsBenchUsageError extends Error {
  constructor(message: string) {
    super(`${message}\n${PLUGINS_BENCH_USAGE}`);
    this.name = "PluginsBenchUsageError";
  }
}

export interface PluginsBenchOptions {
  engines: PluginsBenchEngine[];
  samples: number;
  reuseBuild: boolean;
  headless: boolean;
}

function isEngine(value: string): value is PluginsBenchEngine {
  return (PLUGINS_BENCH_ENGINES as readonly string[]).includes(value);
}

export function parsePluginsBenchArgs(argv: string[]): PluginsBenchOptions {
  const args = argv.filter((arg) => arg !== "--");
  const options: PluginsBenchOptions = {
    engines: [],
    samples: 20,
    reuseBuild: false,
    headless: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [flag, inline] = arg.includes("=") ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    const value = (): string => {
      const v = inline ?? args[++i];
      if (v === undefined || v.startsWith("--")) {
        throw new PluginsBenchUsageError(`${flag} needs a value`);
      }
      return v;
    };
    switch (flag) {
      case "--engine":
        for (const name of value().split(",").filter(Boolean)) {
          if (!isEngine(name)) {
            throw new PluginsBenchUsageError(`unknown engine "${name}"`);
          }
          if (!options.engines.includes(name)) options.engines.push(name);
        }
        break;
      case "--samples": {
        const samples = Number(value());
        if (!Number.isInteger(samples) || samples < 1) {
          throw new PluginsBenchUsageError("--samples must be an integer >= 1");
        }
        options.samples = samples;
        break;
      }
      case "--reuse-build":
        options.reuseBuild = true;
        break;
      case "--headless":
        options.headless = true;
        break;
      default:
        throw new PluginsBenchUsageError(`unknown option "${arg}"`);
    }
  }
  if (options.engines.length === 0) options.engines = [...PLUGINS_BENCH_ENGINES];
  return options;
}

export const MEASUREMENT_FILES = {
  launchBaseline: "launch-baseline",
  launchInstalled20: "launch-installed20",
  launchPersistent3: "launch-persistent3",
  startToReady: "startToReady",
  commandToEffect: "commandToEffect",
  remoteUiEcho: "remoteUiEcho",
  remoteUiBurst: "remoteUiBurst",
  echoHighlightUpdate: "echoHighlightUpdate",
  echoWorkerRecompute: "echoWorkerRecompute",
  echoRefreshLatency: "echoRefreshLatency",
  dataTableWindow: "dataTableWindow",
  dataTableWindow4x: "dataTableWindow4x",
  dataTableFrame: "dataTableFrame",
} as const;

export interface MeasurementFile {
  name: string;
  text: string;
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "number");
}

export interface EchoMeasurement {
  samples: number[];
  textLost: boolean;
}

function isEchoMeasurement(value: unknown): value is EchoMeasurement {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    isNumberArray(record.samples) &&
    (record.textLost === undefined || typeof record.textLost === "boolean")
  );
}

function isNumberArrayMap(value: unknown): value is Record<string, number[]> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(isNumberArray);
}

export function assembleReport(
  engine: PluginsBenchEngine,
  files: readonly MeasurementFile[]
): PluginsBenchReport {
  const byName = new Map(files.map((file) => [file.name, file.text]));
  const unmeasured: string[] = [];
  const read = (name: string): unknown => {
    const text = byName.get(name);
    if (text === undefined) {
      unmeasured.push(`${name}: no measurement was written`);
      return undefined;
    }
    try {
      return JSON.parse(text);
    } catch {
      unmeasured.push(`${name}: invalid JSON`);
      return undefined;
    }
  };
  const numbers = (name: string): number[] => {
    const value = read(name);
    if (value === undefined) return [];
    if (!isNumberArray(value)) {
      unmeasured.push(`${name}: expected an array of numbers`);
      return [];
    }
    return value;
  };
  const optionalNumbers = (name: string, required: boolean): number[] | undefined => {
    const text = byName.get(name);
    if (text === undefined) {
      if (required) unmeasured.push(`${name}: no measurement was written`);
      return undefined;
    }
    try {
      const value = JSON.parse(text);
      if (!isNumberArray(value)) {
        unmeasured.push(`${name}: expected an array of numbers`);
        return undefined;
      }
      return value;
    } catch {
      unmeasured.push(`${name}: invalid JSON`);
      return undefined;
    }
  };
  const idMap = (name: string): Record<string, number[]> => {
    const value = read(name);
    if (value === undefined) return {};
    if (!isNumberArrayMap(value)) {
      unmeasured.push(`${name}: expected an object of number arrays`);
      return {};
    }
    return value;
  };
  const echo = (name: string): EchoMeasurement => {
    const value = read(name);
    if (value === undefined) return { samples: [], textLost: false };
    if (!isEchoMeasurement(value)) {
      unmeasured.push(`${name}: expected echo samples`);
      return { samples: [], textLost: false };
    }
    return { samples: value.samples, textLost: value.textLost === true };
  };

  const remoteUiEcho = echo(MEASUREMENT_FILES.remoteUiEcho);
  const remoteUiBurst = echo(MEASUREMENT_FILES.remoteUiBurst);
  const echoes = engine === "chromium";
  const report: PluginsBenchReport = {
    engine: engine === "webkitgtk" ? "webkit" : "chromium",
    launch: {
      baseline: numbers(MEASUREMENT_FILES.launchBaseline),
      installed20: numbers(MEASUREMENT_FILES.launchInstalled20),
      persistent3: numbers(MEASUREMENT_FILES.launchPersistent3),
    },
    startToReady: idMap(MEASUREMENT_FILES.startToReady),
    commandToEffect: numbers(MEASUREMENT_FILES.commandToEffect),
    remoteUiEcho: remoteUiEcho.samples,
    remoteUiBurst: remoteUiBurst.samples,
    remoteUiEchoTextLost: remoteUiEcho.textLost,
    remoteUiBurstTextLost: remoteUiBurst.textLost,
    ...(echoes
      ? {
          echoHighlightUpdate: optionalNumbers(MEASUREMENT_FILES.echoHighlightUpdate, true) ?? [],
          echoWorkerRecompute: optionalNumbers(MEASUREMENT_FILES.echoWorkerRecompute, true) ?? [],
          echoRefreshLatency: optionalNumbers(MEASUREMENT_FILES.echoRefreshLatency, true) ?? [],
          dataTableWindow: optionalNumbers(MEASUREMENT_FILES.dataTableWindow, false),
          dataTableWindow4x: optionalNumbers(MEASUREMENT_FILES.dataTableWindow4x, false),
          dataTableFrame: optionalNumbers(MEASUREMENT_FILES.dataTableFrame, false),
        }
      : {}),
  };
  if (unmeasured.length > 0) report.unmeasured = unmeasured;
  return report;
}

export function unmeasuredReport(
  engine: PluginsBenchEngine,
  reasons: readonly string[]
): PluginsBenchReport {
  return {
    engine: engine === "webkitgtk" ? "webkit" : "chromium",
    unmeasured: [...reasons],
    launch: { baseline: [], installed20: [], persistent3: [] },
    startToReady: {},
    commandToEffect: [],
    remoteUiEcho: [],
    remoteUiBurst: [],
    remoteUiEchoTextLost: false,
    remoteUiBurstTextLost: false,
  };
}

export function combineExitCodes(codes: readonly number[]): 0 | 1 | 2 {
  let worst: 0 | 1 | 2 = 0;
  for (const code of codes) {
    if (code >= 2) worst = 2;
    else if (code === 1 && worst === 0) worst = 1;
  }
  return worst;
}

export function shouldBuildPluginFixtures(reuseBuild: boolean, fixturesExist: boolean): boolean {
  return !(reuseBuild && fixturesExist);
}
