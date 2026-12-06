import { describe, expect, it } from "vitest";
import { snapAxis, snapBox } from "@/lib/snap";

describe("snapAxis", () => {
  it("returns the delta to the nearest target within threshold", () => {
    // a position at 98, target line at 100, threshold 8 -> delta +2
    const r = snapAxis([98], [100, 500], 8);
    expect(r).not.toBeNull();
    expect(r!.delta).toBe(2);
    expect(r!.line).toBe(100);
  });

  it("returns null when no target is within threshold", () => {
    expect(snapAxis([50], [100, 500], 8)).toBeNull();
  });

  it("picks the closest across multiple positions and targets", () => {
    // positions: left=10, center=60, right=110; targets: 100
    // closest is right(110)->100 delta -10, or center(60)->100 delta 40; left far.
    const r = snapAxis([10, 60, 110], [100], 12);
    expect(r!.line).toBe(100);
    expect(r!.delta).toBe(-10);
  });
});

describe("snapBox", () => {
  it("snaps edge to edge on one axis", () => {
    const result = snapBox(
      { x: 95, y: 10, width: 50, height: 20 },
      [{ x: 100, y: 40, width: 200, height: 100 }],
      { thresholdPx: 8, zoom: 1 }
    );
    expect(result).toEqual({ dx: 5, dy: 0, guideX: 100, guideY: null });
  });

  it("snaps center to center", () => {
    const result = snapBox(
      { x: 87, y: 0, width: 20, height: 20 },
      [{ x: 80, y: 40, width: 40, height: 40 }],
      { thresholdPx: 8, zoom: 1 }
    );
    expect(result).toEqual({ dx: 3, dy: 0, guideX: 100, guideY: null });
  });

  it("picks the closest match across targets", () => {
    const result = snapBox(
      { x: 90, y: 0, width: 20, height: 20 },
      [
        { x: 95, y: 40, width: 20, height: 20 },
        { x: 106, y: 40, width: 20, height: 20 },
      ],
      { thresholdPx: 8, zoom: 1 }
    );
    expect(result).toEqual({ dx: -4, dy: 0, guideX: 106, guideY: null });
  });

  it("does not snap beyond the threshold", () => {
    const result = snapBox(
      { x: 0, y: 0, width: 20, height: 20 },
      [{ x: 100, y: 100, width: 20, height: 20 }],
      { thresholdPx: 8, zoom: 1 }
    );
    expect(result).toEqual({ dx: 0, dy: 0, guideX: null, guideY: null });
  });

  it("scales the threshold in flow units with zoom", () => {
    const moving = { x: 94, y: 0, width: 40, height: 20 };
    const targets = [{ x: 100, y: 60, width: 40, height: 20 }];
    expect(snapBox(moving, targets, { thresholdPx: 8, zoom: 2 })).toEqual({
      dx: 0,
      dy: 0,
      guideX: null,
      guideY: null,
    });
    expect(snapBox(moving, targets, { thresholdPx: 8, zoom: 0.5 })).toEqual({
      dx: 6,
      dy: 0,
      guideX: 100,
      guideY: null,
    });
  });

  it("ignores a start match when edgesX is limited to end", () => {
    const moving = { x: 100, y: 0, width: 40, height: 20 };
    const targets = [{ x: 104, y: 40, width: 2, height: 20 }];
    expect(snapBox(moving, targets, { thresholdPx: 8, zoom: 1 })).toEqual({
      dx: 4,
      dy: 0,
      guideX: 104,
      guideY: null,
    });
    expect(snapBox(moving, targets, { thresholdPx: 8, zoom: 1, edgesX: ["end"] })).toEqual({
      dx: 0,
      dy: 0,
      guideX: null,
      guideY: null,
    });
  });

  it("returns zeros and nulls for empty targets", () => {
    expect(
      snapBox({ x: 10, y: 20, width: 30, height: 40 }, [], {
        thresholdPx: 8,
        zoom: 1,
      })
    ).toEqual({ dx: 0, dy: 0, guideX: null, guideY: null });
  });
});
