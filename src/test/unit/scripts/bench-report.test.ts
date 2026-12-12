import { describe, expect, it } from "vitest";
import { benchmarkEntries } from "../../../../scripts/bench-report.mjs";

describe("benchmarkEntries()", () => {
  it("reads the bench --outputJson shape the dictation browser sampler posts", () => {
    expect(
      benchmarkEntries({
        files: [
          {
            groups: [
              {
                fullName: "dictation-interpreter.bench.ts > dictation interpreter (en)",
                benchmarks: [
                  { name: "interpret: worst-case line", mean: 0.1, p99: 0.2, sampleCount: 100 },
                ],
              },
            ],
          },
        ],
      })
    ).toEqual([
      {
        groupName: "dictation-interpreter.bench.ts > dictation interpreter (en)",
        name: "interpret: worst-case line",
        displayName: "dictation interpreter (en) > interpret: worst-case line",
        mean: 0.1,
        p99: 0.2,
        samples: 100,
      },
    ]);
  });

  it("reads the Vitest 5 json reporter shape", () => {
    expect(
      benchmarkEntries({
        testResults: [
          {
            assertionResults: [
              {
                benchmarks: [
                  {
                    name: "Library Search (desktop) > indexed query: rare word",
                    tasks: [
                      {
                        name: "indexed query: rare word",
                        latency: { mean: 2.5, p99: 5, samplesCount: 42 },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      })
    ).toEqual([
      {
        groupName: "Library Search (desktop) > indexed query: rare word",
        name: "indexed query: rare word",
        displayName: "Library Search (desktop) > indexed query: rare word",
        mean: 2.5,
        p99: 5,
        samples: 42,
      },
    ]);
  });

  it("returns no entries for an empty report", () => {
    expect(benchmarkEntries({})).toEqual([]);
    expect(benchmarkEntries({ files: [] })).toEqual([]);
  });
});
