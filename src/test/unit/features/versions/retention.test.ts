import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  RETENTION_RECENT_MAX,
  retainVersions,
  type RetentionCandidate,
} from "@/features/versions/retention";

const DAY = 24 * 60 * 60;

const NOW = 20373 * DAY + 12 * 60 * 60;

const AUTOMATIC_TRIGGERS = ["auto-idle", "close", "pre-sync"];

const triggerArb = fc.constantFrom(
  "auto-idle",
  "close",
  "pre-sync",
  "manual",
  "pre-restore",
  "plugin"
);

const offsetArb = fc.oneof(
  fc.integer({ min: 0, max: 3 * DAY }),
  fc.integer({ min: 0, max: 120 * DAY })
);

function candidatesArb(now: number, prefix: string): fc.Arbitrary<RetentionCandidate[]> {
  return fc
    .uniqueArray(
      fc.record({
        id: fc.uuid(),
        triggerType: triggerArb,
        offset: offsetArb,
      }),
      { selector: (c) => c.id, maxLength: 60 }
    )
    .map((rows) =>
      rows.map((r) => ({
        id: `${prefix}-${r.id}`,
        triggerType: r.triggerType,
        createdAt: now - r.offset,
      }))
    );
}

function isAutomatic(c: RetentionCandidate): boolean {
  return AUTOMATIC_TRIGGERS.includes(c.triggerType);
}

describe("retainVersions", () => {
  it("always keeps exempt triggers, even 1000 days old", () => {
    const old = NOW - 1000 * DAY;
    const candidates: RetentionCandidate[] = [
      { id: "manual-1", triggerType: "manual", createdAt: old },
      { id: "restore-1", triggerType: "pre-restore", createdAt: old },
      { id: "plugin-1", triggerType: "plugin", createdAt: old },
      { id: "unknown-1", triggerType: "something-new", createdAt: old },
    ];

    expect(retainVersions(candidates, NOW)).toEqual(
      new Set(["manual-1", "restore-1", "plugin-1", "unknown-1"])
    );
  });

  it("keeps the 10 newest of 15 auto-idle Versions in the last hour", () => {
    const candidates: RetentionCandidate[] = Array.from({ length: 15 }, (_, i) => ({
      id: `h${i}`,
      triggerType: "auto-idle",
      createdAt: NOW - 60 - i * 200,
    }));

    expect(retainVersions(candidates, NOW)).toEqual(
      new Set(["h0", "h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8", "h9"])
    );
  });

  it("ranks a Version stamped five days ahead after every real one, so it takes no slot a real Version wants", () => {
    const recent: RetentionCandidate[] = Array.from({ length: 10 }, (_, i) => ({
      id: `h${i}`,
      triggerType: "auto-idle",
      createdAt: NOW - 60 - i * 200,
    }));
    const candidates: RetentionCandidate[] = [
      { id: "future", triggerType: "auto-idle", createdAt: NOW + 5 * DAY },
      ...recent,
    ];

    const kept = retainVersions(candidates, NOW);

    expect(kept).toEqual(new Set(recent.map((c) => c.id)));
  });

  it("keeps a Version stamped ahead of the clock as taken now when no real Version wants its slot", () => {
    const candidates: RetentionCandidate[] = [
      { id: "future", triggerType: "auto-idle", createdAt: NOW + 5 * DAY },
      { id: "old", triggerType: "auto-idle", createdAt: NOW - 3 * DAY },
    ];

    expect(retainVersions(candidates, NOW)).toEqual(new Set(["future", "old"]));
  });

  it("never lets a Version stamped ahead of the clock claim a future bin", () => {
    const candidates: RetentionCandidate[] = [
      { id: "future", triggerType: "close", createdAt: NOW + 5 * DAY },
      ...Array.from({ length: RETENTION_RECENT_MAX }, (_, i) => ({
        id: `r${i}`,
        triggerType: "close",
        createdAt: NOW - 60 - i,
      })),
    ];

    expect(retainVersions(candidates, NOW).has("future")).toBe(false);
  });

  it("keeps one close Version per day for 30 days by the daily and weekly bins", () => {
    const candidates: RetentionCandidate[] = Array.from({ length: 30 }, (_, k) => ({
      id: `d${k}`,
      triggerType: "close",
      createdAt: (20373 - k) * DAY + 12 * 60 * 60,
    }));

    const expected = new Set<string>();
    for (let k = 0; k <= 13; k++) expected.add(`d${k}`);
    expected.add("d18");
    expected.add("d25");

    expect(retainVersions(candidates, NOW)).toEqual(expected);
  });

  it("drops automatic Versions older than the 8 week bins, keeps the oldest bin edge", () => {
    const candidates: RetentionCandidate[] = [
      { id: "edge-dropped", triggerType: "close", createdAt: 20320 * DAY + 43200 },
      { id: "edge-kept", triggerType: "close", createdAt: 20321 * DAY + 43200 },
      { id: "ancient", triggerType: "auto-idle", createdAt: NOW - 1000 * DAY },
    ];

    expect(retainVersions(candidates, NOW)).toEqual(new Set(["edge-kept"]));
  });

  it("is independent of input order", async () => {
    await fc.assert(
      fc.property(
        candidatesArb(NOW, "p").chain((cands) =>
          fc
            .shuffledSubarray(cands, {
              minLength: cands.length,
              maxLength: cands.length,
            })
            .map((shuffled) => ({ cands, shuffled }))
        ),
        ({ cands, shuffled }) => {
          expect(retainVersions(shuffled, NOW)).toEqual(retainVersions(cands, NOW));
        }
      ),
      { numRuns: 300 }
    );
  });

  it("is monotone under time: a Version kept later was kept earlier", async () => {
    await fc.assert(
      fc.property(
        fc
          .tuple(
            fc.integer({ min: 1_700_000_000, max: 1_800_000_000 }),
            fc.integer({ min: 0, max: 30 * DAY })
          )
          .chain(([now, delta]) =>
            candidatesArb(now, "t").map((cands) => ({
              cands,
              now,
              later: now + delta,
            }))
          ),
        ({ cands, now, later }) => {
          const keptNow = retainVersions(cands, now);
          const keptLater = retainVersions(cands, later);
          for (const c of cands) {
            if (isAutomatic(c) && keptLater.has(c.id)) {
              expect(keptNow.has(c.id)).toBe(true);
            }
          }
        }
      ),
      { numRuns: 300 }
    );
  });

  it("is monotone under time on a busy day, as Versions age out of the recent window", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000, max: 1_800_000_000 }),
        fc.array(fc.integer({ min: 0, max: 3 * DAY }), { minLength: 11, maxLength: 40 }),
        fc.integer({ min: 0, max: 20 * DAY }),
        (now, ages, delta) => {
          const cands = ages.map((age, index) => ({
            id: `busy-${index}`,
            triggerType: "auto-idle",
            createdAt: now - age,
          }));
          const keptNow = retainVersions(cands, now);
          const keptLater = retainVersions(cands, now + delta);
          for (const c of cands) {
            if (keptLater.has(c.id)) expect(keptNow.has(c.id)).toBe(true);
          }
        }
      ),
      { numRuns: 500 }
    );
  });

  it("stays monotone under time for every real Version when another is stamped ahead of the clock", async () => {
    await fc.assert(
      fc.property(
        fc
          .tuple(
            fc.integer({ min: 1_700_000_000, max: 1_800_000_000 }),
            fc.integer({ min: 0, max: 30 * DAY }),
            fc.integer({ min: 1, max: 5 * DAY })
          )
          .chain(([now, delta, ahead]) =>
            candidatesArb(now, "f").map((cands) => ({
              cands: [
                ...cands,
                { id: "f-ahead", triggerType: "auto-idle", createdAt: now + ahead },
              ],
              now,
              later: now + delta,
            }))
          ),
        ({ cands, now, later }) => {
          const keptNow = retainVersions(cands, now);
          const keptLater = retainVersions(cands, later);
          for (const c of cands) {
            if (isAutomatic(c) && c.createdAt <= now && keptLater.has(c.id)) {
              expect(keptNow.has(c.id)).toBe(true);
            }
          }
        }
      ),
      { numRuns: 300 }
    );
  });

  it("is monotone under additions: a kept Version stays kept without the additions", async () => {
    await fc.assert(
      fc.property(candidatesArb(NOW, "a"), candidatesArb(NOW, "b"), (a, b) => {
        const keptUnion = retainVersions([...a, ...b], NOW);
        const keptA = retainVersions(a, NOW);
        for (const c of a) {
          if (isAutomatic(c) && keptUnion.has(c.id)) {
            expect(keptA.has(c.id)).toBe(true);
          }
        }
      }),
      { numRuns: 300 }
    );
  });

  it("converges: two devices with the same union, reordered and duplicated, agree", async () => {
    await fc.assert(
      fc.property(
        candidatesArb(NOW, "c").chain((union) =>
          fc.tuple(
            fc.shuffledSubarray([...union, ...union], {
              minLength: 2 * union.length,
              maxLength: 2 * union.length,
            }),
            fc.shuffledSubarray([...union, ...union], {
              minLength: 2 * union.length,
              maxLength: 2 * union.length,
            }),
            fc.constant(union)
          )
        ),
        ([deviceA, deviceB, union]) => {
          const resultA = retainVersions(deviceA, NOW);
          const resultB = retainVersions(deviceB, NOW);
          expect(resultA).toEqual(resultB);
          expect(resultA).toEqual(retainVersions(union, NOW));
        }
      ),
      { numRuns: 300 }
    );
  });
});
