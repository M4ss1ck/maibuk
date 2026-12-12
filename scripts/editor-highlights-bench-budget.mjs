#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { benchmarkEntries } from "./bench-report.mjs";

export const BUDGETS_MS = {
  "keystroke with highlights:": 16,
  "highlight update:": 10,
};

export function checkBudgets(report) {
  const rows = [];
  for (const entry of benchmarkEntries(report)) {
    const prefix = Object.keys(BUDGETS_MS).find((key) => entry.name.startsWith(key));
    if (!prefix) continue;
    const budget = BUDGETS_MS[prefix];
    rows.push({
      name: entry.displayName,
      prefix,
      p99: entry.p99,
      mean: entry.mean,
      samples: entry.samples,
      budget,
      ok: typeof entry.p99 === "number" && entry.p99 < budget,
    });
  }
  const missing = Object.keys(BUDGETS_MS).filter((key) => !rows.some((row) => row.prefix === key));
  return { rows, missing, ok: missing.length === 0 && rows.every((row) => row.ok) };
}

export function printBudgetReport(report, heading = "") {
  const { rows, missing, ok } = checkBudgets(report);
  console.log(`\nPlugin editor highlight budget (issue #441)${heading}, times in ms`);
  console.log("| benchmark | mean | p99 | budget (p99) | samples | result |");
  console.log("| --- | ---: | ---: | ---: | ---: | --- |");
  for (const row of rows) {
    console.log(
      `| ${row.name} | ${row.mean.toFixed(4)} | ${row.p99.toFixed(4)} | < ${row.budget} | ${row.samples} | ${row.ok ? "pass" : "FAIL"} |`
    );
  }
  for (const prefix of missing) console.error(`missing benchmark: ${prefix}*`);
  return ok;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/editor-highlights-bench-budget.mjs <bench.json>");
    process.exit(2);
  }
  process.exit(printBudgetReport(JSON.parse(readFileSync(path, "utf8"))) ? 0 : 1);
}
