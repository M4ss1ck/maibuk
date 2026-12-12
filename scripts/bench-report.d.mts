export interface BenchReport {
  files?: {
    groups?: {
      fullName: string;
      benchmarks?: { name: string; mean: number; p99: number; sampleCount: number }[];
    }[];
  }[];
  testResults?: {
    assertionResults?: {
      benchmarks?: {
        name: string;
        tasks?: {
          name: string;
          latency?: { mean: number; p99: number; samplesCount: number };
        }[];
      }[];
    }[];
  }[];
}

export interface BenchReportEntry {
  groupName: string;
  name: string;
  displayName: string;
  mean: number;
  p99: number;
  samples: number;
}

export function benchmarkEntries(report: BenchReport): BenchReportEntry[];
