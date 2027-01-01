import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decideSyncAction, type SyncDecisionInput } from "@/features/sync/sync-decision";

function input(overrides: Partial<SyncDecisionInput>): SyncDecisionInput {
  return {
    localChecksum: "local",
    remoteChecksum: "remote",
    base: null,
    direction: "bidirectional",
    localUpdatedAt: 100,
    remoteUpdatedAt: 100,
    ...overrides,
  };
}

describe("decideSyncAction()", () => {
  it("reports in-sync when both sides are identical, whatever the direction or base", () => {
    for (const direction of ["bidirectional", "push", "pull"] as const) {
      expect(
        decideSyncAction(
          input({
            localChecksum: "same",
            remoteChecksum: "same",
            direction,
            base: { localChecksum: "x", remoteChecksum: "y" },
          })
        )
      ).toBe("in-sync");
    }
  });

  it("honours an explicit one-way direction", () => {
    const base = { localChecksum: "local", remoteChecksum: "old-remote" };
    expect(decideSyncAction(input({ direction: "push", base }))).toBe("push");
    expect(decideSyncAction(input({ direction: "pull", base }))).toBe("pull");
  });

  describe("with a base", () => {
    it("pulls when only the remote changed, even if the local timestamp is newer", () => {
      expect(
        decideSyncAction(
          input({
            base: { localChecksum: "local", remoteChecksum: "old-remote" },
            localUpdatedAt: 9999,
            remoteUpdatedAt: 1,
          })
        )
      ).toBe("pull");
    });

    it("pushes when only the local copy changed, even if the remote timestamp is newer", () => {
      expect(
        decideSyncAction(
          input({
            base: { localChecksum: "old-local", remoteChecksum: "remote" },
            localUpdatedAt: 1,
            remoteUpdatedAt: 9999,
          })
        )
      ).toBe("push");
    });

    it("reports a conflict when both sides changed", () => {
      expect(
        decideSyncAction(
          input({ base: { localChecksum: "old-local", remoteChecksum: "old-remote" } })
        )
      ).toBe("conflict");
    });

    it("reports unchanged when neither side moved but their bytes differ after a pull, because local re-serialization need not byte-match the pushed blob", () => {
      expect(
        decideSyncAction(input({ base: { localChecksum: "local", remoteChecksum: "remote" } }))
      ).toBe("unchanged");
    });
  });

  describe("without a base (legacy rules)", () => {
    it("pushes a strictly newer local copy", () => {
      expect(decideSyncAction(input({ localUpdatedAt: 200, remoteUpdatedAt: 100 }))).toBe("push");
    });

    it("asks when the remote is newer or equally new", () => {
      expect(decideSyncAction(input({ localUpdatedAt: 100, remoteUpdatedAt: 200 }))).toBe(
        "conflict"
      );
      expect(decideSyncAction(input({ localUpdatedAt: 100, remoteUpdatedAt: 100 }))).toBe(
        "conflict"
      );
    });
  });
});

describe("decideSyncAction() properties", () => {
  const checksumArb = fc.constantFrom("a", "b", "c", "d");
  const baseArb = fc.record({ localChecksum: checksumArb, remoteChecksum: checksumArb });
  const timeArb = fc.oneof(fc.integer({ min: 0, max: 3 }), fc.nat());
  const inputArb = fc.record({
    localChecksum: checksumArb,
    remoteChecksum: checksumArb,
    base: fc.option(baseArb),
    direction: fc.constantFrom("bidirectional" as const, "push" as const, "pull" as const),
    localUpdatedAt: timeArb,
    remoteUpdatedAt: timeArb,
  });

  it("is in-sync whenever the checksums are equal", async () => {
    await fc.assert(
      fc.property(inputArb, (generated) => {
        expect(decideSyncAction({ ...generated, remoteChecksum: generated.localChecksum })).toBe(
          "in-sync"
        );
      })
    );
  });

  it("is a conflict whenever both sides changed since the base, whatever the timestamps", async () => {
    const bothChangedArb = fc
      .record({ generated: inputArb, base: baseArb })
      .filter(
        ({ generated, base }) =>
          generated.localChecksum !== generated.remoteChecksum &&
          generated.localChecksum !== base.localChecksum &&
          generated.remoteChecksum !== base.remoteChecksum
      );
    await fc.assert(
      fc.property(bothChangedArb, ({ generated, base }) => {
        expect(decideSyncAction({ ...generated, base, direction: "bidirectional" })).toBe(
          "conflict"
        );
      })
    );
  });

  it("swaps push and pull when local and remote swap, given a base", async () => {
    await fc.assert(
      fc.property(inputArb, baseArb, (generated, base) => {
        const decision = decideSyncAction({ ...generated, base, direction: "bidirectional" });
        const swapped = decideSyncAction({
          direction: "bidirectional",
          localChecksum: generated.remoteChecksum,
          remoteChecksum: generated.localChecksum,
          base: { localChecksum: base.remoteChecksum, remoteChecksum: base.localChecksum },
          localUpdatedAt: generated.remoteUpdatedAt,
          remoteUpdatedAt: generated.localUpdatedAt,
        });
        const mirror = { push: "pull", pull: "push" } as const;
        expect(swapped).toBe(
          decision === "push" || decision === "pull" ? mirror[decision] : decision
        );
      })
    );
  });

  it("never pushes over a remote that is as new or newer without a base", async () => {
    await fc.assert(
      fc.property(inputArb, fc.nat({ max: 3 }), (generated, lead) => {
        expect(
          decideSyncAction({
            ...generated,
            base: null,
            direction: "bidirectional",
            remoteUpdatedAt: generated.localUpdatedAt + lead,
          })
        ).not.toBe("push");
      })
    );
  });
});
