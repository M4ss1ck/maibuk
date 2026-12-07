import { describe, expect, it } from "vitest";
import { addPoint, closesAt, finish, type PenDraft } from "@/features/covers/editor/pen";

const draft = (...entries: readonly [number, number][]): PenDraft => {
  const [first, ...rest] = entries;
  if (first === undefined) return { points: [], curves: [] };
  return {
    points: entries.map(([x, y]) => [x, y]),
    curves: rest.map(() => false),
  };
};

describe("Pen draft", () => {
  it("starts with one point and no segment flags", () => {
    expect(addPoint(null, [10, 20], false)).toEqual({ points: [[10, 20]], curves: [] });
  });

  it("appends each point with the curve flag of the segment leading into it", () => {
    const first = addPoint(null, [0, 0], false);
    const second = addPoint(first, [10, 0], true);
    expect(addPoint(second, [10, 10], false)).toEqual({
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      curves: [true, false],
    });
    expect(first.curves).toEqual([]);
  });

  it("closes only on the first point of a draft with three points or more", () => {
    const two = draft([0, 0], [10, 0]);
    expect(closesAt(two, [0, 0], 2)).toBe(false);
    const three = addPoint(addPoint(two, [10, 10], false), [0, 0], false);
    expect(closesAt(three, [1, 1], 2)).toBe(true);
    expect(closesAt(three, [3, 0], 2)).toBe(false);
    expect(closesAt(null, [0, 0], 2)).toBe(false);
  });

  it("drops a draft with fewer than two points", () => {
    expect(finish(null, false)).toBeNull();
    expect(finish(draft([0, 0]), false)).toBeNull();
    expect(finish(draft([0, 0]), true)).toBeNull();
  });

  it("keeps one curve flag per segment, plus a straight closing segment", () => {
    const points = draft([0, 0], [10, 0], [10, 10]);
    points.curves[0] = true;
    expect(finish(points, false)).toEqual({
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      curves: [true, false],
      closed: false,
    });
    expect(finish(points, true)).toEqual({
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      curves: [true, false, false],
      closed: true,
    });
  });

  it("returns its own points and flags, not the draft's arrays", () => {
    const points = draft([0, 0], [10, 0]);
    const done = finish(points, false);
    expect(done?.points).not.toBe(points.points);
    expect(done?.curves).not.toBe(points.curves);
  });
});
