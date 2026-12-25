import { describe, expect, it, vi } from "vitest";
import {
  type DesignAction,
  createDesignEditor,
  fromTransformBox,
  layerBounds,
  newCoverLabel,
  snapMove,
  toTransformBox,
} from "@/features/design/editor/design-editor";
import { shapeOutline } from "@/features/design/editor/geometry";
import { HISTORY_LIMIT } from "@/features/design/editor/history";
import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/covers/scene/migrate-v2";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import type {
  DesignBackground,
  DesignBox,
  DesignFill,
  DesignLabel,
  DesignLayer,
  DesignLine,
  DesignLineShape,
  DesignPicture,
  DesignScene,
  DesignShape,
} from "@/features/design/scene/model";
import { MIN_LABEL_WIDTH } from "@/lib/label-layout";

const DOC: DesignDoc = { width: 1000, height: 1600, dpi: 300, bleed: 0, safeMargin: 100 };
const IMAGES: Record<string, string> = { "img-1": "data:image/png;base64,AAAA" };

function sceneOf(...layers: DesignLayer[]): DesignScene {
  return {
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: { ...IMAGES },
    layers,
  };
}

function label(over: Partial<DesignLabel> = {}): DesignLabel {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: 100,
    y: 200,
    width: 120,
    height: 40,
    rotation: 0,
    text: "Title",
    font: "Arial",
    size: 32,
    weight: "normal",
    italic: false,
    align: "left",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "fixed",
    bend: 0,
    fill: { type: "solid", color: "#000000" },
    ...over,
  };
}

function picture(over: Partial<DesignPicture> = {}): DesignPicture {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "picture",
    x: 100,
    y: 200,
    width: 120,
    height: 40,
    rotation: 0,
    image: "img-1",
    ...over,
  };
}

function shape(over: Partial<DesignShape> = {}): DesignShape {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "shape",
    x: 100,
    y: 200,
    width: 120,
    height: 40,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 0,
    fill: { type: "solid", color: "#000000" },
    ...over,
  };
}

function line(over: Partial<DesignLine> = {}): DesignLine {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "line",
    points: [
      [100, 200],
      [220, 200],
      [220, 240],
    ],
    closed: false,
    curves: [false, false, false],
    stroke: { color: "#000000", width: 2 },
    ...over,
  };
}

function baseFill(over: Partial<DesignFill> = {}): DesignFill {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "fill",
    anchor: [100, 200],
    color: "#ff0000",
    ...over,
  };
}

function square(id: string, x: number, y: number, size: number): DesignLine {
  return line({
    id,
    name: id,
    points: [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
    ],
    closed: true,
    curves: [false, false, false, false],
  });
}

function shaped(over: Partial<DesignLineShape> = {}): DesignLine {
  const shape: DesignLineShape = {
    kind: "rectangle",
    cx: 300,
    cy: 400,
    width: 200,
    height: 100,
    rotation: 0,
    sides: 6,
    cornerRadius: 0,
    ...over,
  };
  const outline = shapeOutline(shape);
  return line({
    id: "shape-line",
    name: "Shape",
    shape,
    points: outline.points.map(([x, y]) => [x, y] as [number, number]),
    curves: [...outline.curves],
    closed: true,
  });
}

function fillsOf(scene: DesignScene): DesignFill[] {
  return scene.layers.filter((layer): layer is DesignFill => layer.kind === "fill");
}

const KINDS = ["label", "picture", "shape", "line"] as const;

function layerOf(kind: (typeof KINDS)[number], over: Partial<DesignLayer> = {}): DesignLayer {
  if (kind === "label") return label(over as Partial<DesignLabel>);
  if (kind === "picture") return picture(over as Partial<DesignPicture>);
  if (kind === "shape") return shape(over as Partial<DesignShape>);
  return line(over as Partial<DesignLine>);
}

const box: DesignBox = { x: 300, y: 400, width: 200, height: 80, rotation: 0 };

describe("layerBounds()", () => {
  it("uses the unrotated box when the turn is a whole circle", () => {
    expect(layerBounds(label({ x: 10, y: 20, width: 100, height: 50, rotation: 360 }))).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    });
  });

  it("takes the axis-aligned corners of a rotated box", () => {
    const bounds = layerBounds(shape({ x: 100, y: 200, width: 200, height: 100, rotation: 90 }));
    expect(bounds.x).toBeCloseTo(150);
    expect(bounds.y).toBeCloseTo(150);
    expect(bounds.width).toBeCloseTo(100);
    expect(bounds.height).toBeCloseTo(200);
  });

  it("takes the extremes of a line's points", () => {
    expect(
      layerBounds(
        line({
          points: [
            [30, 80],
            [-10, 20],
            [50, 60],
          ],
        })
      )
    ).toEqual({ x: -10, y: 20, width: 60, height: 60 });
  });

  it("uses a measured label height when one is given", () => {
    expect(layerBounds(label({ x: 10, y: 20, height: 40 }), () => 90)).toEqual({
      x: 10,
      y: 20,
      width: 120,
      height: 90,
    });
  });

  it("has no bounds for a fill layer, the way a line without points has none", () => {
    const empty: DesignFill = {
      ...baseFill(),
    };
    expect(layerBounds(empty)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(layerBounds(line({ points: [] }))).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe("transform box conversion", () => {
  it("converts a top-left box to a centre-based TransformBox and back", () => {
    const original: DesignBox = { x: 25, y: 50, width: 200, height: 100, rotation: 30 };
    expect(toTransformBox(original)).toEqual({
      x: 125,
      y: 100,
      width: 200,
      height: 100,
      rotation: 30,
    });
    expect(fromTransformBox(toTransformBox(original))).toEqual(original);
  });
});

describe("moveBy", () => {
  it.each(KINDS)("moves a %s by dx and dy", (kind) => {
    const editor = createDesignEditor(sceneOf(layerOf(kind, { id: "a" })));
    editor.dispatch({ type: "moveBy", id: "a", dx: 15, dy: -25 });
    const layer = editor.scene.layers[0];
    if (layer.kind === "line") {
      expect(layer.points).toEqual([
        [115, 175],
        [235, 175],
        [235, 215],
      ]);
    } else if (layer.kind !== "fill") {
      expect([layer.x, layer.y]).toEqual([115, 175]);
    }
  });

  it.each(["rectangle", "ellipse", "polygon"] as const)(
    "moves a %s's handle box with its outline",
    (kind) => {
      const editor = createDesignEditor(sceneOf(shaped({ kind })));
      editor.dispatch({ type: "moveBy", id: "shape-line", dx: 15, dy: -25 });
      const layer = editor.scene.layers[0] as DesignLine;
      expect(layer.shape).toMatchObject({ kind, cx: 315, cy: 375 });
      const outline = shapeOutline(layer.shape!);
      expect(layer.points).toHaveLength(outline.points.length);
      outline.points.forEach(([x, y], index) => {
        expect(layer.points[index][0]).toBeCloseTo(x, 6);
        expect(layer.points[index][1]).toBeCloseTo(y, 6);
      });
    }
  );
});

describe("setBox", () => {
  it.each(KINDS.slice(0, 3))("resizes and turns a %s", (kind) => {
    const editor = createDesignEditor(sceneOf(layerOf(kind)));
    editor.dispatch({
      type: "setBox",
      id: "a",
      box: { x: 300, y: 400, width: 200, height: 80, rotation: 45 },
    });
    const layer = editor.scene.layers[0];
    expect(layer).toMatchObject({ x: 300, y: 400, width: 200, height: 80, rotation: 45 });
  });

  it("scales and moves a line's points from its bounds into the box", () => {
    const editor = createDesignEditor(
      sceneOf(
        line({
          points: [
            [0, 0],
            [100, 0],
            [100, 50],
            [0, 50],
          ],
        })
      )
    );
    editor.dispatch({ type: "setBox", id: "a", box });
    expect(editor.scene.layers[0]).toMatchObject({
      kind: "line",
      points: [
        [300, 400],
        [500, 400],
        [500, 480],
        [300, 480],
      ],
    });
  });
});

describe("turnBy", () => {
  it("leaves a locked Layer unturned and adds no history", () => {
    const editor = createDesignEditor(sceneOf(layerOf("shape", { locked: true })));
    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "turnBy", degrees: 15 });
    expect(editor.scene.layers[0]).toMatchObject({ rotation: 0 });
    expect(editor.canUndo).toBe(false);
  });

  it.each(KINDS.slice(0, 3))("turns the selected %s about its centre", (kind) => {
    const editor = createDesignEditor(sceneOf(layerOf(kind)));
    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "turnBy", degrees: 45 });
    expect(editor.scene.layers[0]).toMatchObject({
      x: 100,
      y: 200,
      width: 120,
      height: 40,
      rotation: 45,
    });
    editor.dispatch({ type: "turnBy", degrees: -90 });
    expect((editor.scene.layers[0] as DesignShape).rotation).toBe(315);
  });

  it("leaves a selected line alone", () => {
    const editor = createDesignEditor(sceneOf(line()));
    editor.dispatch({ type: "select", id: "a" });
    const before = editor.scene;
    editor.dispatch({ type: "turnBy", degrees: 45 });
    expect(editor.scene).toBe(before);
  });
});

describe("locked layers", () => {
  it.each(KINDS)("ignore moveBy and setBox on a locked %s", (kind) => {
    const editor = createDesignEditor(sceneOf(layerOf(kind, { locked: true })));
    const before = editor.scene;
    editor.dispatch({ type: "moveBy", id: "a", dx: 10, dy: 10 });
    editor.dispatch({ type: "setBox", id: "a", box });
    expect(editor.scene).toBe(before);
    expect(editor.canUndo).toBe(false);
    expect(editor.dirty).toBe(false);
  });

  it("ignores setOpacity but still allows renaming and toggles", () => {
    const editor = createDesignEditor(sceneOf(label({ locked: true })));
    editor.dispatch({ type: "setOpacity", id: "a", opacity: 0.5 });
    expect(editor.scene.layers[0].opacity).toBe(1);
    editor.dispatch({ type: "rename", id: "a", name: "Locked" });
    editor.dispatch({ type: "toggleLocked", id: "a" });
    expect(editor.scene.layers[0]).toMatchObject({ name: "Locked", locked: false });
  });
});

describe("layer flags", () => {
  it("renames and clamps opacity", () => {
    const editor = createDesignEditor(sceneOf(label()));
    editor.dispatch({ type: "rename", id: "a", name: "New name" });
    expect(editor.scene.layers[0].name).toBe("New name");
    editor.dispatch({ type: "setOpacity", id: "a", opacity: -4 });
    expect(editor.scene.layers[0].opacity).toBe(0);
    editor.dispatch({ type: "setOpacity", id: "a", opacity: 12 });
    expect(editor.scene.layers[0].opacity).toBe(1);
    editor.dispatch({ type: "setOpacity", id: "a", opacity: 0.4 });
    expect(editor.scene.layers[0].opacity).toBe(0.4);
  });

  it("toggles hidden and locked", () => {
    const editor = createDesignEditor(sceneOf(label()));
    editor.dispatch({ type: "toggleHidden", id: "a" });
    editor.dispatch({ type: "toggleLocked", id: "a" });
    expect(editor.scene.layers[0]).toMatchObject({ hidden: true, locked: true });
    editor.dispatch({ type: "toggleHidden", id: "a" });
    expect(editor.scene.layers[0].hidden).toBe(false);
  });
});

describe("selection", () => {
  it("keeps one selected layer at a time", () => {
    const editor = createDesignEditor(sceneOf(label(), label({ id: "b" })));
    editor.dispatch({ type: "select", id: "a" });
    expect(editor.selectedId).toBe("a");
    editor.dispatch({ type: "select", id: "b" });
    expect(editor.selectedId).toBe("b");
    editor.dispatch({ type: "select", id: null });
    expect(editor.selectedId).toBeNull();
    expect(editor.getSnapshot().scene).toBe(editor.scene);
  });

  it("selects null for an unknown or hidden layer, without history", () => {
    const editor = createDesignEditor(sceneOf(label({ hidden: true })));
    editor.dispatch({ type: "select", id: "a" });
    expect(editor.selectedId).toBeNull();
    editor.dispatch({ type: "select", id: "missing" });
    expect(editor.selectedId).toBeNull();
    expect(editor.canUndo).toBe(false);
    expect(editor.dirty).toBe(false);
  });

  it("clears selection when the selected layer is hidden or removed", () => {
    const editor = createDesignEditor(sceneOf(label(), label({ id: "b" })));
    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "toggleHidden", id: "a" });
    expect(editor.selectedId).toBeNull();
    editor.dispatch({ type: "select", id: "b" });
    editor.dispatch({ type: "remove", id: "b" });
    expect(editor.selectedId).toBeNull();
    expect(editor.scene.layers).toHaveLength(1);
  });

  it("keeps selection through undo/redo only while the layer exists", () => {
    const editor = createDesignEditor(sceneOf(label(), label({ id: "b" })));
    editor.dispatch({ type: "select", id: "b" });
    editor.dispatch({ type: "moveBy", id: "b", dx: 5, dy: 0 });
    editor.dispatch({ type: "undo" });
    expect(editor.selectedId).toBe("b");
    editor.dispatch({ type: "redo" });
    expect(editor.selectedId).toBe("b");
    editor.dispatch({ type: "remove", id: "b" });
    expect(editor.selectedId).toBeNull();
    editor.dispatch({ type: "undo" });
    expect(editor.selectedId).toBeNull();
  });
});

describe("duplicate", () => {
  it.each(KINDS)("copies a %s above the source, offset and selected", (kind) => {
    const editor = createDesignEditor(sceneOf(layerOf(kind)));
    editor.dispatch({ type: "duplicate", id: "a" });
    const [source, copy] = editor.scene.layers;
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe(source.name);
    if (copy.kind === "line" && source.kind === "line") {
      expect(copy.points).toEqual(source.points.map(([x, y]) => [x + 20, y + 20]));
    } else if (
      copy.kind !== "line" &&
      source.kind !== "line" &&
      copy.kind !== "fill" &&
      source.kind !== "fill"
    ) {
      expect([copy.x, copy.y]).toEqual([source.x + 20, source.y + 20]);
    }
    expect(editor.selectedId).toBe(copy.id);
    editor.dispatch({ type: "undo" });
    expect(editor.scene.layers).toEqual([source]);
  });

  it("reuses the same image id when a picture is duplicated", () => {
    const editor = createDesignEditor(sceneOf(picture()));
    editor.dispatch({ type: "duplicate", id: "a" });
    const [source, copy] = editor.scene.layers;
    expect(copy.kind).toBe("picture");
    expect(source.kind).toBe("picture");
    if (copy.kind !== "picture" || source.kind !== "picture") return;
    expect(copy.image).toBe(source.image);
    expect(copy.x).toBe(source.x + 20);
    expect(Object.keys(editor.scene.images)).toEqual([source.image]);
  });

  it("is a no-op for an unknown id", () => {
    const editor = createDesignEditor(sceneOf(label()));
    const before = editor.scene;
    editor.dispatch({ type: "duplicate", id: "missing" });
    expect(editor.scene).toBe(before);
  });
});

describe("paint order", () => {
  it("moves a layer one step up and down", () => {
    const editor = createDesignEditor(
      sceneOf(label({ id: "a" }), label({ id: "b" }), label({ id: "c" }))
    );
    editor.dispatch({ type: "moveUp", id: "b" });
    expect(editor.scene.layers.map((l) => l.id)).toEqual(["a", "c", "b"]);
    editor.dispatch({ type: "moveDown", id: "c" });
    expect(editor.scene.layers.map((l) => l.id)).toEqual(["c", "a", "b"]);
  });

  it("does nothing at the ends or for an unknown id", () => {
    const editor = createDesignEditor(sceneOf(label({ id: "a" }), label({ id: "b" })));
    const before = editor.scene;
    editor.dispatch({ type: "moveUp", id: "b" });
    editor.dispatch({ type: "moveDown", id: "a" });
    editor.dispatch({ type: "moveUp", id: "missing" });
    expect(editor.scene).toBe(before);
    expect(editor.canUndo).toBe(false);
    expect(editor.dirty).toBe(false);
  });
});

describe("align", () => {
  it.each([
    ["left", { x: 0, y: 200 }],
    ["hcenter", { x: 440, y: 200 }],
    ["right", { x: 880, y: 200 }],
    ["top", { x: 100, y: 0 }],
    ["vcenter", { x: 100, y: 780 }],
    ["bottom", { x: 100, y: 1560 }],
  ] as const)("aligns to the %s page edge", (edge, expected) => {
    const editor = createDesignEditor(sceneOf(shape()));
    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "align", edge });
    expect(editor.scene.layers[0]).toMatchObject({ ...expected, rotation: 0 });
  });

  it("aligns a rotated layer by its axis-aligned bounds", () => {
    const rotated = shape({ x: 100, y: 200, width: 200, height: 100, rotation: 90 });
    for (const edge of ["left", "hcenter", "right", "top", "vcenter", "bottom"] as const) {
      const editor = createDesignEditor(sceneOf(rotated));
      editor.dispatch({ type: "select", id: "a" });
      editor.dispatch({ type: "align", edge });
      const bounds = layerBounds(editor.scene.layers[0]);
      if (edge === "left") expect(bounds.x).toBeCloseTo(0);
      if (edge === "hcenter") expect(bounds.x + bounds.width / 2).toBeCloseTo(500);
      if (edge === "right") expect(bounds.x + bounds.width).toBeCloseTo(1000);
      if (edge === "top") expect(bounds.y).toBeCloseTo(0);
      if (edge === "vcenter") expect(bounds.y + bounds.height / 2).toBeCloseTo(800);
      if (edge === "bottom") expect(bounds.y + bounds.height).toBeCloseTo(1600);
    }
  });

  it("aligns a line using its points' bounds", () => {
    const editor = createDesignEditor(sceneOf(line()));
    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "align", edge: "right" });
    expect(layerBounds(editor.scene.layers[0]).x + layerBounds(editor.scene.layers[0]).width).toBe(
      1000
    );
  });
});

describe("snapMove()", () => {
  it("snaps to the page edge", () => {
    const editor = createDesignEditor(sceneOf(shape({ x: 2, y: 700, width: 100, height: 50 })));
    const result = snapMove(
      editor.scene,
      "a",
      { x: 2, y: 700, width: 100, height: 50, rotation: 0 },
      1
    );
    expect(result).toEqual({
      box: { x: 0, y: 700, width: 100, height: 50, rotation: 0 },
      guideX: 0,
      guideY: null,
    });
  });

  it("snaps to the page centre lines", () => {
    const scene = sceneOf(shape({ x: 446, y: 700, width: 100, height: 50 }));
    const result = snapMove(scene, "a", { x: 446, y: 700, width: 100, height: 50, rotation: 0 }, 1);
    expect(result.box.x).toBe(450);
    expect(result.guideX).toBe(500);
    expect(result.guideY).toBeNull();
  });

  it("snaps to the safe-margin box", () => {
    const scene = sceneOf(shape({ x: 102, y: 700, width: 100, height: 50 }));
    const result = snapMove(scene, "a", { x: 102, y: 700, width: 100, height: 50, rotation: 0 }, 1);
    expect(result.box.x).toBe(100);
    expect(result.guideX).toBe(100);
  });

  it("snaps to another visible layer's bounds", () => {
    const scene = sceneOf(
      shape({ x: 702, y: 700, width: 100, height: 50 }),
      shape({ id: "target", x: 700, y: 1100, width: 100, height: 50 })
    );
    const result = snapMove(scene, "a", { x: 702, y: 700, width: 100, height: 50, rotation: 0 }, 1);
    expect(result.box.x).toBe(700);
    expect(result.guideX).toBe(700);
  });

  it("ignores hidden layers as snap targets", () => {
    const scene = sceneOf(
      shape({ x: 702, y: 700, width: 100, height: 50 }),
      shape({ id: "target", x: 700, y: 1100, width: 100, height: 50, hidden: true })
    );
    const result = snapMove(scene, "a", { x: 702, y: 700, width: 100, height: 50, rotation: 0 }, 1);
    expect(result.box.x).toBe(702);
    expect(result.guideX).toBeNull();
  });

  it("does not snap beyond the threshold, scaled by zoom", () => {
    const scene = sceneOf(shape({ x: 10, y: 700, width: 100, height: 50 }));
    const proposed: DesignBox = { x: 10, y: 700, width: 100, height: 50, rotation: 0 };
    expect(snapMove(scene, "a", proposed, 1).box.x).toBe(10);
    expect(snapMove(scene, "a", proposed, 1).guideX).toBeNull();
    expect(snapMove(scene, "a", { ...proposed, x: 4 }, 2).guideX).toBeNull();
    expect(snapMove(scene, "a", { ...proposed, x: 2 }, 2).guideX).toBe(0);
    expect(snapMove(scene, "a", proposed, 1, { thresholdPx: 12 }).box.x).toBe(0);
  });

  it("snaps the moving layer's rotated bounds and shifts the box by the same delta", () => {
    const scene = sceneOf(shape({ x: 77, y: 700, width: 100, height: 50, rotation: 90 }));
    const result = snapMove(scene, "a", { x: 77, y: 700, width: 100, height: 50, rotation: 90 }, 1);
    expect(result.guideX).toBe(100);
    expect(result.box.x).toBe(75);
    expect(result.box.rotation).toBe(90);
  });

  it("returns the proposed box for an unknown layer", () => {
    const proposed: DesignBox = { x: 0, y: 0, width: 10, height: 10, rotation: 0 };
    expect(snapMove(sceneOf(), "missing", proposed, 1)).toEqual({
      box: proposed,
      guideX: null,
      guideY: null,
    });
  });
});

describe("add and update", () => {
  it("places a fresh label centred at the click and types, fixes width, scales and bends it", () => {
    const editor = createDesignEditor(sceneOf());
    const fresh = newCoverLabel([500, 800], DOC);
    expect(fresh).toMatchObject({
      kind: "label",
      text: "",
      sizing: "auto",
      bend: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      font: "Georgia",
      size: 40,
      align: "center",
      fill: { type: "solid", color: "#ffffff" },
    });
    expect(fresh.lineHeight).toBeCloseTo(1.2 * FABRIC_LINE_HEIGHT_FACTOR);
    expect(fresh.height).toBe(fresh.size * fresh.lineHeight);
    expect(fresh.x + fresh.width / 2).toBe(500);
    expect(fresh.y + fresh.height / 2).toBe(800);

    const initial = editor.scene;
    editor.dispatch({ type: "add", layer: fresh });
    expect(editor.scene.layers).toEqual([fresh]);
    expect(editor.selectedId).toBe(fresh.id);
    const added = editor.scene;
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
    editor.dispatch({ type: "redo" });
    expect(editor.scene).toBe(added);

    const beforeTyping = editor.scene;
    editor.dispatch({ type: "update", id: fresh.id, patch: { text: "Hello" } });
    expect((editor.scene.layers[0] as DesignLabel).text).toBe("Hello");
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(beforeTyping);

    const beforeWidth = editor.scene;
    editor.dispatch({ type: "update", id: fresh.id, patch: { width: 240 } });
    expect(editor.scene.layers[0]).toMatchObject({ width: 240, sizing: "fixed" });
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(beforeWidth);

    editor.dispatch({ type: "update", id: fresh.id, patch: { size: 32.126 } });
    expect((editor.scene.layers[0] as DesignLabel).size).toBe(32.13);
    editor.dispatch({ type: "update", id: fresh.id, patch: { size: 0 } });
    expect((editor.scene.layers[0] as DesignLabel).size).toBe(1);
    editor.dispatch({ type: "update", id: fresh.id, patch: { width: -5 } });
    expect(editor.scene.layers[0]).toMatchObject({ width: MIN_LABEL_WIDTH, sizing: "fixed" });

    const beforeBend = editor.scene;
    editor.dispatch({ type: "update", id: fresh.id, patch: { bend: 12 } });
    expect((editor.scene.layers[0] as DesignLabel).bend).toBe(12);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(beforeBend);
  });

  it("commits nothing for a no-change patch or a locked layer", () => {
    const editor = createDesignEditor(sceneOf(label({ id: "locked", locked: true })));
    const before = editor.getSnapshot();
    editor.dispatch({ type: "update", id: "locked", patch: { name: "A" } });
    editor.dispatch({ type: "update", id: "locked", patch: { text: "Nope" } });
    expect(editor.getSnapshot()).toBe(before);

    const unlocked = createDesignEditor(sceneOf(label()));
    const unchanged = unlocked.getSnapshot();
    unlocked.dispatch({ type: "update", id: "a", patch: { name: "A" } });
    expect(unlocked.getSnapshot()).toBe(unchanged);
  });
});

describe("addPicture", () => {
  it("fits inside the Cover, pools one src once, and takes a box transform", () => {
    const src = "data:image/png;base64,NEW";
    const editor = createDesignEditor(sceneOf());
    const initial = editor.scene;
    editor.dispatch({ type: "addPicture", src, width: 2000, height: 1000 });
    const picture = editor.scene.layers[0] as DesignPicture;
    expect(picture).toMatchObject({
      kind: "picture",
      width: 1000,
      height: 500,
      x: 0,
      y: 550,
      rotation: 0,
    });
    expect(editor.scene.images[picture.image]).toBe(src);
    expect(editor.selectedId).toBe(picture.id);
    const added = editor.scene;
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
    editor.dispatch({ type: "redo" });
    expect(editor.scene).toBe(added);

    editor.dispatch({ type: "addPicture", src, width: 2000, height: 1000 });
    expect(Object.keys(editor.scene.images)).toHaveLength(2);
    expect((editor.scene.layers[0] as DesignPicture).image).toBe(picture.image);

    editor.dispatch({
      type: "addPicture",
      src: "data:image/png;base64,SMALL",
      width: 100,
      height: 50,
    });
    const small = editor.scene.layers[editor.scene.layers.length - 1] as DesignPicture;
    expect([small.width, small.height, small.x, small.y]).toEqual([100, 50, 450, 775]);

    const beforeBox = editor.scene;
    editor.dispatch({
      type: "setBox",
      id: editor.selectedId as string,
      box: { x: 100, y: 200, width: 200, height: 100, rotation: 30 },
    });
    expect(editor.scene.layers.find((layer) => layer.id === editor.selectedId)).toMatchObject({
      x: 100,
      y: 200,
      width: 200,
      height: 100,
      rotation: 30,
    });
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(beforeBox);
  });
});

describe("add a line", () => {
  it("appends a pencil line on top, selected, as one step", () => {
    const editor = createDesignEditor(sceneOf(label()));
    const pen = line({
      id: "pen",
      name: "Pencil",
      points: [
        [10, 20],
        [30, 40],
        [50, 20],
      ],
      curves: [true, false],
    });
    const initial = editor.scene;
    editor.dispatch({ type: "add", layer: pen });
    expect(editor.scene.layers[1]).toBe(pen);
    expect(editor.selectedId).toBe("pen");
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });

  it("appends a shape line and recomputes its outline on a cornerRadius or sides update", () => {
    const editor = createDesignEditor(sceneOf());
    const initial = editor.scene;
    editor.dispatch({ type: "add", layer: shaped() });
    expect(editor.selectedId).toBe("shape-line");
    const added = editor.scene;
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
    editor.dispatch({ type: "redo" });
    expect(editor.scene).toBe(added);

    const base = (editor.scene.layers[0] as DesignLine).shape as DesignLineShape;
    const beforeRadius = editor.scene;
    editor.dispatch({
      type: "update",
      id: "shape-line",
      patch: { shape: { cornerRadius: 20 } },
    });
    const rounded = (editor.scene.layers[0] as DesignLine).shape as DesignLineShape;
    expect(rounded).toEqual({ ...base, cornerRadius: 20 });
    expect((editor.scene.layers[0] as DesignLine).points).toEqual(shapeOutline(rounded).points);
    expect((editor.scene.layers[0] as DesignLine).curves).toEqual(shapeOutline(rounded).curves);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(beforeRadius);

    editor.dispatch({
      type: "update",
      id: "shape-line",
      patch: { shape: { kind: "polygon", sides: 5, cornerRadius: 0 } },
    });
    const polygon = (editor.scene.layers[0] as DesignLine).shape as DesignLineShape;
    expect(polygon.kind).toBe("polygon");
    expect((editor.scene.layers[0] as DesignLine).points).toEqual(shapeOutline(polygon).points);

    editor.dispatch({ type: "update", id: "shape-line", patch: { shape: { sides: 30 } } });
    const wide = (editor.scene.layers[0] as DesignLine).shape as DesignLineShape;
    expect(wide.sides).toBe(12);
    expect((editor.scene.layers[0] as DesignLine).points).toHaveLength(12);
    editor.dispatch({ type: "update", id: "shape-line", patch: { shape: { sides: 1 } } });
    expect((editor.scene.layers[0] as DesignLine).shape?.sides).toBe(3);
    expect((editor.scene.layers[0] as DesignLine).points).toHaveLength(3);
    editor.dispatch({
      type: "update",
      id: "shape-line",
      patch: { shape: { cornerRadius: 9999 } },
    });
    expect((editor.scene.layers[0] as DesignLine).shape?.cornerRadius).toBe(50);
  });
});

describe("background", () => {
  it("sets a background as one step", () => {
    const editor = createDesignEditor(sceneOf());
    const background: DesignBackground = {
      type: "linear-gradient",
      angle: 45,
      stops: [
        { offset: 0, color: "#000000" },
        { offset: 1, color: "#ffffff" },
      ],
    };
    const initial = editor.scene;
    editor.dispatch({ type: "setBackground", background });
    expect(editor.scene.background).toBe(background);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });

  it("pools a background image and keeps existing filters", () => {
    const filters = { brightness: 1.2, contrast: 0.9, saturation: 1, blur: 2 };
    const background: DesignBackground = {
      type: "image",
      image: "img-1",
      fit: "contain",
      opacity: 0.5,
      filters,
    };
    const editor = createDesignEditor({ ...sceneOf(), background });
    const initial = editor.scene;
    const src = "data:image/png;base64,BG";
    editor.dispatch({ type: "setBackgroundImage", src });
    const set = editor.scene.background;
    expect(set).toMatchObject({ type: "image", fit: "cover", opacity: 1, filters });
    expect(set.type === "image" && editor.scene.images[set.image]).toBe(src);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);

    editor.dispatch({ type: "setBackgroundImage", src });
    const again = editor.scene.background;
    expect(again.type === "image" && editor.scene.images[again.image]).toBe(src);
    expect(Object.keys(editor.scene.images)).toHaveLength(2);
  });
});

describe("Map tools", () => {
  it("cuts a line with erase and restores it on undo", () => {
    const editor = createDesignEditor(
      sceneOf(
        line({
          id: "open",
          points: [
            [0, 50],
            [200, 50],
          ],
        })
      )
    );
    const initial = editor.scene;
    editor.dispatch({ type: "erase", path: [[100, 50]], radius: 5 });
    const pieces = editor.scene.layers as DesignLine[];
    expect(pieces.map((piece) => piece.id)).toEqual(["open", expect.any(String)]);
    expect(pieces[0].points[1][0]).toBeCloseTo(95);
    expect(pieces[1].points[0][0]).toBeCloseTo(105);
    expect(pieces.every((piece) => piece.closed === false)).toBe(true);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });

  it("pours a Fill, recolours it on a second pour, and keeps selection alone", () => {
    const editor = createDesignEditor(sceneOf(square("ring", 0, 0, 120)));
    editor.dispatch({ type: "select", id: "ring" });
    const initial = editor.scene;
    editor.dispatch({ type: "pour", point: [60, 60], color: "#ff0000" });
    const poured = editor.scene;
    expect(fillsOf(poured)).toHaveLength(1);
    expect(fillsOf(poured)[0].color).toBe("#ff0000");
    expect(editor.selectedId).toBe("ring");

    editor.dispatch({ type: "pour", point: [60, 60], color: "#0000ff" });
    expect(fillsOf(editor.scene)).toHaveLength(1);
    expect(fillsOf(editor.scene)[0].color).toBe("#0000ff");
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(poured);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });

  it("carries a Fill when a closed line moves by moveBy", () => {
    const fill = baseFill({ id: "f", anchor: [60, 60] });
    const editor = createDesignEditor(sceneOf(square("ring", 0, 0, 120), fill));
    const initial = editor.scene;
    editor.dispatch({ type: "moveBy", id: "ring", dx: 200, dy: 0 });
    expect((editor.scene.layers[0] as DesignLine).points[0]).toEqual([200, 0]);
    expect(fillsOf(editor.scene)[0].anchor[0]).toBeCloseTo(260, 0);
    expect(fillsOf(editor.scene)[0].anchor[1]).toBeCloseTo(60, 0);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });

  it("reconciles Fills when a line is updated or removed", () => {
    const editor = createDesignEditor(
      sceneOf(
        shaped({ cx: 60, cy: 60, width: 120, height: 120 }),
        baseFill({ id: "f", anchor: [60, 60] })
      )
    );
    const initial = editor.scene;
    editor.dispatch({
      type: "update",
      id: "shape-line",
      patch: { shape: { cx: 260 } },
    });
    expect(fillsOf(editor.scene)).toHaveLength(0);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);

    editor.dispatch({ type: "remove", id: "shape-line" });
    expect(fillsOf(editor.scene)).toHaveLength(0);
    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
  });
});

const committingActions: { name: string; action: DesignAction; selected?: string }[] = [
  { name: "setBox", action: { type: "setBox", id: "a", box } },
  { name: "moveBy", action: { type: "moveBy", id: "a", dx: 10, dy: 20 } },
  { name: "nudge", action: { type: "nudge", dx: 10, dy: 20 }, selected: "a" },
  { name: "turnBy", action: { type: "turnBy", degrees: 30 }, selected: "a" },
  { name: "setOpacity", action: { type: "setOpacity", id: "a", opacity: 0.25 } },
  { name: "rename", action: { type: "rename", id: "a", name: "Renamed" } },
  { name: "toggleHidden", action: { type: "toggleHidden", id: "b" } },
  { name: "toggleLocked", action: { type: "toggleLocked", id: "a" } },
  { name: "remove", action: { type: "remove", id: "b" } },
  { name: "duplicate", action: { type: "duplicate", id: "a" } },
  { name: "moveUp", action: { type: "moveUp", id: "a" } },
  { name: "moveDown", action: { type: "moveDown", id: "b" } },
  { name: "align", action: { type: "align", edge: "left" }, selected: "a" },
  { name: "add", action: { type: "add", layer: label({ id: "new" }) } },
  { name: "update", action: { type: "update", id: "a", patch: { name: "Renamed" } } },
  {
    name: "addPicture",
    action: { type: "addPicture", src: "data:image/png;base64,ADD", width: 100, height: 100 },
  },
  {
    name: "setBackground",
    action: { type: "setBackground", background: { type: "solid", color: "#000000" } },
  },
  {
    name: "setBackgroundImage",
    action: { type: "setBackgroundImage", src: "data:image/png;base64,BG" },
  },
  { name: "replace", action: { type: "replace", scene: sceneOf(label({ id: "z" })) } },
];

describe("undo and redo", () => {
  it.each(committingActions)("commits one step for $name", ({ action, selected }) => {
    const editor = createDesignEditor(sceneOf(shape({ id: "a" }), shape({ id: "b", x: 200 })));
    if (selected) editor.dispatch({ type: "select", id: selected });
    const initial = editor.scene;
    expect(editor.canUndo).toBe(false);

    editor.dispatch(action);
    const changed = editor.scene;
    expect(changed).not.toBe(initial);
    expect(editor.canUndo).toBe(true);
    expect(editor.canRedo).toBe(false);
    expect(editor.dirty).toBe(true);

    editor.dispatch({ type: "undo" });
    expect(editor.scene).toBe(initial);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(true);

    editor.dispatch({ type: "redo" });
    expect(editor.scene).toBe(changed);
    expect(editor.canUndo).toBe(true);
    expect(editor.canRedo).toBe(false);
  });

  it("drops the redo branch on a new edit", () => {
    const editor = createDesignEditor(sceneOf(label()));
    editor.dispatch({ type: "moveBy", id: "a", dx: 10, dy: 0 });
    editor.dispatch({ type: "undo" });
    expect(editor.canRedo).toBe(true);
    editor.dispatch({ type: "moveBy", id: "a", dx: 0, dy: 5 });
    expect(editor.canRedo).toBe(false);
  });

  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    const editor = createDesignEditor(sceneOf(label()));
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) {
      editor.dispatch({ type: "moveBy", id: "a", dx: 1, dy: 0 });
    }
    expect((editor.scene.layers[0] as DesignLabel).x).toBe(100 + HISTORY_LIMIT + 20);
    for (let i = 0; i < HISTORY_LIMIT; i++) editor.dispatch({ type: "undo" });
    expect((editor.scene.layers[0] as DesignLabel).x).toBe(120);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(true);
    editor.dispatch({ type: "redo" });
    expect((editor.scene.layers[0] as DesignLabel).x).toBe(121);
  });

  it("ignores undo and redo when there is nothing to restore", () => {
    const editor = createDesignEditor(sceneOf(label()));
    const before = editor.getSnapshot();
    editor.dispatch({ type: "undo" });
    editor.dispatch({ type: "redo" });
    expect(editor.getSnapshot()).toBe(before);
  });
});

describe("no-op actions", () => {
  it.each([
    [
      "an identical box",
      { type: "setBox", id: "a", box: { x: 100, y: 200, width: 120, height: 40, rotation: 0 } },
    ],
    ["a zero move", { type: "moveBy", id: "a", dx: 0, dy: 0 }],
    ["an unchanged opacity", { type: "setOpacity", id: "a", opacity: 1 }],
    ["an unchanged name", { type: "rename", id: "a", name: "A" }],
    ["a full turn", { type: "turnBy", degrees: 360 }],
    ["an unchanged update", { type: "update", id: "a", patch: { name: "A" } }],
    ["an unknown remove", { type: "remove", id: "missing" }],
  ] as const)("commit nothing for %s", (_description, action) => {
    const editor = createDesignEditor(sceneOf(label()));
    editor.dispatch({ type: "select", id: "a" });
    const before = editor.getSnapshot();
    editor.dispatch(action as DesignAction);
    expect(editor.getSnapshot()).toBe(before);
  });

  it("commits nothing when replacing a scene with the same reference", () => {
    const scene = sceneOf(label());
    const editor = createDesignEditor(scene);
    const before = editor.getSnapshot();
    editor.dispatch({ type: "replace", scene });
    expect(editor.getSnapshot()).toBe(before);
  });
});

describe("preview and dirty state", () => {
  it("shows a live frame without touching history or dirty", () => {
    const editor = createDesignEditor(sceneOf(label()));
    const initial = editor.scene;
    const frame = sceneOf(label({ x: 999 }));
    editor.preview(frame);
    expect(editor.getSnapshot().scene).toBe(frame);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(false);
    expect(editor.dirty).toBe(false);
    editor.preview(null);
    expect(editor.scene).toBe(initial);
  });

  it("drops the frame when an action commits and undoes the committed scene", () => {
    const editor = createDesignEditor(sceneOf(label()));
    editor.preview(sceneOf(label({ x: 999 })));
    editor.dispatch({ type: "moveBy", id: "a", dx: 1, dy: 0 });
    expect((editor.scene.layers[0] as DesignLabel).x).toBe(101);
    editor.dispatch({ type: "undo" });
    expect((editor.scene.layers[0] as DesignLabel).x).toBe(100);
  });

  it("keeps Fills on their faces in an undo-free frame", () => {
    const fill = baseFill({ id: "f", anchor: [60, 60] });
    const editor = createDesignEditor(sceneOf(square("ring", 0, 0, 120), fill));
    editor.preview(sceneOf(square("ring", 300, 0, 120), fill));
    expect(fillsOf(editor.scene)).toHaveLength(0);
    expect(editor.canUndo).toBe(false);
    expect(editor.dirty).toBe(false);
    editor.preview(null);
    expect(fillsOf(editor.scene)).toHaveLength(1);
  });

  it("tracks dirty by scene reference and clears it on markSaved", () => {
    const editor = createDesignEditor(sceneOf(label()));
    expect(editor.dirty).toBe(false);
    editor.dispatch({ type: "moveBy", id: "a", dx: 1, dy: 0 });
    expect(editor.dirty).toBe(true);
    editor.markSaved();
    expect(editor.dirty).toBe(false);
    editor.dispatch({ type: "undo" });
    expect(editor.dirty).toBe(true);
    editor.dispatch({ type: "redo" });
    expect(editor.dirty).toBe(false);
  });
});

describe("subscribe()", () => {
  it("notifies after each change, keeps the snapshot stable otherwise, and unsubscribes", () => {
    const editor = createDesignEditor(sceneOf(label()));
    const listener = vi.fn();
    const unsubscribe = editor.subscribe(listener);
    const initial = editor.getSnapshot();

    editor.dispatch({ type: "select", id: "a" });
    expect(listener).toHaveBeenCalledTimes(1);
    const selected = editor.getSnapshot();
    expect(selected).not.toBe(initial);

    editor.dispatch({ type: "select", id: "a" });
    editor.dispatch({ type: "moveBy", id: "a", dx: 0, dy: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(editor.getSnapshot()).toBe(selected);

    editor.dispatch({ type: "moveBy", id: "a", dx: 1, dy: 0 });
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    editor.preview(sceneOf(label({ x: 999 })));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
