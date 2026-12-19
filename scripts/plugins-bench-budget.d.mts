export interface PluginsBenchReport {
  engine: "chromium" | "webkit";
  unmeasured?: string[];
  build?: string;
  note?: string;
  launch: { baseline: number[]; installed20: number[]; persistent3: number[] };
  startToReady: Record<string, number[]>;
  commandToEffect: number[];
  remoteUiEcho: number[];
  remoteUiBurst: number[];
  echoHighlightUpdate?: number[];
  echoWorkerRecompute?: number[];
  echoRefreshLatency?: number[];
  dataTableWindow?: number[];
  dataTableWindow4x?: number[];
  dataTableFrame?: number[];
  remoteUiEchoTextLost?: boolean;
  remoteUiBurstTextLost?: boolean;
}

export interface BudgetRow {
  name: string;
  value: number | null;
  budget: number;
  unit: "ms" | "bool";
  pass: boolean | null;
}

export interface BudgetResult {
  rows: BudgetRow[];
  exitCode: 0 | 1 | 2;
  reasons: string[];
}

export const BUDGETS: {
  readonly launchDeltaFraction: number;
  readonly launchDeltaFloorMs: number;
  readonly startToReadyP95Ms: number;
  readonly commandToEffectP95Ms: number;
  readonly remoteUiEchoP95Ms: number;
  readonly remoteUiBurstP95Ms: number;
  readonly echoHighlightUpdateP95Ms: number;
  readonly echoWorkerRecomputeP95Ms: number;
  readonly echoRefreshLatencyP95Ms: number;
};

export function percentile(samples: readonly number[], p: number): number | null;
export function median(samples: readonly number[]): number | null;
export function checkBudgets(report: PluginsBenchReport): BudgetResult;
export function printBudgetReport(result: BudgetResult, heading?: string): 0 | 1 | 2;
