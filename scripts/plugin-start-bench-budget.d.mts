import type { BenchReport } from "./bench-report.mjs";
export type { BenchReport };

export interface BudgetRow {
  name: string;
  prefix: string;
  p99: number;
  mean: number;
  samples: number;
  budget: number;
  ok: boolean;
}

export const BUDGETS_MS: Readonly<Record<string, number>>;

export function checkBudgets(report: BenchReport): {
  rows: BudgetRow[];
  missing: string[];
  ok: boolean;
};

export function printBudgetReport(report: BenchReport, heading?: string): boolean;
