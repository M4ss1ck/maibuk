import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createRunDir,
  killRecordedPreview,
  ownTeardown,
  PREVIEW_RUNS_DIR,
  startPreview,
  sweepStalePreviews,
} from "./preview-server.mjs";
import { buildWeb, root } from "./run-steps.mjs";
import { SEED_DIR, writeSeedFiles } from "./support/seed/seeds";

const argv = process.argv.slice(2).filter((arg) => arg !== "--");
const baseline = argv.includes("--baseline");
const args = argv.filter((arg) => arg !== "--baseline");
if (!args.includes("--time-limit") && !args.includes("--reproduce")) {
  args.push("--time-limit", baseline ? "1m" : "10m");
}

const DIST = "e2e/.output/bombadil-dist";
const TRACES = "e2e/.output/bombadil";

buildWeb({
  outDir: DIST,
  env: { VITE_E2E_BUILTIN_SEED: "", VITE_E2E_ENDPOINT_SEAM: "", VITE_E2E_UPDATE_SEAM: "" },
});
await writeSeedFiles();

const seed = resolve(SEED_DIR, "backupsPresent.sqlite");
const library = new DatabaseSync(seed, { readOnly: true });
const idOf = (table: "books" | "notes") =>
  String(library.prepare(`SELECT id FROM ${table} LIMIT 1`).get()?.id);
const routes = { book: `/book/${idOf("books")}`, note: `/notes/${idOf("notes")}` };
library.close();
copyFileSync(seed, resolve(root, DIST, "seed.sqlite"));
copyFileSync(resolve(root, "e2e/bombadil/seed.html"), resolve(root, DIST, "seed.html"));
writeFileSync(resolve(root, DIST, "seed-routes.json"), JSON.stringify(routes));

sweepStalePreviews(root);
const runDir = createRunDir(root, PREVIEW_RUNS_DIR);
const stopSync = () => {
  killRecordedPreview(runDir);
  rmSync(runDir, { recursive: true, force: true });
};
ownTeardown(stopSync);
const preview = await startPreview(root, runDir, DIST);

mkdirSync(resolve(root, TRACES), { recursive: true });
const trace = `${TRACES}/${new Date().toISOString().replace(/[:.]/g, "-")}.bin`;
const result = spawnSync(
  "pnpm",
  [
    "exec",
    "bombadil",
    "browser",
    "test",
    "--headless",
    "--no-screenshots",
    "--output-path",
    trace,
    ...args,
    `${preview.url}/seed.html`,
    `e2e/bombadil/${baseline ? "baseline" : "spec"}.ts`,
  ],
  { cwd: root, stdio: "inherit" }
);
await preview.stop();
process.exit(result.status ?? 1);
