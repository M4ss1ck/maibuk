import { describe, expect, it } from "vitest";
import { letterCells } from "@/features/presentations/effects/letters";

const cellsOf = (picture: string[]) =>
  letterCells((x, y) => (picture[y][x] === "#" ? 255 : 0), picture[0].length, picture.length).map(
    ({ left, top, right, bottom }) => [
      left * picture[0].length,
      top * picture.length,
      right * picture[0].length,
      bottom * picture.length,
    ]
  );

describe("Letters of a text for the Typewriter Effect", () => {
  it("reads each line from left to right, one line after the other", () => {
    expect(
      cellsOf(["##.##...", "##.##...", "##.##...", "........", "##......", "##......", "##......"])
    ).toEqual([
      [0, 0, 2, 3],
      [3, 0, 5, 3],
      [0, 4, 2, 7],
    ]);
  });

  it("keeps an accent with its letter", () => {
    expect(cellsOf(["#...", "....", "##..", "##..", "##..", "##.."])).toEqual([[0, 0, 2, 6]]);
  });

  it("splits joined letters so they do not all appear at once", () => {
    expect(cellsOf(["########", "########", "########", "########"])).toHaveLength(3);
  });

  it("finds nothing in an empty picture", () => {
    expect(cellsOf(["....", "...."])).toEqual([]);
  });
});
