export interface StressOptions {
  rounds: number;
  hogs: number;
  vitestArgs: string[];
}

export function parseStressArgs(argv: string[], cores?: number): StressOptions;
export function failedTests(output: string): string[];
