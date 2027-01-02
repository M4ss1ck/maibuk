export interface WireEntry {
  method: string | null;
  request: any;
  response: any;
  status: number;
}

export interface ToolCall {
  /** The tool that ran: the one named inside call_tool, or list_tools or get_tool. */
  name: string;
  args: Record<string, unknown>;
  argumentCharacters: number;
  text: string;
  isError: boolean;
}

export interface ChapterState {
  bookId: string;
  position: number;
  id: string;
  title: string;
  html: string;
  text: string;
}

export interface LibrarySnapshot {
  books: Array<{
    id: string;
    title: string;
    authorName: string;
    genre: string | null;
    status: string;
  }>;
  chapters: ChapterState[];
  notes: Array<{ id: string; bookId: string | null; title: string; tags: string[]; html: string }>;
  checkpoints: Array<{ bookId: string; label: string }>;
}

export interface TaskRun {
  before: LibrarySnapshot;
  after: LibrarySnapshot;
  wire: WireEntry[];
  calls: ToolCall[];
  toolsOffered: string[];
  answer: string;
}

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

function jsonOrNull(text: string): any {
  if (text.trim() === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseMcpBody(text: string): any {
  const frames = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"));
  return jsonOrNull(frames.length > 0 ? frames[frames.length - 1].slice("data:".length) : text);
}

export function parseRequestBody(text: string): any {
  return jsonOrNull(text);
}

function textOfResult(result: any): string {
  const content: unknown = result?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("\n");
}

export function toolCallsOf(wire: readonly WireEntry[]): ToolCall[] {
  return wire
    .filter((entry) => entry.method === "tools/call")
    .map((entry) => {
      const params = entry.request?.params ?? {};
      const sent = (params.arguments ?? {}) as Record<string, any>;
      const inner = params.name === "call_tool" ? { name: sent.name, args: sent.input } : null;
      const error = entry.response?.error;
      return {
        name: String(inner?.name ?? params.name ?? ""),
        args: (inner === null ? sent : (inner.args ?? {})) as Record<string, unknown>,
        argumentCharacters: JSON.stringify(sent).length,
        text: error ? String(error.message ?? "") : textOfResult(entry.response?.result),
        isError: error !== undefined || entry.response?.result?.isError === true,
      };
    });
}

export function tokensOf(characters: number): number {
  return Math.ceil(characters / 4);
}

export interface McpTokens {
  definitions: number;
  instructions: number;
  results: number;
  arguments: number;
  total: number;
}

export function mcpTokensOf(wire: readonly WireEntry[]): McpTokens {
  const list = wire.find((entry) => entry.method === "tools/list" && entry.response?.result);
  const definitions = tokensOf(JSON.stringify(list?.response.result.tools ?? []).length);
  const greeting = wire.find(
    (entry) =>
      (entry.method === "initialize" || entry.method === "server/discover") &&
      typeof entry.response?.result?.instructions === "string"
  );
  const instructions = tokensOf(String(greeting?.response.result.instructions ?? "").length);
  let results = 0;
  let args = 0;
  for (const call of toolCallsOf(wire)) {
    results += tokensOf(call.text.length);
    args += tokensOf(call.argumentCharacters);
  }
  return {
    definitions,
    instructions,
    results,
    arguments: args,
    total: definitions + instructions + results + args,
  };
}

export interface AgentSession {
  answer: string;
  isError: boolean;
  turns: number;
  costUsd: number;
  sessionTokens: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  models: string[];
}

export function parseAgentSession(stdout: string): AgentSession {
  let parsed: any;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new Error(`Claude Code did not print its JSON result: ${stdout.slice(0, 300)}`);
  }
  if (parsed?.type !== "result" || typeof parsed.usage !== "object" || parsed.usage === null) {
    throw new Error(`Claude Code printed no result object: ${stdout.slice(0, 300)}`);
  }
  const usage = parsed.usage;
  const input = Number(usage.input_tokens ?? 0);
  const cacheWrite = Number(usage.cache_creation_input_tokens ?? 0);
  const cacheRead = Number(usage.cache_read_input_tokens ?? 0);
  const output = Number(usage.output_tokens ?? 0);
  return {
    answer: typeof parsed.result === "string" ? parsed.result : "",
    isError: parsed.is_error === true,
    turns: Number(parsed.num_turns ?? 0),
    costUsd: Number(parsed.total_cost_usd ?? 0),
    sessionTokens: input + cacheWrite + cacheRead + output,
    inputTokens: input + cacheWrite,
    cacheReadTokens: cacheRead,
    outputTokens: output,
    models: Object.keys(parsed.modelUsage ?? {}),
  };
}

export interface TaskOutcome {
  id: string;
  title: string;
  budget: number;
  mcp: McpTokens;
  session: AgentSession;
  checks: CheckResult[];
  pass: boolean;
}

export function judgeTask(
  task: { id: string; title: string; budget: number },
  mcp: McpTokens,
  session: AgentSession,
  checks: CheckResult[]
): TaskOutcome {
  const withinBudget: CheckResult = {
    name: `MCP tokens within ${task.budget}`,
    ok: mcp.total <= task.budget,
    detail: `${mcp.total} MCP tokens (definitions ${mcp.definitions}, instructions ${mcp.instructions}, results ${mcp.results}, arguments ${mcp.arguments})`,
  };
  const all = [...checks, withinBudget];
  return {
    ...task,
    mcp,
    session,
    checks: all,
    pass: all.every((check) => check.ok),
  };
}

export function exitCodeOf(outcomes: readonly TaskOutcome[]): number {
  return outcomes.length > 0 && outcomes.every((outcome) => outcome.pass) ? 0 : 1;
}

function pad(value: string, width: number): string {
  return value.length >= width ? value : value + " ".repeat(width - value.length);
}

export function formatReport(outcomes: readonly TaskOutcome[]): string {
  const header = ["task", "result", "mcp tokens", "budget", "session tokens", "turns", "cost"];
  const rows = outcomes.map((outcome) => [
    `${outcome.id} ${outcome.title}`,
    outcome.pass ? "PASS" : "FAIL",
    String(outcome.mcp.total),
    String(outcome.budget),
    String(outcome.session.sessionTokens),
    String(outcome.session.turns),
    `$${outcome.session.costUsd.toFixed(4)}`,
  ]);
  const widths = header.map((title, column) =>
    Math.max(title.length, ...rows.map((row) => row[column].length))
  );
  const line = (cells: string[]) =>
    cells
      .map((cell, column) => pad(cell, widths[column]))
      .join("  ")
      .trimEnd();
  const out = [line(header), line(widths.map((width) => "-".repeat(width))), ...rows.map(line)];
  for (const outcome of outcomes) {
    for (const check of outcome.checks.filter((entry) => !entry.ok)) {
      out.push(`${outcome.id}: FAILED ${check.name}: ${check.detail}`);
    }
  }
  const passed = outcomes.filter((outcome) => outcome.pass).length;
  const cost = outcomes.reduce((sum, outcome) => sum + outcome.session.costUsd, 0);
  out.push(`${passed}/${outcomes.length} passed, $${cost.toFixed(4)} spent`);
  return out.join("\n");
}

export interface EvalOptions {
  tasks: string[] | null;
  model: string;
  out: string;
  maxTurns: number;
  timeoutMinutes: number;
  help: boolean;
}

export const EVAL_USAGE = `usage: pnpm eval:mcp [options]
  --task <ids>          comma-separated task ids to run (default: 1,2,3,4,5,6,7)
  --model <model>       Claude Code model alias or id (default: sonnet)
  --out <path>          JSON report path (default: .bench/mcp-eval.json)
  --max-turns <n>       turns a task may take (default: 20)
  --timeout <minutes>   minutes a task may take (default: 5)
  --help                print this and exit
Paid: every task is one headless Claude Code session. Never in CI.
Exit 0 every task passed, 1 a task failed, 2 nothing could be measured.`;

export class EvalUsageError extends Error {}

function positiveInteger(flag: string, value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new EvalUsageError(`${flag} takes a whole number above 0, not ${value ?? "nothing"}`);
  }
  return parsed;
}

export function parseEvalArgs(argv: readonly string[], knownTasks: readonly string[]): EvalOptions {
  const options: EvalOptions = {
    tasks: null,
    model: "sonnet",
    out: ".bench/mcp-eval.json",
    maxTurns: 20,
    timeoutMinutes: 5,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = (): string => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new EvalUsageError(`${flag} needs a value`);
      }
      index += 1;
      return next;
    };
    switch (flag) {
      case "--task": {
        const ids = value()
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean);
        const unknown = ids.filter((id) => !knownTasks.includes(id));
        if (ids.length === 0 || unknown.length > 0) {
          throw new EvalUsageError(
            `--task takes ids from ${knownTasks.join(",")}, not ${unknown.join(",") || "nothing"}`
          );
        }
        options.tasks = ids;
        break;
      }
      case "--model":
        options.model = value();
        break;
      case "--out":
        options.out = value();
        break;
      case "--max-turns":
        options.maxTurns = positiveInteger(flag, value());
        break;
      case "--timeout":
        options.timeoutMinutes = positiveInteger(flag, value());
        break;
      case "--help":
        options.help = true;
        break;
      default:
        throw new EvalUsageError(`unknown option ${flag}`);
    }
  }
  return options;
}

export function claudeArgs(prompt: string, options: EvalOptions, mcpConfigPath: string): string[] {
  return [
    "-p",
    prompt,
    "--output-format",
    "json",
    "--model",
    options.model,
    "--max-turns",
    String(options.maxTurns),
    "--mcp-config",
    mcpConfigPath,
    "--strict-mcp-config",
    "--allowedTools",
    "mcp__maibuk",
    "--tools",
    "",
    "--no-session-persistence",
  ];
}
