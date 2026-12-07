import { describe, expect, it } from "vitest";
import { createDefaultScene } from "@/features/covers/scene/defaults";
import {
  COVER_SCHEMA_VERSION,
  type CoverScene,
  type LayerBase,
} from "@/features/covers/scene/schema";
import {
  FABRIC_LINE_HEIGHT_FACTOR,
  isNewerSceneV2,
  loadSceneV2,
  sceneToV2,
} from "@/features/covers/scene/migrate-v2";
import type { ImageLayer, ShapeLayer, TextLayer } from "@/features/covers/scene/schema";
import { COVER_V2_SCHEMA_VERSION, type CoverSceneV2 } from "@/features/covers/scene/v2";

const fallback = createDefaultScene("6x9").doc;

function box(overrides: Partial<LayerBase> = {}): LayerBase {
  return {
    id: "layer-1",
    name: "Layer",
    x: 100,
    y: 200,
    width: 400,
    height: 80,
    rotation: 0,
    opacity: 0.8,
    locked: true,
    hidden: true,
    ...overrides,
  };
}

function text(overrides: Partial<TextLayer> = {}): TextLayer {
  return {
    ...box(),
    type: "text",
    role: "custom",
    text: "Hello",
    font: {
      family: "Georgia",
      size: 40,
      weight: "bold",
      style: "normal",
      letterSpacing: 2,
      lineHeight: 1.2,
    },
    align: "center",
    fill: { type: "solid", color: "#ffffff" },
    ...overrides,
  };
}

function image(overrides: Partial<ImageLayer> = {}): ImageLayer {
  return {
    ...box(),
    type: "image",
    src: "data:image/png;base64,AAA",
    ...overrides,
  };
}

function shape(overrides: Partial<ShapeLayer> = {}): ShapeLayer {
  return {
    ...box(),
    type: "shape",
    shape: "rect",
    fill: { type: "solid", color: "#123456" },
    ...overrides,
  };
}

function scene(layers: (TextLayer | ImageLayer | ShapeLayer)[]): CoverScene {
  return {
    schemaVersion: COVER_SCHEMA_VERSION,
    doc: { ...fallback },
    background: { type: "solid", color: "#16213e" },
    layers,
  };
}

describe("sceneToV2()", () => {
  it("sets v2, keeps doc and background copy, and carries order, ids, names, opacity, locked and hidden", () => {
    const doc = { ...fallback, presetId: "kindle" };
    const background = {
      type: "linear-gradient" as const,
      angle: 45,
      stops: [
        { offset: 0, color: "#000000" },
        { offset: 1, color: "#ffffff" },
      ],
    };
    const v1: CoverScene = {
      schemaVersion: COVER_SCHEMA_VERSION,
      doc,
      background,
      layers: [
        text({ id: "t", name: "Title", opacity: 0.5, locked: true, hidden: true }),
        image({ id: "i", name: "Art", opacity: 1, locked: false, hidden: false }),
      ],
    };

    const v2 = sceneToV2(v1);

    expect(v2.schemaVersion).toBe(COVER_V2_SCHEMA_VERSION);
    expect(v2.doc).toEqual(doc);
    expect(v2.background).toEqual(background);
    expect(v2.layers.map((l) => l.kind)).toEqual(["label", "picture"]);
    expect(v2.layers.map((l) => l.id)).toEqual(["t", "i"]);
    expect(v2.layers.map((l) => l.name)).toEqual(["Title", "Art"]);
    expect(v2.layers.map((l) => l.opacity)).toEqual([0.5, 1]);
    expect(v2.layers.map((l) => l.locked)).toEqual([true, false]);
    expect(v2.layers.map((l) => l.hidden)).toEqual([true, false]);
  });

  it("puts a picture and an image background into one image pool", () => {
    const v1: CoverScene = {
      ...scene([image({ id: "i" })]),
      background: {
        type: "image",
        src: "data:image/png;base64,BG",
        fit: "cover",
        opacity: 0.5,
      },
    };

    const v2 = sceneToV2(v1);
    const picture = v2.layers[0];
    expect(picture.kind).toBe("picture");
    if (picture.kind !== "picture") return;
    expect(Object.values(v2.images).sort()).toEqual([
      "data:image/png;base64,AAA",
      "data:image/png;base64,BG",
    ]);
    expect(v2.images[picture.image]).toBe("data:image/png;base64,AAA");
    expect(v2.background.type).toBe("image");
    if (v2.background.type === "image") {
      expect(v2.images[v2.background.image]).toBe("data:image/png;base64,BG");
      expect(v2.background).not.toHaveProperty("src");
    }
  });

  it("shares one pool entry between pictures with the same src", () => {
    const v2 = sceneToV2(scene([image({ id: "a" }), image({ id: "b" })]));
    const [first, second] = v2.layers;
    expect(first.kind).toBe("picture");
    expect(second.kind).toBe("picture");
    if (first.kind !== "picture" || second.kind !== "picture") return;
    expect(first.image).toBe(second.image);
    expect(Object.keys(v2.images)).toEqual([first.image]);
  });

  it("maps every v1 layer kind to its v2 kind", () => {
    const v2 = sceneToV2(
      scene([
        text(),
        image(),
        shape({ shape: "rect" }),
        shape({ shape: "ellipse" }),
        shape({ shape: "line", fill: { type: "solid", color: "#ff0000" } }),
      ])
    );
    expect(v2.layers.map((l) => l.kind)).toEqual(["label", "picture", "shape", "shape", "line"]);
  });

  it("leaves an unrotated box at its v1 x and y", () => {
    const v2 = sceneToV2(scene([text({ x: 100, y: 200, width: 400, height: 80, rotation: 0 })]));
    const label = v2.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind !== "label") return;
    expect(label.x).toBe(100);
    expect(label.y).toBe(200);
    expect(label.width).toBe(400);
    expect(label.height).toBe(80);
    expect(label.rotation).toBe(0);
  });

  it("pivots a rotated label about the box centre using the v1 box", () => {
    const v2 = sceneToV2(scene([text({ x: 50, y: 70, width: 200, height: 100, rotation: 60 })]));
    const label = v2.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind !== "label") return;
    expect(label.x).toBeCloseTo(-43.30127, 4);
    expect(label.y).toBeCloseTo(131.60254, 4);
    expect(label.rotation).toBe(60);
  });

  it("pivots a rotated picture and rect shape the same way", () => {
    const v2 = sceneToV2(
      scene([
        image({ x: 10, y: 20, width: 200, height: 100, rotation: 90 }),
        shape({ x: 10, y: 20, width: 200, height: 100, rotation: 90, shape: "rect" }),
      ])
    );
    const [picture, rect] = v2.layers;
    expect(picture.kind).toBe("picture");
    expect(rect.kind).toBe("shape");
    if (picture.kind === "picture") {
      expect(picture.x).toBeCloseTo(-140, 4);
      expect(picture.y).toBeCloseTo(70, 4);
    }
    if (rect.kind === "shape") {
      expect(rect.x).toBeCloseTo(-140, 4);
      expect(rect.y).toBeCloseTo(70, 4);
    }
  });

  it("maps text to a fixed label with Fabric typography, fill, stroke and shadow", () => {
    const fill = {
      type: "radial-gradient" as const,
      cx: 0.25,
      cy: 0.5,
      r: 0.75,
      stops: [
        { offset: 0, color: "#ffffff" },
        { offset: 1, color: "#000000" },
      ],
    };
    const stroke = { color: "#111111", width: 3 };
    const shadow = { color: "#000000", blur: 8, offsetX: 2, offsetY: 4 };
    const v2 = sceneToV2(
      scene([
        text({
          text: "Line one\nLine two",
          font: {
            family: "Times New Roman",
            size: 48,
            weight: "normal",
            style: "italic",
            letterSpacing: 1.5,
            lineHeight: 1.1,
          },
          align: "right",
          fill,
          stroke,
          shadow,
        }),
      ])
    );

    const label = v2.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind !== "label") return;
    expect(label.text).toBe("Line one\nLine two");
    expect(label.font).toBe("Times New Roman");
    expect(label.size).toBe(48);
    expect(label.weight).toBe("normal");
    expect(label.italic).toBe(true);
    expect(label.align).toBe("right");
    expect(label.letterSpacing).toBe(1.5);
    expect(label.lineHeight).toBeCloseTo(1.1 * FABRIC_LINE_HEIGHT_FACTOR, 6);
    expect(label.sizing).toBe("fixed");
    expect(label.bend).toBe(0);
    expect(label.fill).toEqual(fill);
    expect(label.stroke).toEqual(stroke);
    expect(label.shadow).toEqual(shadow);
  });

  it("leaves stroke and shadow off a label when the v1 text has neither", () => {
    const v2 = sceneToV2(scene([text()]));
    const label = v2.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind !== "label") return;
    expect(label.stroke).toBeUndefined();
    expect(label.shadow).toBeUndefined();
    expect(label.italic).toBe(false);
  });

  it("maps curved text to a bent label that keeps the v1 turned centre", () => {
    const v2 = sceneToV2(
      scene([
        text({
          x: 100,
          y: 200,
          width: 600,
          height: 80,
          rotation: 30,
          curve: { type: "arc", spread: 60 },
        }),
      ])
    );
    const label = v2.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind !== "label") return;
    expect(label.width).toBeCloseTo(572.9578, 3);
    expect(label.bend).toBeCloseTo(76.7618, 3);
    expect(label.height).toBe(80);
    // The v1 centre, turned about the v1 top-left: (100, 200) + R(30°)(300, 40).
    expect(label.x + label.width / 2).toBeCloseTo(339.80762, 4);
    expect(label.y + label.height / 2).toBeCloseTo(384.64102, 4);
    expect(label.rotation).toBe(30);
  });

  it("maps an image to a picture with filters, without crop", () => {
    const filters = { brightness: 10, contrast: 20, saturation: 30, blur: 4 };
    const v2 = sceneToV2(
      scene([
        image({
          src: "data:image/jpeg;base64,BBB",
          filters,
          crop: { x: 1, y: 2, width: 3, height: 4 },
        }),
      ])
    );
    const picture = v2.layers[0];
    expect(picture.kind).toBe("picture");
    if (picture.kind !== "picture") return;
    expect(v2.images[picture.image]).toBe("data:image/jpeg;base64,BBB");
    expect(picture.filters).toEqual(filters);
    expect(picture).not.toHaveProperty("crop");
    expect(picture.width).toBe(400);
    expect(picture.height).toBe(80);
  });

  it("maps a rect shape with corner radius and carries a linear-gradient fill and stroke", () => {
    const fill = {
      type: "linear-gradient" as const,
      angle: 90,
      stops: [{ offset: 0, color: "#000000" }],
    };
    const stroke = { color: "#ffffff", width: 2 };
    const v2 = sceneToV2(scene([shape({ shape: "rect", radius: 12, fill, stroke })]));
    const rect = v2.layers[0];
    expect(rect.kind).toBe("shape");
    if (rect.kind !== "shape") return;
    expect(rect.shape).toBe("rectangle");
    expect(rect.cornerRadius).toBe(12);
    expect(rect.fill).toEqual(fill);
    expect(rect.stroke).toEqual(stroke);
  });

  it("maps a rect without radius and an ellipse with cornerRadius 0", () => {
    const v2 = sceneToV2(
      scene([shape({ shape: "rect" }), shape({ shape: "ellipse", radius: 20 })])
    );
    const [rect, ellipse] = v2.layers;
    expect(rect.kind).toBe("shape");
    expect(ellipse.kind).toBe("shape");
    if (rect.kind === "shape") expect(rect.cornerRadius).toBe(0);
    if (ellipse.kind === "shape") {
      expect(ellipse.shape).toBe("ellipse");
      expect(ellipse.cornerRadius).toBe(0);
    }
  });

  it("maps a line to two points in doc px without a box or pivot", () => {
    const v2 = sceneToV2(
      scene([
        shape({
          shape: "line",
          x: 10,
          y: 20,
          width: 100,
          height: 50,
          rotation: 60,
          fill: { type: "solid", color: "#00ff00" },
        }),
      ])
    );
    const line = v2.layers[0];
    expect(line.kind).toBe("line");
    if (line.kind !== "line") return;
    expect(line.points[0][0]).toBe(10);
    expect(line.points[0][1]).toBe(20);
    expect(line.points[1][0]).toBeCloseTo(60, 4);
    expect(line.points[1][1]).toBeCloseTo(106.60254, 4);
    expect(line.stroke).toEqual({ color: "#00ff00", width: 2 });
    expect(line.closed).toBe(false);
    expect(line.curves).toEqual([false]);
    expect(line).not.toHaveProperty("x");
    expect(line).not.toHaveProperty("rotation");
  });

  it("falls back from a gradient fill or takes an explicit line stroke", () => {
    const v2 = sceneToV2(
      scene([
        shape({
          shape: "line",
          fill: {
            type: "linear-gradient",
            angle: 0,
            stops: [{ offset: 0, color: "#000000" }],
          },
        }),
        shape({
          shape: "line",
          fill: { type: "solid", color: "#00ff00" },
          stroke: { color: "#ff0000", width: 7 },
        }),
      ])
    );
    const [gradient, explicit] = v2.layers;
    expect(gradient.kind).toBe("line");
    expect(explicit.kind).toBe("line");
    if (gradient.kind === "line") expect(gradient.stroke).toEqual({ color: "#888888", width: 2 });
    if (explicit.kind === "line") expect(explicit.stroke).toEqual({ color: "#ff0000", width: 7 });
  });
});

describe("loadSceneV2()", () => {
  it("adds an empty image pool to a v2 scene saved without one", () => {
    const saved = { ...sceneToV2(scene([])) };
    delete (saved as Partial<CoverSceneV2>).images;
    const loaded = loadSceneV2(JSON.stringify(saved), fallback);
    expect(loaded.images).toEqual({});
    expect(loaded.layers).toEqual([]);
  });

  it("passes a v2 scene through unchanged", () => {
    const v2 = sceneToV2(
      scene([text(), image({ filters: { brightness: 1, contrast: 2, saturation: 3, blur: 4 } })])
    );
    const raw = JSON.stringify({ ...v2, extra: { kept: true } });
    const loaded = loadSceneV2(raw, fallback);
    expect(loaded).toEqual(JSON.parse(raw));
    expect(isNewerSceneV2(loaded)).toBe(false);
  });

  it("passes a newer v3 scene through unchanged and flags it", () => {
    const future = {
      ...sceneToV2(scene([text()])),
      schemaVersion: COVER_V2_SCHEMA_VERSION + 1,
      extra: { kept: true },
    };
    const loaded = loadSceneV2(JSON.stringify(future), fallback);
    expect(loaded).toEqual(future);
    expect(isNewerSceneV2(loaded)).toBe(true);
  });

  it("does not flag a v2 scene", () => {
    expect(isNewerSceneV2(sceneToV2(scene([])))).toBe(false);
  });

  it("migrates legacy Fabric JSON with an objects array", () => {
    const legacy = JSON.stringify({
      version: "7.0.0",
      background: "#16213e",
      objects: [
        {
          type: "IText",
          text: "My Title",
          left: 900,
          top: 1350,
          originX: "center",
          originY: "center",
          width: 600,
          height: 90,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          fontFamily: "Georgia",
          fontSize: 72,
          fontWeight: "bold",
          fontStyle: "normal",
          fill: "#ffffff",
          textAlign: "center",
          lineHeight: 1.2,
          textType: "title",
        },
        {
          type: "image",
          src: "data:image/png;base64,AAA",
          left: 100,
          top: 100,
          originX: "left",
          originY: "top",
          width: 400,
          height: 300,
          scaleX: 0.5,
          scaleY: 0.5,
          angle: 0,
        },
      ],
    });

    const loaded = loadSceneV2(legacy, fallback);

    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.background).toEqual({ type: "solid", color: "#16213e" });
    expect(loaded.layers.map((l) => l.kind)).toEqual(["label", "picture"]);
    const label = loaded.layers[0];
    expect(label.name).toBe("title");
    if (label.kind === "label") {
      expect(label.text).toBe("My Title");
      expect(label.x).toBe(600);
      expect(label.y).toBe(1305);
      expect(label.lineHeight).toBeCloseTo(1.2 * FABRIC_LINE_HEIGHT_FACTOR, 6);
    }
    const picture = loaded.layers[1];
    if (picture.kind === "picture") {
      expect(loaded.images[picture.image]).toBe("data:image/png;base64,AAA");
      expect(picture.width).toBe(200);
      expect(picture.x).toBe(100);
    }
  });

  it("migrates a Book Version Cover coverData snapshot stored as an identical v1 scene JSON string", () => {
    const snapshot = scene([
      text({ id: "book-title", name: "title", text: "A Book", rotation: 45 }),
      image({ id: "book-art", name: "Image" }),
    ]);
    const coverData = JSON.stringify(snapshot);

    const loaded = loadSceneV2(coverData, fallback);

    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.doc).toEqual(snapshot.doc);
    expect(loaded.background).toEqual(snapshot.background);
    expect(loaded.layers).toHaveLength(2);
    expect(loaded.layers.map((l) => l.id)).toEqual(["book-title", "book-art"]);
    const label = loaded.layers[0];
    expect(label.kind).toBe("label");
    if (label.kind === "label") {
      expect(label.text).toBe("A Book");
      const t = (45 * Math.PI) / 180;
      const cx = 100 + 200 * Math.cos(t) - 40 * Math.sin(t);
      const cy = 200 + 200 * Math.sin(t) + 40 * Math.cos(t);
      expect(label.x).toBeCloseTo(cx - 200, 4);
      expect(label.y).toBeCloseTo(cy - 40, 4);
      expect(label.rotation).toBe(45);
    }
  });

  it.each([
    null,
    undefined,
    "",
    "{not json",
    "{}",
    "null",
    "[]",
  ])("gives an empty v2 scene using fallbackDoc for raw %j", (raw) => {
    const loaded = loadSceneV2(raw, fallback);
    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.doc).toEqual(fallback);
    expect(loaded.background).toEqual({ type: "solid", color: "#1a1a2e" });
    expect(loaded.layers).toEqual([]);
    expect(isNewerSceneV2(loaded)).toBe(false);
  });
});
