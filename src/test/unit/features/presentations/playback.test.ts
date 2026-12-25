import { describe, expect, it } from "vitest";
import {
  advance,
  formatElapsed,
  retreat,
  slideStart,
  type Position,
} from "@/features/presentations/playback";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { slideNames } from "./support";

const first = createSlide("titleBody", "paper", "16:9", slideNames, { body: "a\nb" });
first.builds = [{ layerId: first.scene.layers[1].id, effect: "appear", byItem: true }];
const doc = createPresentationDoc("paper", "16:9", [
  first,
  createSlide("blank", "paper", "16:9", slideNames),
]);

function walk(from: Position, move: typeof advance, times: number) {
  const seen = [from];
  for (let i = 0; i < times; i++) seen.push(move(doc, seen[seen.length - 1]));
  return seen.map(({ index, step }) => [index, step]);
}

describe("playback", () => {
  it("steps through each Build before the next Slide and stops at the end", () => {
    expect(walk({ index: 0, step: 0 }, advance, 5)).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
  });

  it("goes back into a Slide with everything already revealed", () => {
    expect(walk({ index: 1, step: 0 }, retreat, 4)).toEqual([
      [1, 0],
      [0, 2],
      [0, 1],
      [0, 0],
      [0, 0],
    ]);
  });

  it("clamps the starting Slide", () => {
    expect(slideStart(doc, 99)).toEqual({ index: 1, step: 0 });
    expect(slideStart(doc, -3)).toEqual({ index: 0, step: 0 });
  });

  it("formats the timer", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(65_400)).toBe("01:05");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
  });
});
