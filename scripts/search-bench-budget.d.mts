import type { BenchReport } from "./bench-report.mjs";
export type { BenchReport };

export interface BudgetRow {
  name: string;
  engine: string;
  prefix: string;
  p99: number;
  mean: number;
  samples: number;
  budget: number;
  ok: boolean;
}

export const BENCH_ENGINES: readonly string[];

export const BUDGETS_MS: Readonly<Record<string, Readonly<Record<string, number>>>>;

export function engineOf(fullName: string): "desktop" | "web" | null;

export function checkBudgets(report: BenchReport): {
  rows: BudgetRow[];
  missing: string[];
  ok: boolean;
};

export function printBudgetReport(report: BenchReport, heading?: string): boolean;
