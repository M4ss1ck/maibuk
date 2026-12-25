import { describe, expect, it } from "vitest";
import {
  FABRIC_BASELINE_FACTOR,
  type DesignMeasure,
  designBackgroundSvg,
  designLabelLayout,
  designLayerSvg,
} from "@/features/design/scene/svg";
import type {
  DesignFill,
  DesignLabel,
  DesignLayer,
  DesignLine,
  DesignPicture,
  DesignScene,
  DesignShape,
} from "@/features/design/scene/model";
import {
  designFrameScene,
  mmToPx,
  pxToMm,
  type DesignStageStrings,
  type DesignStageView,
} from "@/features/design/stage/frame-scene";
import type {
  ElementHandleSet,
  FrameSceneElement,
  LineShape,
  MarkupShape,
} from "@/features/design/stage/frame-protocol";

const doc = { width: 1200, height: 1800, dpi: 300, bleed: 0, safeMargin: 0 };
const measure: DesignMeasure = () => (line) => (line.length === 0 ? 0 : 600);

const strings: DesignStageStrings = {
  penLabel: { one: "point", other: "points" },
  readout: { size: "Size", angle: "Angle", shape: "Shape", label: "Label" },
  labelEditor: { label: "Text", placeholder: "Type here" },
  labelPlaceholder: "Type here",
};

function view(overrides: Partial<DesignStageView> = {}): DesignStageView {
  return { selectedId: null, tool: "select", zoom: 1, panX: 0, panY: 0, ...overrides };
}

function base(id: string) {
  return { id, name: id, opacity: 1, locked: false, hidden: false };
}

function label(overrides: Partial<DesignLabel> = {}): DesignLabel {
  return {
    ...base("label"),
    kind: "label",
    x: 100,
    y: 200,
    width: 1,
    height: 1,
    rotation: 0,
    text: "Hello",
    font: "Arial",
    size: 40,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "auto",
    bend: 0,
    fill: { type: "solid", color: "#123456" },
    ...overrides,
  };
}

function picture(overrides: Partial<DesignPicture> = {}): DesignPicture {
  return {
    ...base("picture"),
    kind: "picture",
    x: 10,
    y: 10,
    width: 300,
    height: 150,
    rotation: 20,
    image: "img",
    ...overrides,
  };
}

function shape(overrides: Partial<DesignShape> = {}): DesignShape {
  return {
    ...base("shape"),
    kind: "shape",
    x: 10,
    y: 10,
    width: 300,
    height: 150,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 0,
    fill: { type: "solid", color: "#ff0000" },
    ...overrides,
  };
}

function line(overrides: Partial<DesignLine> = {}): DesignLine {
  return {
    ...base("line"),
    kind: "line",
    points: [
      [0, 0],
      [300, 300],
    ],
    closed: false,
    curves: [false],
    stroke: { color: "#000000", width: 2 },
    ...overrides,
  };
}

function shapeLine(overrides: Partial<DesignLine> = {}): DesignLine {
  return line({
    id: "shape-line",
    shape: {
      kind: "rectangle",
      cx: 100,
      cy: 100,
      width: 200,
      height: 80,
      rotation: 15,
      sides: 4,
      cornerRadius: 0,
    },
    ...overrides,
  });
}

function fill(overrides: Partial<DesignFill> = {}): DesignFill {
  return { ...base("fill"), kind: "fill", anchor: [50, 50], color: "#abcdef", ...overrides };
}

function scene(
  layers: DesignLayer[],
  background: DesignScene["background"] = { type: "solid", color: "#101010" }
): DesignScene {
  return {
    schemaVersion: 2,
    doc,
    background,
    images: { img: "data:image/png;base64,AAA" },
    layers,
  };
}

function hit(element: FrameSceneElement): LineShape {
  const shape = element.shapes[0];
  if (shape === undefined || !("d" in shape)) throw new Error(`${element.id} has no hit path`);
  return shape;
}

function xValues(d: string): number[] {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g) ?? [];
  return numbers.filter((_number, index) => index % 2 === 0).map(Number);
}

function elementOf(message: ReturnType<typeof designFrameScene>, id: string): FrameSceneElement {
  const element = message.elements.find((candidate) => candidate.id === id);
  if (element === undefined) throw new Error(`no element ${id}`);
  return element;
}

function markupOf(message: ReturnType<typeof designFrameScene>, id: string): MarkupShape {
  const shape = elementOf(message, id).shapes[1];
  if (shape === undefined || !("svg" in shape)) throw new Error(`${id} has no markup`);
  return shape;
}

function imageXY(svg: string): [number, number] {
  const tag = svg.match(/<image [^>]*>/)?.[0];
  const x = tag?.match(/\bx="(-?[\d.]+)"/)?.[1];
  const y = tag?.match(/\by="(-?[\d.]+)"/)?.[1];
  if (x === undefined || y === undefined) throw new Error("markup has no positioned image");
  return [Number(x), Number(y)];
}

function rotationOf(svg: string): [number, number, number] {
  const match = svg.match(/rotate\((-?[\d.]+) (-?[\d.]+) (-?[\d.]+)\)/);
  if (match === null) throw new Error("markup has no rotation");
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function offsetOf(shape: MarkupShape): [number, number] {
  if (shape.offset === undefined) throw new Error("markup has no offset");
  return shape.offset;
}

describe("position-independent box markup (#1113)", () => {
  const boxes: Array<
    [string, () => Extract<DesignLayer, { kind: "label" | "picture" | "shape" }>]
  > = [
    ["picture", () => picture()],
    ["label", () => label()],
    ["shape", () => shape()],
  ];

  it("moves a box Layer by changing only its offset, never its markup", () => {
    for (const [id, build] of boxes) {
      const original = build();
      const moved = { ...original, x: original.x + 137, y: original.y - 62 };
      const first = markupOf(designFrameScene(scene([original]), view(), strings, measure), id);
      const second = markupOf(designFrameScene(scene([moved]), view(), strings, measure), id);

      expect(second.svg).toBe(first.svg);
      expect(offsetOf(first)).toEqual([original.x, original.y]);
      expect(offsetOf(second)).toEqual([moved.x, moved.y]);
      expect(second).toEqual({ ...first, offset: offsetOf(second) });
    }
  });

  it("keeps a Line's markup absolute and free of an offset", () => {
    const original = line();
    const moved = line({
      points: [
        [50, 60],
        [350, 360],
      ],
    });
    const first = markupOf(designFrameScene(scene([original]), view(), strings, measure), "line");
    const second = markupOf(designFrameScene(scene([moved]), view(), strings, measure), "line");

    expect(first.offset).toBeUndefined();
    expect(second.offset).toBeUndefined();
    expect(second.svg).not.toBe(first.svg);
    expect(second.svg).toBe(designLayerSvg(moved, measure, scene([moved]).images));
  });

  it("draws a Picture's origin markup at its offset exactly where absolute markup draws it", () => {
    const layer = picture({ x: 37.5, y: -12.25, rotation: 20 });
    const images = scene([layer]).images;
    const absolute = designLayerSvg(layer, measure, images);
    const origin = designLayerSvg({ ...layer, x: 0, y: 0 }, measure, images);
    const shapeMarkup = markupOf(
      designFrameScene(scene([layer]), view(), strings, measure),
      "picture"
    );
    const offset = offsetOf(shapeMarkup);
    const [originX, originY] = imageXY(origin);
    const [absoluteX, absoluteY] = imageXY(absolute);
    const [, originCx, originCy] = rotationOf(origin);
    const [, absoluteCx, absoluteCy] = rotationOf(absolute);

    expect(shapeMarkup.svg).toBe(origin);
    expect(originX + offset[0]).toBe(absoluteX);
    expect(originY + offset[1]).toBe(absoluteY);
    expect(originCx + offset[0]).toBeCloseTo(absoluteCx, 4);
    expect(originCy + offset[1]).toBeCloseTo(absoluteCy, 4);
  });
});

describe("pxToMm / mmToPx", () => {
  it("converts both ways at 300 dpi", () => {
    expect(pxToMm(300, 300)).toBeCloseTo(25.4, 10);
    expect(pxToMm(0, 300)).toBe(0);
    expect(mmToPx(25.4, 300)).toBeCloseTo(300, 10);
    expect(mmToPx(pxToMm(123.5, 300), 300)).toBeCloseTo(123.5, 10);
  });
});

describe("designFrameScene()", () => {
  it("puts the page and the markup scale in mm", () => {
    const sceneOne = scene([label()]);
    const message = designFrameScene(sceneOne, view(), strings, measure);
    expect(message.kind).toBe("scene");
    expect(message.widthMm).toBeCloseTo(pxToMm(1200, 300), 10);
    expect(message.heightMm).toBeCloseTo(pxToMm(1800, 300), 10);
    expect(message.defs).toEqual([]);
    const markup = message.elements[0]?.shapes[1];
    expect(markup).toEqual({
      kind: "markup",
      svg: designLayerSvg(
        { ...(sceneOne.layers[0] as DesignLabel), x: 0, y: 0 },
        measure,
        sceneOne.images
      ),
      scale: 25.4 / 300,
      offset: [100, 200],
    });
  });

  it("uses the solid colour and no background element", () => {
    const message = designFrameScene(scene([]), view(), strings, measure);
    expect(message.background).toBe("#101010");
    expect(message.elements).toEqual([]);
  });

  describe("the box a Layer snaps by", () => {
    it("is a Label's laid-out box, not its stored wrap limit", () => {
      const layer = label({ x: 100, y: 200, width: 1, height: 1 });
      const layout = designLabelLayout(layer, measure(layer));
      const message = designFrameScene(scene([layer]), view(), strings, measure);

      expect(elementOf(message, "label").bounds).toEqual({
        x: pxToMm(100, 300),
        y: pxToMm(200, 300),
        width: pxToMm(layout.width, 300),
        height: pxToMm(layout.height, 300),
      });
    });

    it("is the picture's turned box flattened, as the align buttons measure it, for a quarter turn about the box centre", () => {
      const message = designFrameScene(
        scene([picture({ rotation: 90 })]),
        view(),
        strings,
        measure
      );
      const bounds = elementOf(message, "picture").bounds;
      expect(bounds?.x).toBeCloseTo(pxToMm(85, 300), 6);
      expect(bounds?.y).toBeCloseTo(pxToMm(-65, 300), 6);
      expect(bounds?.width).toBeCloseTo(pxToMm(150, 300), 6);
      expect(bounds?.height).toBeCloseTo(pxToMm(300, 300), 6);
    });

    it("is a Shape Line's handle box", () => {
      const turned = shapeLine({
        shape: {
          kind: "rectangle",
          cx: 100,
          cy: 100,
          width: 200,
          height: 80,
          rotation: 90,
          sides: 4,
          cornerRadius: 0,
        },
      });
      const message = designFrameScene(scene([turned]), view(), strings, measure);
      const bounds = elementOf(message, "shape-line").bounds;
      expect(bounds?.x).toBeCloseTo(pxToMm(60, 300), 6);
      expect(bounds?.y).toBeCloseTo(0, 6);
      expect(bounds?.width).toBeCloseTo(pxToMm(80, 300), 6);
      expect(bounds?.height).toBeCloseTo(pxToMm(200, 300), 6);
    });

    it("is a freehand Line's points", () => {
      const message = designFrameScene(scene([line()]), view(), strings, measure);
      expect(elementOf(message, "line").bounds).toEqual({
        x: 0,
        y: 0,
        width: pxToMm(300, 300),
        height: pxToMm(300, 300),
      });
    });

    it("is none for a Fill, which has nothing to align", () => {
      const message = designFrameScene(scene([fill()]), view(), strings, measure);
      expect(elementOf(message, "fill").bounds).toBeUndefined();
    });
  });

  it("paints a gradient as the first non-selectable, locked element", () => {
    const background = {
      type: "linear-gradient" as const,
      angle: 90,
      stops: [
        { offset: 0, color: "#000000" },
        { offset: 1, color: "#ffffff" },
      ],
    };
    const sceneOne = scene([label()], background);
    const message = designFrameScene(
      sceneOne,
      view({ selectedId: "cover-background" }),
      strings,
      measure
    );
    expect(message.background).toBe("#ffffff");
    expect(message.elements[0]).toEqual({
      id: "cover-background",
      shapes: [{ kind: "markup", svg: designBackgroundSvg(sceneOne), scale: 25.4 / 300 }],
      filter: null,
      hidden: false,
      locked: true,
      selected: false,
      movable: false,
    });
    expect(message.elements[1]?.id).toBe("label");
  });

  it("sizes a Label's hit box and transform from the layout, not the stored box", () => {
    const message = designFrameScene(
      scene([label({ width: 1, height: 1, sizing: "auto" })]),
      view({ selectedId: "label" }),
      strings,
      measure
    );
    const element = message.elements[0] as FrameSceneElement;
    const xs = xValues(hit(element).d);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(pxToMm(600, 300), 3);
    expect(element.transform?.box.width).toBeCloseTo(pxToMm(600, 300), 3);
    expect(element.transform?.box.height).toBeCloseTo(pxToMm(1.13 * 40, 300), 3);
    expect(element.label?.width).toBeCloseTo(pxToMm(600, 300), 3);
    expect(element.label?.lines).toBe(1);
  });

  it("sizes a blank Label's box to the placeholder, so it can still be picked", () => {
    const message = designFrameScene(
      scene([label({ text: "", sizing: "auto" })]),
      view({ selectedId: "label" }),
      strings,
      measure
    );
    const element = message.elements[0] as FrameSceneElement;
    const xs = xValues(hit(element).d);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(pxToMm(600, 300), 3);
    expect(element.transform?.box.width).toBeCloseTo(pxToMm(600, 300), 3);
    expect(element.label?.text).toBe("");
  });

  it("sends the font extent per em, as the Maps surface scales it by size", () => {
    const message = designFrameScene(scene([label()]), view(), strings, measure);
    const layout = message.elements[0]?.label;
    expect(layout?.ascent).toBeCloseTo(FABRIC_BASELINE_FACTOR, 6);
    expect(layout?.descent).toBeCloseTo(1.13 - FABRIC_BASELINE_FACTOR, 6);
  });

  it("seats the Label baseline on the left, centre or right edge as align says", () => {
    for (const [align, expectedPx] of [
      ["left", 100],
      ["center", 400],
      ["right", 700],
    ] as const) {
      const message = designFrameScene(scene([label({ align })]), view(), strings, measure);
      const layout = message.elements[0]?.label;
      expect(layout?.align).toBe(align);
      expect(layout?.x).toBeCloseTo(pxToMm(expectedPx, 300), 3);
      expect(layout?.y).toBeCloseTo(pxToMm(200 + FABRIC_BASELINE_FACTOR * 40, 300), 3);
      expect(layout?.fill).toBe("#123456");
      expect(layout?.size).toBeCloseTo(pxToMm(40, 300), 3);
    }
  });

  it("centres a bent Label's baseline whatever its alignment, as the export draws it", () => {
    for (const align of ["left", "center", "right"] as const) {
      const message = designFrameScene(
        scene([label({ align, bend: 30 })]),
        view(),
        strings,
        measure
      );
      const layout = message.elements[0]?.label;
      expect(layout?.align).toBe("center");
      expect(layout?.x).toBeCloseTo(pxToMm(400, 300), 3);
    }
  });

  it("picks box Layers and Fills by area and Lines along their stroke", () => {
    const message = designFrameScene(
      scene([label(), picture(), shape(), line(), fill()]),
      view(),
      strings,
      measure
    );
    expect(message.elements.map((element) => hit(element).fill)).toEqual([
      "transparent",
      "transparent",
      "transparent",
      null,
      "transparent",
    ]);
  });

  it("uses the first gradient stop as a Label's plain fill colour", () => {
    const message = designFrameScene(
      scene([
        label({
          fill: {
            type: "linear-gradient",
            angle: 0,
            stops: [
              { offset: 1, color: "#ffffff" },
              { offset: 0, color: "#00ff00" },
            ],
          },
        }),
      ]),
      view(),
      strings,
      measure
    );
    expect(message.elements[0]?.label?.fill).toBe("#00ff00");
  });

  it("gives only the selected Layer the handles its kind supports", () => {
    const layers = [
      picture(),
      label(),
      shape(),
      shapeLine(),
      line(),
      shapeLine({ convertedFrom: "rectangle", id: "converted-line" }),
      fill(),
    ];
    const expected: Array<[string, ElementHandleSet | undefined]> = [
      ["picture", "corners"],
      ["label", "label"],
      ["shape", "all"],
      ["shape-line", "all"],
      ["line", undefined],
      ["converted-line", undefined],
      ["fill", undefined],
    ];
    for (const [id, handles] of expected) {
      const message = designFrameScene(scene(layers), view({ selectedId: id }), strings, measure);
      expect(elementOf(message, id).transform?.handles).toBe(handles);
    }
    const pictureTransform = elementOf(
      designFrameScene(scene(layers), view({ selectedId: "picture" }), strings, measure),
      "picture"
    ).transform;
    expect(pictureTransform?.box.x).toBeCloseTo(pxToMm(160, 300), 3);
    expect(pictureTransform?.box.y).toBeCloseTo(pxToMm(85, 300), 3);
    expect(pictureTransform?.box.width).toBeCloseTo(pxToMm(300, 300), 3);
    expect(pictureTransform?.box.rotation).toBe(20);
    expect(pictureTransform?.minSize).toBe(2);
    const lineTransform = elementOf(
      designFrameScene(scene(layers), view({ selectedId: "shape-line" }), strings, measure),
      "shape-line"
    ).transform;
    expect(lineTransform?.box.x).toBeCloseTo(pxToMm(100, 300), 3);
    expect(lineTransform?.box.height).toBeCloseTo(pxToMm(80, 300), 3);
    expect(lineTransform?.box.rotation).toBe(15);
  });

  it("omits a transform when nothing is selected", () => {
    const message = designFrameScene(scene([picture(), label()]), view(), strings, measure);
    expect(message.elements[0]?.transform).toBeUndefined();
    expect(message.elements[1]?.transform).toBeUndefined();
  });

  it("keeps a hidden Layer with empty markup and no movement", () => {
    const message = designFrameScene(scene([label({ hidden: true })]), view(), strings, measure);
    const element = message.elements[0] as FrameSceneElement;
    expect(element.hidden).toBe(true);
    expect(element.movable).toBe(false);
    expect(element.shapes[0]).toHaveProperty("d");
    expect(element.shapes[1]).toEqual({ kind: "markup", svg: "", scale: 25.4 / 300 });
  });

  it("never moves a Fill, even when unlocked, and picks it by its face", () => {
    const looseFill = fill();
    const empty = designFrameScene(scene([looseFill]), view(), strings, measure);
    expect(empty.elements[0]?.locked).toBe(false);
    expect(empty.elements[0]?.hidden).toBe(false);
    expect(empty.elements[0]?.movable).toBe(false);
    expect(hit(empty.elements[0] as FrameSceneElement).d).toBe("");

    const closed = line({
      points: [
        [0, 0],
        [300, 0],
        [300, 300],
        [0, 300],
      ],
      curves: [false, false, false, false],
      closed: true,
    });
    const poured = designFrameScene(scene([closed, looseFill]), view(), strings, measure);
    expect(hit(poured.elements[1] as FrameSceneElement).d).not.toBe("");
  });

  it("omits editLabel when none is open and carries it when one is", () => {
    const sceneOne = scene([label()]);
    expect(
      "editLabel" in designFrameScene(sceneOne, view({ editLabel: null }), strings, measure)
    ).toBe(false);
    expect("editLabel" in designFrameScene(sceneOne, view(), strings, measure)).toBe(false);
    expect(
      designFrameScene(sceneOne, view({ editLabel: "label" }), strings, measure).editLabel
    ).toBe("label");
  });

  it("carries the view and strings to the surface unchanged", () => {
    const message = designFrameScene(
      scene([label()]),
      view({ tool: "pen", zoom: 1.5, panX: -3, panY: 7 }),
      strings,
      measure
    );
    expect(message.tool).toBe("pen");
    expect(message.zoom).toBe(1.5);
    expect(message.panX).toBe(-3);
    expect(message.panY).toBe(7);
    expect(message.penLabel).toBe(strings.penLabel);
    expect(message.readout).toBe(strings.readout);
    expect(message.labelEditor).toBe(strings.labelEditor);
    const element = message.elements[0] as FrameSceneElement;
    expect(element.filter).toBeNull();
    expect(element.selected).toBe(false);
  });
});
