/**
 * The Cover Map bridge: doc px in and out, with the copied Map modules doing
 * the face work in page millimetres. Every test goes through the exported
 * bridge, so the conversion, layer order, and identity rules are all exercised.
 */

import { describe, expect, it } from "vitest";
import {
  coverFillFaces,
  coverShapeFromDrag,
  eraseCoverLines,
  pourCoverFill,
  reconcileCoverFills,
  smoothCoverStroke,
} from "@/features/covers/editor/map-bridge";
import type {
  CoverFill,
  CoverLayerBase,
  CoverLine,
  CoverPicture,
  CoverSceneV2,
} from "@/features/covers/scene/v2";

function base(overrides: Partial<CoverLayerBase> = {}): CoverLayerBase {
  return {
    id: "layer",
    name: "Layer",
    opacity: 1,
    locked: false,
    hidden: false,
    ...overrides,
  };
}

function line(
  id: string,
  points: [number, number][],
  overrides: Partial<CoverLine> = {}
): CoverLine {
  return {
    ...base({ id, name: id }),
    kind: "line",
    points,
    closed: false,
    curves: points.map(() => false),
    stroke: { color: "#000000", width: 2 },
    ...overrides,
  };
}

function square(id: string, x0: number, y0: number, size: number): CoverLine {
  return line(
    id,
    [
      [x0, y0],
      [x0 + size, y0],
      [x0 + size, y0 + size],
      [x0, y0 + size],
    ],
    { closed: true }
  );
}

function fill(id: string, anchor: [number, number], color: string): CoverFill {
  return { ...base({ id, name: id }), kind: "fill", anchor, color };
}

function picture(id: string): CoverPicture {
  return {
    ...base({ id, name: id }),
    kind: "picture",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    image: "img",
  };
}

function scene(dpi: number, layers: CoverSceneV2["layers"]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: { width: 1200, height: 1800, dpi, bleed: 0, safeMargin: 0 },
    background: { type: "solid", color: "#ffffff" },
    images: { img: "data:image/png;base64,AAA" },
    layers,
  };
}

function makeIds(): () => string {
  let count = 0;
  return () => `new-${++count}`;
}

function fillsOf(result: CoverSceneV2): CoverFill[] {
  return result.layers.filter((layer): layer is CoverFill => layer.kind === "fill");
}

function linesOf(result: CoverSceneV2): CoverLine[] {
  return result.layers.filter((layer): layer is CoverLine => layer.kind === "line");
}

function near(actual: number, expected: number, tolerance = 5): void {
  expect(Math.abs(actual - expected)).toBeLessThan(tolerance);
}

function hasPoint(ring: [number, number][], x: number, y: number): boolean {
  return ring.some(([px, py]) => Math.abs(px - x) < 0.2 && Math.abs(py - y) < 0.2);
}

describe("pourCoverFill()", () => {
  for (const dpi of [300, 72]) {
    it(`pours one Fill into a closed square at ${dpi} dpi`, () => {
      const before = scene(dpi, [square("ring", 0, 0, 120)]);
      const poured = pourCoverFill(before, [60, 60], "#ff0000", makeIds());

      const fills = fillsOf(poured);
      expect(fills).toHaveLength(1);
      expect(fills[0].id).toBe("new-1");
      expect(fills[0].name).toBe("Fill");
      expect(fills[0].color).toBe("#ff0000");
      expect(fills[0].opacity).toBe(1);
      expect(fills[0].locked).toBe(false);
      expect(fills[0].hidden).toBe(false);
      near(fills[0].anchor[0], 60);
      near(fills[0].anchor[1], 60);
      expect(poured.layers.map((layer) => layer.id)).toEqual(["new-1", "ring"]);
      expect(poured).not.toBe(before);
    });
  }

  it("recolours a Fill already in the face and does nothing outside every face", () => {
    const poured = pourCoverFill(
      scene(300, [square("ring", 0, 0, 120)]),
      [60, 60],
      "#ff0000",
      makeIds()
    );
    const recoloured = pourCoverFill(poured, [60, 60], "#0000ff", makeIds());

    expect(fillsOf(recoloured)).toHaveLength(1);
    expect(fillsOf(recoloured)[0].id).toBe("new-1");
    expect(fillsOf(recoloured)[0].color).toBe("#0000ff");
    expect(pourCoverFill(recoloured, [60, 60], "#0000ff", makeIds())).toBe(recoloured);
    expect(pourCoverFill(recoloured, [400, 400], "#00ff00", makeIds())).toBe(recoloured);
  });

  it("puts a new Fill just below the lowest line and leaves other layers in place", () => {
    const pictureLayer = picture("pic");
    const before = scene(300, [
      pictureLayer,
      square("top", 0, 0, 100),
      square("bottom", 0, 200, 100),
    ]);
    const ids = makeIds();
    const poured = pourCoverFill(before, [50, 250], "#123456", ids);

    expect(poured.layers.map((layer) => layer.id)).toEqual(["pic", "new-1", "top", "bottom"]);
    expect(poured.layers[0]).toBe(pictureLayer);
    const second = pourCoverFill(poured, [50, 50], "#abcdef", ids);
    expect(second.layers.map((layer) => layer.id)).toEqual([
      "pic",
      "new-1",
      "new-2",
      "top",
      "bottom",
    ]);
    const recoloured = pourCoverFill(second, [50, 250], "#ffffff", ids);
    expect(recoloured.layers.map((layer) => layer.id)).toEqual(second.layers.map((l) => l.id));
    expect(fillsOf(recoloured)[0].color).toBe("#ffffff");
    expect(fillsOf(recoloured)[1].color).toBe("#abcdef");
  });
});

describe("reconcileCoverFills()", () => {
  it("returns edited itself when nothing moved", () => {
    const before = scene(300, [square("ring", 0, 0, 120), fill("f", [60, 60], "#ff0000")]);
    const edited = scene(300, [square("ring", 0, 0, 120), fill("f", [60, 60], "#ff0000")]);
    expect(reconcileCoverFills(before, edited)).toBe(edited);
  });

  for (const dpi of [300, 72]) {
    it(`carries a Fill with a square moved by an offset in px at ${dpi} dpi`, () => {
      const carried = fill("f", [60, 60], "#ff0000");
      carried.opacity = 0.5;
      const before = scene(dpi, [square("ring", 0, 0, 120), carried]);
      const edited = scene(dpi, [square("ring", 200, 0, 120), fill("f", [60, 60], "#ff0000")]);

      const reconciled = reconcileCoverFills(before, edited, [200, 0]);
      const fills = fillsOf(reconciled);
      expect(fills).toHaveLength(1);
      near(fills[0].anchor[0], 260);
      near(fills[0].anchor[1], 60);
      expect(fills[0].opacity).toBe(0.5);
      // Without the move, the old anchor lies outside the moved square.
      expect(fillsOf(reconcileCoverFills(before, edited))).toHaveLength(0);
    });
  }
});

describe("eraseCoverLines()", () => {
  it("cuts an open line into two, keeping the first id and naming the second", () => {
    const before = scene(300, [
      line("cut", [
        [0, 50],
        [200, 50],
      ]),
    ]);
    const erased = eraseCoverLines(before, [[100, 50]], 5, makeIds());
    const lines = linesOf(erased);

    expect(lines.map((item) => item.id)).toEqual(["cut", "new-1"]);
    expect(lines.every((item) => item.closed === false)).toBe(true);
    near(lines[0].points[0][0], 0);
    near(lines[0].points[1][0], 95);
    near(lines[1].points[0][0], 105);
    near(lines[1].points[1][0], 200);
    expect(lines.every((item) => item.shape === undefined)).toBe(true);
  });

  it("opens a shape line and records convertedFrom, dropping its Fill", () => {
    const before = scene(300, [
      line(
        "shape-line",
        [
          [50, 50],
          [150, 50],
          [150, 150],
          [50, 150],
        ],
        {
          closed: true,
          shape: {
            kind: "rectangle",
            cx: 100,
            cy: 100,
            width: 100,
            height: 100,
            rotation: 0,
            sides: 4,
            cornerRadius: 0,
          },
        }
      ),
      fill("f", [100, 100], "#ff0000"),
    ]);
    const erased = eraseCoverLines(before, [[100, 50]], 20, makeIds());
    const lines = linesOf(erased);

    expect(lines).toHaveLength(1);
    expect(lines[0].id).toBe("shape-line");
    expect(lines[0].closed).toBe(false);
    expect(lines[0].shape).toBeUndefined();
    expect(lines[0].convertedFrom).toBe("rectangle");
    expect(fillsOf(erased)).toHaveLength(0);
  });

  it("leaves locked and hidden lines untouched", () => {
    const locked = line(
      "locked",
      [
        [0, 90],
        [200, 90],
      ],
      { locked: true }
    );
    const hidden = line(
      "hidden",
      [
        [0, 10],
        [200, 10],
      ],
      { hidden: true }
    );
    const before = scene(300, [
      locked,
      hidden,
      line("open", [
        [0, 50],
        [200, 50],
      ]),
    ]);
    const erased = eraseCoverLines(before, [[100, 50]], 5, makeIds());

    expect(erased.layers[0]).toBe(locked);
    expect(erased.layers[1]).toBe(hidden);
    expect(linesOf(erased).map((item) => item.id)).toEqual(["locked", "hidden", "open", "new-1"]);
  });
});

describe("coverFillFaces()", () => {
  for (const dpi of [300, 72]) {
    it(`returns the ring face in doc px at ${dpi} dpi`, () => {
      const before = scene(dpi, [
        square("outer", 0, 0, 300),
        square("inner", 100, 100, 100),
        fill("f", [50, 50], "#ff0000"),
      ]);
      const faces = coverFillFaces(before);

      expect([...faces.keys()]).toEqual(["f"]);
      const face = faces.get("f");
      expect(face).toBeDefined();
      expect(hasPoint(face?.outer ?? [], 0, 0)).toBe(true);
      expect(hasPoint(face?.outer ?? [], 300, 300)).toBe(true);
      expect(face?.holes).toHaveLength(1);
      expect(hasPoint(face?.holes[0] ?? [], 100, 100)).toBe(true);
      near(face?.area ?? 0, 300 * 300 - 100 * 100, 100);
    });
  }

  it("omits Fills whose anchors lie outside every face", () => {
    const before = scene(300, [square("ring", 0, 0, 100), fill("out", [300, 300], "#ff0000")]);
    expect(coverFillFaces(before).size).toBe(0);
  });
});

describe("smoothCoverStroke()", () => {
  it("returns no points for a click and drops near-duplicate points", () => {
    expect(smoothCoverStroke([[100, 100]], 300)).toEqual([]);
    // 0.05mm is 0.59px at 300 dpi; 0.1px is the same spot to the hand.
    const result = smoothCoverStroke(
      [
        [100, 100],
        [100.1, 100],
        [140, 100],
        [140, 120],
      ],
      300
    );
    expect(result).toHaveLength(3);
    near(result[0][0], 100, 0.001);
    near(result[1][0], 140, 0.001);
    near(result[2][1], 120, 0.001);
  });

  for (const dpi of [300, 72]) {
    it(`simplifies by 0.5mm, not by pixels, at ${dpi} dpi`, () => {
      const mm = (x: number, y: number): [number, number] => [(x * dpi) / 25.4, (y * dpi) / 25.4];
      const straight = [
        [0, 0],
        [10, 0],
        [20, 0.1],
        [30, 0],
        [40, 0],
      ].map(([x, y]) => mm(x, y));
      const straightResult = smoothCoverStroke(straight, dpi);
      expect(straightResult).toHaveLength(2);
      near(straightResult[0][0], 0, 0.001);
      near(straightResult[1][0], mm(40, 0)[0], 0.001);

      const bent = [
        [0, 0],
        [20, 2],
        [40, 0],
      ].map(([x, y]) => mm(x, y));
      const bentResult = smoothCoverStroke(bent, dpi);
      expect(bentResult).toHaveLength(3);
      near(bentResult[1][1], mm(0, 2)[1], 0.001);
    });
  }
});

describe("coverShapeFromDrag()", () => {
  it("turns doc-px corners into a Shape in doc px", () => {
    const shape = coverShapeFromDrag("rectangle", [100, 200], [240, 260], false, 300);
    expect(shape?.kind).toBe("rectangle");
    expect(shape?.cx).toBeCloseTo(170);
    expect(shape?.cy).toBeCloseTo(230);
    expect(shape?.width).toBeCloseTo(140);
    expect(shape?.height).toBeCloseTo(60);
    expect(shape?.rotation).toBe(0);
    expect(shape?.sides).toBe(6);
    expect(shape?.cornerRadius).toBe(0);
  });

  it("squares on Shift and refuses a drag under 1mm on either side", () => {
    const squared = coverShapeFromDrag("polygon", [100, 100], [240, 160], true, 300);
    expect(squared?.width).toBeCloseTo(140);
    expect(squared?.height).toBeCloseTo(140);
    expect(squared?.kind).toBe("polygon");
    expect(coverShapeFromDrag("rectangle", [0, 0], [10, 10], false, 300)).toBeNull();
    expect(coverShapeFromDrag("ellipse", [0, 0], [10, 10], false, 72)).not.toBeNull();
  });
});
