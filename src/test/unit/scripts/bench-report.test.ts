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

  it("keeps the task name in the display name when one benchmark holds several tasks", () => {
    const entries = benchmarkEntries({
      testResults: [
        {
          assertionResults: [
            {
              benchmarks: [
                {
                  name: "compare parsers",
                  tasks: [
                    { name: "lib1", latency: { mean: 1, p99: 2, samplesCount: 10 } },
                    { name: "lib2", latency: { mean: 3, p99: 4, samplesCount: 20 } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(entries.map((entry) => entry.displayName)).toEqual([
      "compare parsers > lib1",
      "compare parsers > lib2",
    ]);
  });

  it("skips entries whose timing fields are missing instead of pushing undefined", () => {
    expect(
      benchmarkEntries({
        files: [
          {
            groups: [
              {
                fullName: "x.bench.ts > group",
                benchmarks: [
                  { name: "broken", mean: 1, p99: 2, sampleCount: 3 },
                  {
                    name: "missing p99",
                    mean: 1,
                    p99: undefined as unknown as number,
                    sampleCount: 3,
                  },
                ],
              },
            ],
          },
        ],
        testResults: [
          {
            assertionResults: [
              {
                benchmarks: [
                  {
                    name: "group > broken latency",
                    tasks: [
                      {
                        name: "broken latency",
                        latency: { mean: 1, p99: 2 } as unknown as {
                          mean: number;
                          p99: number;
                          samplesCount: number;
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }).map((entry) => entry.name)
    ).toEqual(["broken"]);
  });

  it("returns no entries for an empty report", () => {
    expect(benchmarkEntries({})).toEqual([]);
    expect(benchmarkEntries({ files: [] })).toEqual([]);
  });
});
