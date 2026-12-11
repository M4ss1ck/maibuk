import { readFileSync } from "node:fs";
import {
  type FrameBenchReport,
  checkFrameBench,
  formatFrameBench,
} from "@/test/support/frames/bench-report";

const path = process.argv[2];
if (!path) {
  console.error("usage: pnpm exec tsx scripts/frame-bench-budget.ts <frames report.json>");
  process.exit(2);
}
const report = JSON.parse(readFileSync(path, "utf8")) as FrameBenchReport;
const check = checkFrameBench(report);
console.log(formatFrameBench(report, check));
process.exit(check.ok ? 0 : 1);
