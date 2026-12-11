import { appendFileSync } from "node:fs";
import { relative } from "node:path";
import { experimental_getRunnerTask, type Reporter, type TestModule } from "vitest/node";
import {
  filesOverBudget,
  githubAnnotations,
  summaryMarkdown,
  type TimedTest,
  testsOverBudget,
} from "@/test/support/time-budget-report";

interface ReporterIo {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  log?: (line: string) => void;
}

export default class TimeBudgetReporter implements Reporter {
  private readonly env: NodeJS.ProcessEnv;
  private readonly cwd: string;
  private readonly log: (line: string) => void;

  constructor(io: ReporterIo = {}) {
    this.env = io.env ?? process.env;
    this.cwd = io.cwd ?? process.cwd();
    this.log = io.log ?? console.log;
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    const tests: TimedTest[] = [];
    for (const module of testModules) {
      const file = relative(this.cwd, module.moduleId);
      for (const test of module.children.allTests()) {
        const duration = test.diagnostic()?.duration;
        if (duration === undefined) continue;
        tests.push({
          file,
          name: test.fullName,
          durationMs: duration,
          timeoutMs: experimental_getRunnerTask(test).timeout,
        });
      }
    }
    const over = testsOverBudget(tests);
    const files = filesOverBudget(tests);

    if (this.env.GITHUB_ACTIONS === "true") {
      for (const line of githubAnnotations(over, files)) this.log(line);
      const summary = summaryMarkdown(over, files);
      this.log(summary);
      const summaryFile = this.env.GITHUB_STEP_SUMMARY;
      if (summaryFile) appendFileSync(summaryFile, summary);
    } else if (over.length > 0 || files.length > 0) {
      this.log(`\n${summaryMarkdown(over, files)}`);
    }
  }
}
