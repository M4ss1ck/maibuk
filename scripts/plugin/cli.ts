import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writeGeneratedConfigs } from "./config";
import { CHECK_ORDER, pluginSteps, type PluginStepName } from "./steps";

export { CHECK_ORDER } from "./steps";
export type { PluginStepName } from "./steps";

export interface StepResult {
  ok: boolean;
  details: string[];
}

export interface CheckStep {
  name: string;
  run(): Promise<StepResult>;
}

export interface CheckStepOutcome {
  name: string;
  ok: boolean;
  details: string[];
  ms: number;
}

export interface CheckOutcome {
  ok: boolean;
  code: number;
  steps: CheckStepOutcome[];
}

export const COMMANDS = [...CHECK_ORDER, "check", "configs"] as const;

export type PluginCommand = PluginStepName | "check" | "configs";

export interface ParsedCommand {
  command: PluginCommand;
  path: string;
}

export interface ParseError {
  error: string;
}

export const USAGE = [
  "Usage: tsx scripts/plugin/cli.ts <command> <plugin-path>",
  "",
  "Commands:",
  "  build      Build the Plugin into <plugin>/dist/<id>/",
  "  validate   Validate manifest.json and locales/",
  "  typecheck  Typecheck with a generated tsconfig",
  "  lint       Lint the Plugin with Maibuk's Biome",
  "  test       Run the Plugin's tests through the test kit",
  "  boundary   Check the Plugin's imports against the boundary",
  "  package   Zip <plugin>/dist/<id>/ into <plugin>/dist/<id>-<version>.zip",
  "  layout     Check the packaged zip's layout",
  "  check      Run every step, stopping at the first failure",
  "  configs    Write <plugin>/.maibuk/ with the generated TypeScript configs",
].join("\n");

export function parseCommand(argv: readonly string[]): ParsedCommand | ParseError {
  const [command, target] = argv;
  if (command === undefined || command === "") return { error: "no command was given" };
  if (!(COMMANDS as readonly string[]).includes(command)) {
    return { error: `unknown command "${command}"` };
  }
  if (target === undefined || target === "") {
    return { error: `no Plugin path was given for "${command}"` };
  }
  return { command: command as PluginCommand, path: target };
}

export async function runCheck(
  steps: readonly CheckStep[],
  log: (line: string) => void = console.log
): Promise<CheckOutcome> {
  const outcomes: CheckStepOutcome[] = [];
  let failed = false;
  for (const step of steps) {
    const started = performance.now();
    let result: StepResult;
    try {
      result = await step.run();
    } catch (error) {
      result = { ok: false, details: [error instanceof Error ? error.message : String(error)] };
    }
    const ms = Math.round(performance.now() - started);
    outcomes.push({ name: step.name, ok: result.ok, details: result.details, ms });
    if (result.ok) {
      log(`PASS ${step.name} (${ms}ms)`);
    } else {
      log(`FAIL ${step.name}`);
      for (const detail of result.details) log(`  ${detail}`);
      failed = true;
      break;
    }
  }
  if (failed) {
    log(`plugin check failed at ${outcomes[outcomes.length - 1]?.name ?? "?"}`);
  } else {
    log(`plugin check passed (${outcomes.length} step${outcomes.length === 1 ? "" : "s"})`);
  }
  return { ok: !failed, code: failed ? 1 : 0, steps: outcomes };
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function resolvePluginRoot(path: string): string {
  const base = process.env.INIT_CWD ?? process.cwd();
  return isAbsolute(path) ? path : resolve(base, path);
}

async function main(): Promise<number> {
  const parsed = parseCommand(process.argv.slice(2));
  if ("error" in parsed) {
    console.error(`${parsed.error}\n\n${USAGE}`);
    return 2;
  }
  const pluginRoot = resolvePluginRoot(parsed.path);
  if (!isDirectory(pluginRoot)) {
    console.error(`The Plugin path is not a folder: ${pluginRoot}\n\n${USAGE}`);
    return 2;
  }
  const maibukRoot = resolve(import.meta.dirname, "../..");

  if (parsed.command === "configs") {
    const { checkConfigPath, pathsConfigPath } = await writeGeneratedConfigs(
      pluginRoot,
      maibukRoot
    );
    console.log(
      `wrote ${relative(pluginRoot, pathsConfigPath)} and ${relative(pluginRoot, checkConfigPath)}`
    );
    return 0;
  }

  if (!existsSync(join(pluginRoot, "manifest.json"))) {
    console.error(
      `No manifest.json in ${pluginRoot}.\n` +
        "A Plugin folder has manifest.json at its root next to its entry (see plugins/README.md), " +
        "and the path must point at the Plugin repo, not its parent."
    );
    return 2;
  }

  const all = pluginSteps(pluginRoot, maibukRoot);
  const steps = parsed.command === "check" ? all : all.filter((s) => s.name === parsed.command);
  const outcome = await runCheck(steps);
  return outcome.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
