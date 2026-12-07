import { describe, expect, it } from "vitest";
import { createDefaultScene, createTextLayer } from "@/features/covers/scene/defaults";
import { fitLabelsToText, openCoverScene } from "@/features/covers/scene/fit-labels";
import { isStoredV2, sceneToV2 } from "@/features/covers/scene/migrate-v2";
import {
  type CoverMeasure,
  coverLayerSvg,
  FABRIC_LINE_HEIGHT_FACTOR,
} from "@/features/covers/scene/svg";
import type { CoverLabel, CoverLayer, CoverSceneV2 } from "@/features/covers/scene/v2";

const measure: CoverMeasure = () => (line) => line.length * 10;
const fallbackDoc = createDefaultScene("6x9").doc;

function label(overrides: Partial<CoverLabel> = {}): CoverLabel {
  return {
    id: "label-1",
    name: "Label",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: 180,
    y: 100,
    width: 1440,
    height: 100,
    rotation: 0,
    text: "A".repeat(30),
    font: "Georgia",
    size: 20,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "fixed",
    bend: 0,
    fill: { type: "solid", color: "#ffffff" },
    ...overrides,
  };
}

function sceneWith(layers: CoverLayer[]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: { ...fallbackDoc },
    background: { type: "solid", color: "#111111" },
    images: {},
    layers,
  };
}

/** The x of each drawn text run, the attribute the Svg derives from the box and align. */
function drawnXs(layer: CoverLayer): string[] {
  const svg = coverLayerSvg(layer, measure);
  return [...svg.matchAll(/<(?:text|tspan)\b[^>]*\bx="([^"]*)"/g)].map((match) => match[1]);
}

describe("fitLabelsToText()", () => {
  it("fits a centred Label without moving its drawn text", () => {
    const original = label();
    const untouched: CoverLayer = {
      id: "shape-1",
      name: "Shape",
      opacity: 1,
      locked: false,
      hidden: false,
      kind: "shape",
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      rotation: 0,
      shape: "rectangle",
      cornerRadius: 0,
      fill: { type: "solid", color: "#ff0000" },
    };
    const scene = sceneWith([original, untouched]);
    const snapshot = structuredClone(scene);

    const fitted = fitLabelsToText(scene, measure);
    const after = fitted.layers[0];

    expect(after).toMatchObject({
      sizing: "auto",
      width: 300,
      x: 180 + (1440 - 300) / 2,
      y: original.y,
      height: FABRIC_LINE_HEIGHT_FACTOR * original.size,
    });
    expect(drawnXs(after)).toEqual(drawnXs(original));
    expect(fitted.layers[1]).toBe(untouched);
    expect(scene).toEqual(snapshot);
    expect(fitted).not.toBe(scene);
  });

  it.each([
    ["left", 180],
    ["right", 180 + 1440 - 300],
  ] as const)("keeps the drawn x of a %s-aligned Label", (align, expectedX) => {
    const original = label({ align });

    const after = fitLabelsToText(sceneWith([original]), measure).layers[0];

    expect(after).toMatchObject({ sizing: "auto", width: 300, x: expectedX });
    expect(drawnXs(after)).toEqual(drawnXs(original));
  });

  it("leaves a Label that soft-wraps at its stored width fixed", () => {
    const original = label({ width: 60, text: "AAAA BBBB" });
    const scene = sceneWith([original]);

    expect(fitLabelsToText(scene, measure)).toBe(scene);
    expect(scene.layers[0]).toEqual(original);
  });

  it("fits explicit lines that each fit, keeping both drawn x values", () => {
    const original = label({
      text: "AAAA\nBBBB",
      width: 100,
      size: 10,
      x: 50,
      align: "center",
    });

    const after = fitLabelsToText(sceneWith([original]), measure).layers[0];
    const { x, y, width, height, sizing } = after as CoverLabel;

    expect({ sizing, x, y, width }).toEqual({
      sizing: "auto",
      x: 50 + (100 - 40) / 2,
      y: original.y,
      width: 40,
    });
    expect(height).toBeCloseTo(10 * 1.2 + FABRIC_LINE_HEIGHT_FACTOR * 10, 6);
    expect(drawnXs(after)).toEqual(drawnXs(original));
  });

  it("leaves bent, rotated, blank, and already-auto Labels untouched", () => {
    const scene = sceneWith([
      label({ id: "bent", bend: 12 }),
      label({ id: "rotated", rotation: 15 }),
      label({ id: "blank", text: "" }),
      label({ id: "spaces", text: "   " }),
      label({ id: "auto", sizing: "auto" }),
    ]);
    const snapshot = structuredClone(scene);

    expect(fitLabelsToText(scene, measure)).toBe(scene);
    expect(scene).toEqual(snapshot);
  });
});

describe("isStoredV2()", () => {
  it.each([
    [JSON.stringify({ schemaVersion: 2 }), true],
    [JSON.stringify({ schemaVersion: 3 }), true],
    [JSON.stringify({ schemaVersion: 1 }), false],
    [JSON.stringify({}), false],
    ["not json", false],
    [null, false],
    [undefined, false],
  ])("reads %j as %s", (raw, expected) => {
    expect(isStoredV2(raw)).toBe(expected);
  });
});

describe("openCoverScene()", () => {
  function v1Cover() {
    const scene = createDefaultScene("6x9");
    return {
      ...scene,
      layers: [
        createTextLayer({ role: "title", text: "A Title", docWidth: 1800, docHeight: 2700 }),
      ],
    };
  }

  it("fits the Labels of a v1 Cover", () => {
    const v1 = v1Cover();

    const opened = openCoverScene(JSON.stringify(v1), v1.doc, measure);

    expect(opened.layers[0]).toMatchObject({ sizing: "auto", width: 70, x: 180 + (1440 - 70) / 2 });
  });

  it("does not refit a Cover already saved as v2", () => {
    const raw = JSON.stringify(sceneToV2(v1Cover()));

    const opened = openCoverScene(raw, fallbackDoc, measure);

    expect(opened).toEqual(JSON.parse(raw));
    expect(opened.layers[0]).toMatchObject({ sizing: "fixed", width: 1440, x: 180 });
  });
});
