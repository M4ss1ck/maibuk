import { readFileSync } from "node:fs";
import { matchesGlob, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import packageJson from "../../../package.json";

const workflow = readFileSync(resolve(__dirname, "../../../.github/workflows/ci.yml"), "utf8");

function job(name: string): string {
  const match = workflow.match(
    new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z][\\w-]*:\\n|$)`)
  );
  if (!match) throw new Error(`ci.yml has no "${name}" job`);
  return match[1];
}

describe("CI workflow", () => {
  it("lints and tests the release changelog generator in the lint job", () => {
    expect(packageJson.scripts.lint).toBe("node scripts/lint.mjs");
    const lint = job("lint");
    expect(lint).toContain("run: pnpm lint");
    expect(lint).toContain("run: pnpm test:release");
  });

  it("typechecks in the typecheck job, apart from the test shards", () => {
    expect(packageJson.scripts.typecheck).toBe("tsc && tsc -p tsconfig.node.json --noEmit");
    const typecheck = job("typecheck");
    expect(typecheck).toContain("run: pnpm typecheck");
    expect(typecheck).toContain("run: pnpm exec tsc --noEmit -p e2e");
  });

  it("runs the deprecation gate in the deprecated job", () => {
    expect(job("deprecated")).toContain("run: pnpm check:deprecated");
  });

  it("builds the web target in the build job", () => {
    expect(job("build")).toContain("run: pnpm build:web");
  });

  it("runs each fast gate in parallel, apart from the tests and each other", () => {
    for (const name of ["lint", "typecheck", "deprecated", "build"]) {
      expect(job(name)).not.toContain("vitest");
      expect(job(name).match(/needs: .*/g)).toEqual(["needs: gate"]);
    }
    expect(() => job("checks")).toThrow();
  });

  it("shards the suite and enforces the coverage thresholds only on the merged report", () => {
    const tests = job("tests");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserts the literal GitHub Actions expression in ci.yml.
    expect(tests).toContain("--shard=${{ matrix.shard }}/");
    expect(tests).toContain("--reporter=blob");
    for (const metric of ["lines", "functions", "statements", "branches"]) {
      expect(tests).toContain(`--coverage.thresholds.${metric}=0`);
    }

    const coverage = job("coverage");
    expect(coverage).toContain("needs: [changes, tests]");
    expect(coverage).toContain("vitest run --mergeReports --coverage");
    expect(coverage).not.toContain("--coverage.thresholds");
  });

  it("merges only the newest attempt of each shard's report", () => {
    expect(job("tests")).toContain(
      ["name: vitest-blob-$", "{{ matrix.shard }}-attempt-$", "{{ github.run_attempt }}"].join("")
    );
    const coverage = job("coverage");
    expect(coverage).not.toContain("merge-multiple");
    expect(coverage).toContain(
      "run: node scripts/latest-shard-reports.mjs .vitest-artifacts .vitest/blob"
    );
    expect(coverage.indexOf("latest-shard-reports")).toBeLessThan(
      coverage.indexOf("--mergeReports")
    );
  });

  it("reports the time budget from the merged run, even when a shard failed", () => {
    const coverage = job("coverage");
    expect(coverage).toContain(
      ["if: $", "{{ !cancelled() && needs.changes.outputs.full == 'true' }}"].join("")
    );
    expect(coverage).not.toContain("--reporter");
    expect(readFileSync(resolve(__dirname, "../../../vite.config.ts"), "utf8")).toContain(
      "./src/test/support/time-budget-reporter.ts"
    );
  });

  it("fails a PR whose AGENTS.md is over its word budget, after unchecked growth reached 12,600 words", () => {
    const budget = job("agents-budget");
    expect(budget).toContain("run: node scripts/agents-word-budget.mjs AGENTS.md");
    expect(budget.match(/needs: .*|if: .*/g)).toEqual([
      "needs: gate",
      ["if: $", "{{ needs.gate.outputs.run == 'true' }}"].join(""),
    ]);
    expect(budget).not.toContain("continue-on-error");
  });

  it("skips the nightly run on a commit CI already tested, ignoring this run, PR runs, and cancelled runs, and runs the suite when the run-history API errors", () => {
    const gate = job("gate");
    expect(gate).not.toMatch(/needs:|if:/);
    expect(gate).toContain("actions: read");
    expect(gate).toContain('if [ "$EVENT" = "schedule" ]; then');
    expect(gate).toContain("actions/workflows/ci.yml/runs?head_sha=$SHA");
    expect(gate).toContain(".id != (env.RUN_ID | tonumber)");
    expect(gate).toContain('(.event == "push" or .event == "schedule")');
    expect(gate).toContain('.conclusion != "cancelled"');
    expect(gate).toContain("|| earlier=0");

    const gated = ["if: $", "{{ needs.gate.outputs.run == 'true' }}"].join("");
    for (const name of ["lint", "typecheck", "deprecated", "build", "agents-budget", "changes"]) {
      expect(job(name)).toContain("needs: gate");
      expect(job(name)).toContain(gated);
    }
  });

  it("runs the Plugin tooling lane once, beside the tests, only for Plugin changes", () => {
    expect(packageJson.scripts["test:plugin-tooling"]).toBe(
      "node scripts/run-with-env.mjs MAIBUK_PLUGIN_TOOLING=1 vitest run src/test/integration/plugin-tooling.test.ts"
    );
    const tooling = job("plugin-tooling");
    expect(tooling).toContain("needs: changes");
    expect(tooling).toContain(["if: $", "{{ needs.changes.outputs.plugin == 'true' }}"].join(""));
    expect(tooling).toContain("run: pnpm test:plugin-tooling");
    expect(tooling).not.toContain("matrix");
  });

  it("runs only the tests a PR reaches, plus the guards, unless a trigger changed", () => {
    expect(job("tests")).toContain(
      ["if: $", "{{ needs.changes.outputs.full == 'true' }}"].join("")
    );
    const changed = job("tests-changed");
    expect(changed).toContain(["if: $", "{{ needs.changes.outputs.full == 'false' }}"].join(""));
    expect(changed).toContain("shard: [1, 2, 3]");
    expect(changed).toContain("fail-fast: false");
    expect(changed).toContain('run: pnpm exec vitest run --changed "$BASE"');
    expect(changed).toContain(["--shard=$", "{{ matrix.shard }}/3"].join(""));
    expect(changed).toContain("run: pnpm test:guards");
    expect(changed).toContain(["if: $", "{{ matrix.shard == 1 }}"].join(""));
    expect(changed).not.toContain("--coverage");
  });

  it("widens to the full suite on the same files as vitest --changed", () => {
    const fullRun = new RegExp(job("changes").match(/FULL_RUN='([^']+)'/)?.[1] ?? "^$");
    const viteConfig = readFileSync(resolve(__dirname, "../../../vite.config.ts"), "utf8");
    const triggers = [
      ...(viteConfig.match(/forceRerunTriggers: \[([\s\S]*?)\]/)?.[1] ?? "").matchAll(/"([^"]+)"/g),
    ].map((m) => m[1]);
    const forcesRerun = (file: string) =>
      triggers.some((glob) => matchesGlob(`/repo/${file}`, glob));

    const cases: Array<[string, boolean]> = [
      ["package.json", true],
      ["pnpm-lock.yaml", true],
      ["vite.config.ts", true],
      ["tsconfig.json", true],
      ["tsconfig.node.json", true],
      ["src/test/setup.ts", true],
      ["src/test/support/time-budget-reporter.ts", true],
      [".github/workflows/ci.yml", true],
      ["CHANGELOG.md", true],
      ["CHANGELOG.es.md", true],
      ["scripts/lib/changelog.sh", false],
      ["src/lib/async-queue.ts", false],
      ["src/test/unit/ci-workflow.test.ts", false],
      ["docs/agents/design.md", false],
    ];
    for (const [file, full] of cases) {
      expect({ file, ci: fullRun.test(file), vitest: forcesRerun(file) }).toEqual({
        file,
        ci: full,
        vitest: full,
      });
    }
  });

  it("runs the full suite on main and nightly and reports a failure as an issue", () => {
    expect(workflow).toMatch(/\n {2}push:\n {4}branches:\n {6}- main\n/);
    expect(workflow).toMatch(/\n {2}schedule:\n {4}- cron: /);
    const report = job("report-failure");
    expect(report).toContain(
      ["if: $", "{{ failure() && github.event_name != 'pull_request' }}"].join("")
    );
    expect(report).toContain(
      "needs: [gate, lint, typecheck, deprecated, build, agents-budget, changes, tests, coverage, plugin-tooling]"
    );
    expect(report).toContain("issues: write");
    expect(report).toContain("--label bug");
  });
});
