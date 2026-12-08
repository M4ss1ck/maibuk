// @vitest-environment jsdom
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { labelBendPath } from "@/lib/label-layout";
import { coverFillFaces } from "@/features/covers/editor/map-bridge";
import {
  type CoverMeasure,
  FABRIC_BASELINE_FACTOR,
  FABRIC_LINE_HEIGHT_FACTOR,
  browserCoverMeasure,
  coverFontFallback,
  coverFontFamilies,
  coverLabelLayout,
  coverLayerSvg,
  coverSceneSvg,
  rasterizeCoverSvg,
} from "@/features/covers/scene/svg";
import type {
  CoverFill,
  CoverLabel,
  CoverLayerBase,
  CoverLine,
  CoverPicture,
  CoverSceneV2,
  CoverShape,
} from "@/features/covers/scene/v2";

const { mockEnsureFontsLoaded } = vi.hoisted(() => ({ mockEnsureFontsLoaded: vi.fn() }));
vi.mock("@/features/covers/scene/fonts", () => ({ ensureFontsLoaded: mockEnsureFontsLoaded }));

const doc = { width: 1200, height: 1800, dpi: 300, bleed: 0, safeMargin: 0 };
const images: Record<string, string> = { "img-1": "data:image/png;base64,AAA" };

function base(overrides: Partial<CoverLayerBase> = {}): CoverLayerBase {
  return {
    id: "layer-1",
    name: "Layer",
    opacity: 1,
    locked: false,
    hidden: false,
    ...overrides,
  };
}

function label(overrides: Partial<CoverLabel> = {}): CoverLabel {
  return {
    ...base(),
    kind: "label",
    x: 10,
    y: 20,
    width: 400,
    height: 60,
    rotation: 0,
    text: "Hello",
    font: "Georgia",
    size: 40,
    weight: "normal",
    italic: false,
    align: "left",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "fixed",
    bend: 0,
    fill: { type: "solid", color: "#ffffff" },
    ...overrides,
  };
}

function picture(overrides: Partial<CoverPicture> = {}): CoverPicture {
  return {
    ...base(),
    kind: "picture",
    x: 10,
    y: 20,
    width: 200,
    height: 100,
    rotation: 0,
    image: "img-1",
    ...overrides,
  };
}

function shape(overrides: Partial<CoverShape> = {}): CoverShape {
  return {
    ...base(),
    kind: "shape",
    x: 10,
    y: 20,
    width: 200,
    height: 100,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 8,
    fill: { type: "solid", color: "#123456" },
    ...overrides,
  };
}

function line(overrides: Partial<CoverLine> = {}): CoverLine {
  return {
    ...base(),
    kind: "line",
    points: [
      [1, 2],
      [3, 4],
      [5, 6],
    ],
    closed: false,
    curves: [false, false, false],
    stroke: { color: "#abcdef", width: 2 },
    ...overrides,
  };
}

function fill(overrides: Partial<CoverFill> = {}): CoverFill {
  return {
    ...base(),
    kind: "fill",
    anchor: [10, 20],
    color: "#ff0000",
    ...overrides,
  };
}

function scene(overrides: Partial<CoverSceneV2> = {}): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: { ...doc },
    background: { type: "solid", color: "#111111" },
    images: { ...images },
    layers: [],
    ...overrides,
  };
}

/** Two nested closed lines, with a Fill in the ring between them. */
function ringScene(): CoverSceneV2 {
  return scene({
    layers: [
      line({
        id: "outer",
        points: [
          [0, 0],
          [300, 0],
          [300, 300],
          [0, 300],
        ],
        closed: true,
        curves: [false, false, false, false],
      }),
      line({
        id: "inner",
        points: [
          [100, 100],
          [200, 100],
          [200, 200],
          [100, 200],
        ],
        closed: true,
        curves: [false, false, false, false],
      }),
      fill({ id: "f", anchor: [50, 50], color: "#ff0000" }),
    ],
  });
}

/** Half an em per character, plus the label's letter spacing. */
const measure: CoverMeasure = (item) => (text) =>
  text.length * item.size * 0.5 + text.length * item.letterSpacing;

function parseSvg(markup: string): Document {
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  expect(parsed.querySelector("parsererror")).toBeNull();
  return parsed;
}

function parseFragment(markup: string): Document {
  return parseSvg(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`);
}

function one(root: Document | Element, selector: string): Element {
  const found = root.querySelector(selector);
  expect(found).not.toBeNull();
  return found as Element;
}

describe("coverLabelLayout()", () => {
  it("wraps a fixed label and uses Fabric's vertical metrics", () => {
    const item = label({ text: "aaa bbb ccc", width: 80, size: 40, lineHeight: 1.2 });
    const result = coverLabelLayout(item, measure(item));
    expect(result.lines).toEqual(["aaa", "bbb", "ccc"]);
    expect(result.width).toBe(80);
    expect(result.height).toBe(2 * (40 * 1.2) + FABRIC_LINE_HEIGHT_FACTOR * 40);
    expect(FABRIC_LINE_HEIGHT_FACTOR).toBe(1.13);
    expect(FABRIC_BASELINE_FACTOR).toBe(0.879);
  });

  it("takes an auto label's width from the measure", () => {
    const item = label({ text: "Hi", sizing: "auto", width: 1 });
    const result = coverLabelLayout(item, measure(item));
    expect(result.lines).toEqual(["Hi"]);
    expect(result.width).toBe(40);
    expect(result.height).toBe(FABRIC_LINE_HEIGHT_FACTOR * 40);
  });

  it("keeps a bent one-line label on one line even in a narrow box", () => {
    const item = label({ text: "aaa bbb", width: 80, bend: 12 });
    const result = coverLabelLayout(item, measure(item));
    expect(result.lines).toEqual(["aaa bbb"]);
    expect(result.width).toBeGreaterThan(80);
  });
});

describe("coverLayerSvg() labels", () => {
  it("draws one tspan per line at the Fabric baselines with the label's type style", () => {
    const item = label({ text: "one\ntwo", size: 40, lineHeight: 1.2, align: "center" });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const text = one(parsed, "text");
    expect(text.getAttribute("font-family")).toBe("'Georgia', serif");
    expect(text.getAttribute("font-size")).toBe("40");
    expect(text.getAttribute("font-weight")).toBe("normal");
    expect(text.getAttribute("font-style")).toBe("normal");
    expect(text.getAttribute("letter-spacing")).toBe("0");
    expect(text.getAttribute("text-anchor")).toBe("middle");
    expect(text.getAttribute("fill")).toBe("#ffffff");
    const tspans = [...parsed.querySelectorAll("tspan")];
    expect(tspans.map((node) => node.textContent)).toEqual(["one", "two"]);
    expect(tspans.map((node) => Number(node.getAttribute("x")))).toEqual([210, 210]);
    expect(tspans.map((node) => Number(node.getAttribute("y")))).toEqual([
      20 + FABRIC_BASELINE_FACTOR * 40,
      20 + 48 + FABRIC_BASELINE_FACTOR * 40,
    ]);
    // Baseline sits below the box top, the way Fabric's text does.
    expect(FABRIC_BASELINE_FACTOR).toBeGreaterThan(0);
    expect(FABRIC_BASELINE_FACTOR).toBeLessThan(1);
  });

  it("quotes each family and appends its generic fallback", () => {
    const cases = [
      ["Georgia", "serif"],
      ["Times New Roman", "serif"],
      ["Garamond", "serif"],
      ["Arial", "sans-serif"],
      ["Helvetica", "sans-serif"],
      ["Verdana", "sans-serif"],
      ["Trebuchet MS", "sans-serif"],
      ["Impact", "sans-serif"],
      ["Courier New", "monospace"],
    ] as const;
    for (const [font, fallback] of cases) {
      expect(coverFontFallback(font)).toBe(fallback);
      const text = one(parseFragment(coverLayerSvg(label({ font }), measure, images)), "text");
      expect(text.getAttribute("font-family")).toBe(`'${font}', ${fallback}`);
    }
  });

  it("measures a Label in the same fallback family the SVG draws it in", () => {
    // Without the generic family, a missing system font measures in the canvas
    // default (serif) while the SVG draws in sans-serif: the box came out up to
    // 8% narrower than the drawn text in Chromium and WebKitGTK (#1113).
    const fonts: string[] = [];
    const ctx = {
      set font(value: string) {
        fonts.push(value);
      },
      measureText: (line: string) => ({ width: line.length * 10 }),
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    onTestFinished(() => getContext.mockRestore());
    const width = browserCoverMeasure(
      label({ font: "Trebuchet MS", weight: "bold", italic: true, size: 48, letterSpacing: 2 })
    )("Harbour");
    expect(fonts).toEqual([`italic bold 48px "Trebuchet MS", sans-serif`]);
    expect(width).toBe(7 * 10 + 7 * 2);
  });

  it("anchors and places text by align", () => {
    for (const [align, x, anchor] of [
      ["left", 10, "start"],
      ["center", 60, "middle"],
      ["right", 110, "end"],
    ] as const) {
      const item = label({ text: "ab", width: 100, align });
      const text = one(parseFragment(coverLayerSvg(item, measure, images)), "text");
      expect(text.getAttribute("text-anchor")).toBe(anchor);
      expect(Number(one(text, "tspan").getAttribute("x"))).toBe(x);
    }
  });

  it("aligns an auto Label within its laid-out width, not the stored one", () => {
    const item = label({ text: "ab", width: 100, sizing: "auto", align: "right" });
    const text = one(parseFragment(coverLayerSvg(item, measure, images)), "text");
    // The fake measure gives 0.5 * size per character: 2 * 20 = 40.
    expect(Number(one(text, "tspan").getAttribute("x"))).toBe(50);
  });

  it("carries opacity and rotation about the box centre, and skips hidden layers", () => {
    const item = label({ rotation: 30, opacity: 0.5, width: 100, height: 60 });
    const group = one(parseFragment(coverLayerSvg(item, measure, images)), "g");
    expect(group.getAttribute("data-layer-id")).toBe("layer-1");
    expect(group.getAttribute("opacity")).toBe("0.5");
    expect(group.getAttribute("transform")).toBe("rotate(30 60 50)");
    expect(coverLayerSvg(label({ hidden: true }), measure)).toBe("");
  });

  it("writes an italic, bold label's font and letter spacing", () => {
    const item = label({
      text: "A B",
      weight: "bold",
      italic: true,
      letterSpacing: 3,
    });
    const text = one(parseFragment(coverLayerSvg(item, measure, images)), "text");
    expect(text.getAttribute("font-weight")).toBe("bold");
    expect(text.getAttribute("font-style")).toBe("italic");
    expect(text.getAttribute("letter-spacing")).toBe("3");
  });

  it("resolves a linear paint with sorted stops in object bounding box units", () => {
    const item = label({
      fill: {
        type: "linear-gradient",
        angle: 90,
        stops: [
          { offset: 1, color: "#ffffff" },
          { offset: 0, color: "#000000" },
        ],
      },
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const gradient = one(parsed, "defs linearGradient");
    expect(gradient.getAttribute("gradientUnits")).toBe("objectBoundingBox");
    expect(Number(gradient.getAttribute("x1"))).toBeCloseTo(0.5);
    expect(Number(gradient.getAttribute("y1"))).toBeCloseTo(0);
    expect(Number(gradient.getAttribute("x2"))).toBeCloseTo(0.5);
    expect(Number(gradient.getAttribute("y2"))).toBeCloseTo(1);
    const stops = [...gradient.querySelectorAll("stop")];
    expect(stops.map((node) => node.getAttribute("offset"))).toEqual(["0", "1"]);
    expect(stops.map((node) => node.getAttribute("stop-color"))).toEqual(["#000000", "#ffffff"]);
    expect(one(parsed, "text").getAttribute("fill")).toBe("url(#cover-layer-1-paint)");
  });

  it("resolves a radial paint with sorted stops in object bounding box units", () => {
    const item = label({
      fill: {
        type: "radial-gradient",
        cx: 0.25,
        cy: 0.75,
        r: 0.4,
        stops: [
          { offset: 0.8, color: "red" },
          { offset: 0.2, color: "blue" },
        ],
      },
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const gradient = one(parsed, "defs radialGradient");
    expect(gradient.getAttribute("gradientUnits")).toBe("objectBoundingBox");
    for (const [name, value] of [
      ["cx", 0.25],
      ["cy", 0.75],
      ["r", 0.4],
      ["fx", 0.25],
      ["fy", 0.75],
    ] as const) {
      expect(Number(gradient.getAttribute(name))).toBeCloseTo(value);
    }
    expect(
      [...gradient.querySelectorAll("stop")].map((node) => node.getAttribute("stop-color"))
    ).toEqual(["blue", "red"]);
    expect(one(parsed, "text").getAttribute("fill")).toBe("url(#cover-layer-1-paint)");
  });

  it("strokes the text and paints a shadow through a filter", () => {
    const item = label({
      stroke: { color: "#000000", width: 3 },
      shadow: { color: "rgba(0,0,0,0.4)", blur: 8, offsetX: 2, offsetY: 4 },
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const text = one(parsed, "text");
    expect(text.getAttribute("stroke")).toBe("#000000");
    expect(text.getAttribute("stroke-width")).toBe("3");
    expect(text.getAttribute("filter")).toBe("url(#cover-layer-1-shadow)");
    const shadow = one(parsed, "defs filter feDropShadow");
    expect(shadow.getAttribute("dx")).toBe("2");
    expect(shadow.getAttribute("dy")).toBe("4");
    expect(shadow.getAttribute("stdDeviation")).toBe("4");
    expect(shadow.getAttribute("flood-color")).toBe("rgba(0,0,0,0.4)");
  });

  it("omits a zero-width stroke", () => {
    const item = label({ stroke: { color: "#000000", width: 0 } });
    const text = one(parseFragment(coverLayerSvg(item, measure, images)), "text");
    expect(text.hasAttribute("stroke")).toBe(false);
  });
});

describe("coverLayerSvg() bent labels", () => {
  it("draws one textPath along a translated bend path", () => {
    const item = label({ text: "Curve", x: 5, y: 7, width: 200, size: 40, bend: 10 });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const path = one(parsed, "defs path");
    expect(path.getAttribute("d")).toBe(labelBendPath(200, 10, 10 + 0.35 * 40));
    expect(path.getAttribute("transform")).toBe("translate(5 7)");
    const pathText = one(parsed, "textPath");
    expect(pathText.getAttribute("href")).toBe("#cover-layer-1-path");
    expect(pathText.getAttribute("startOffset")).toBe("50%");
    expect(pathText.getAttribute("text-anchor")).toBe("middle");
    expect(pathText.textContent).toBe("Curve");
    const text = one(parsed, "text");
    expect(text.hasAttribute("x")).toBe(false);
    expect(text.hasAttribute("y")).toBe(false);
    expect(parsed.querySelectorAll("tspan").length).toBe(0);
  });
});

describe("coverLayerSvg() pictures", () => {
  it("stretches the picture into the box and turns about the centre", () => {
    const item = picture({ rotation: 15 });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const image = one(parsed, "image");
    expect(image.getAttribute("href")).toBe(images[item.image]);
    expect(Number(image.getAttribute("x"))).toBe(10);
    expect(Number(image.getAttribute("y"))).toBe(20);
    expect(Number(image.getAttribute("width"))).toBe(200);
    expect(Number(image.getAttribute("height"))).toBe(100);
    expect(image.getAttribute("preserveAspectRatio")).toBe("none");
    expect(one(parsed, "g").getAttribute("transform")).toBe("rotate(15 110 70)");
  });

  it("writes each non-zero picture filter part", () => {
    const item = picture({
      filters: { brightness: 0.2, contrast: 0.5, saturation: -0.3, blur: 2 },
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const filter = one(parsed, "defs filter");
    const transfers = [...filter.querySelectorAll("feComponentTransfer")];
    expect(transfers.length).toBe(2);
    const brightness = one(transfers[0], "feFuncR");
    expect(brightness.getAttribute("slope")).toBe("1");
    expect(Number(brightness.getAttribute("intercept"))).toBeCloseTo(0.2);
    expect(transfers[0].querySelectorAll("feFuncG").length).toBe(1);
    expect(transfers[0].querySelectorAll("feFuncB").length).toBe(1);
    const c = 0.5 * 255;
    const slope = (259 * (c + 255)) / (255 * (259 - c));
    const contrast = one(transfers[1], "feFuncR");
    expect(Number(contrast.getAttribute("slope"))).toBeCloseTo(slope, 3);
    expect(Number(contrast.getAttribute("intercept"))).toBeCloseTo(0.5 - 0.5 * slope, 3);
    const matrix = one(filter, "feColorMatrix");
    expect(matrix.getAttribute("type")).toBe("saturate");
    expect(Number(matrix.getAttribute("values"))).toBeCloseTo(0.7);
    const blur = one(filter, "feGaussianBlur");
    expect(Number(blur.getAttribute("stdDeviation"))).toBeCloseTo((2 * 200) / 20);
    expect(one(parsed, "image").getAttribute("filter")).toBe("url(#cover-layer-1-filter)");
  });

  it("skips zero filter parts and a picture whose image id is missing", () => {
    const noFilters = picture({
      filters: { brightness: 0, contrast: 0, saturation: 0, blur: 0 },
    });
    const parsed = parseFragment(coverLayerSvg(noFilters, measure, images));
    expect(parsed.querySelector("defs filter")).toBeNull();
    expect(one(parsed, "image").hasAttribute("filter")).toBe(false);
    expect(coverLayerSvg(picture({ image: "missing" }), measure, images)).toBe("");
  });
});

describe("coverLayerSvg() shapes and lines", () => {
  it("draws a rectangle with a rounded fill and stroke", () => {
    const item = shape({
      fill: { type: "solid", color: "#ff0000" },
      stroke: { color: "#000000", width: 4 },
      rotation: 10,
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const rect = one(parsed, "rect");
    expect(rect.getAttribute("rx")).toBe("8");
    expect(rect.getAttribute("ry")).toBe("8");
    expect(rect.getAttribute("width")).toBe("200");
    expect(rect.getAttribute("height")).toBe("100");
    expect(rect.getAttribute("fill")).toBe("#ff0000");
    expect(rect.getAttribute("stroke")).toBe("#000000");
    expect(rect.getAttribute("stroke-width")).toBe("4");
    expect(one(parsed, "g").getAttribute("transform")).toBe("rotate(10 110 70)");
  });

  it("draws an ellipse centred in its box", () => {
    const item = shape({ shape: "ellipse" });
    const ellipse = one(parseFragment(coverLayerSvg(item, measure, images)), "ellipse");
    expect(Number(ellipse.getAttribute("cx"))).toBe(110);
    expect(Number(ellipse.getAttribute("cy"))).toBe(70);
    expect(Number(ellipse.getAttribute("rx"))).toBe(100);
    expect(Number(ellipse.getAttribute("ry"))).toBe(50);
  });

  it("draws a line path through every point without a box transform", () => {
    const item = line();
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    const path = one(parsed, "path");
    expect(path.getAttribute("d")).toBe("M 1 2 L 3 4 L 5 6");
    expect(path.getAttribute("fill")).toBe("none");
    expect(path.getAttribute("stroke")).toBe("#abcdef");
    expect(path.getAttribute("stroke-width")).toBe("2");
    expect(path.getAttribute("stroke-linecap")).toBe("round");
    expect(one(parsed, "g").hasAttribute("transform")).toBe(false);
  });

  it("closes a closed line and curves the segments its flags mark", () => {
    const closed = line({
      closed: true,
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      curves: [false, true, false],
    });
    const path = one(parseFragment(coverLayerSvg(closed, measure, images)), "path");
    expect(path.getAttribute("d")).toMatch(/ Z$/);
    expect(path.getAttribute("d")).toContain(" C ");
  });

  it("draws a Fill's face and holes as one evenodd path in its colour", () => {
    const parsed = parseFragment(
      coverLayerSvg(fill({ id: "f" }), measure, images, coverFillFaces(ringScene()))
    );
    const path = one(parsed, "path");
    expect(path.getAttribute("fill")).toBe("#ff0000");
    expect(path.getAttribute("fill-rule")).toBe("evenodd");
    expect(path.getAttribute("d")?.match(/M/g) ?? []).toHaveLength(2);
    expect(path.getAttribute("d")).toMatch(/ Z.* Z$/);
    expect(one(parsed, "g").getAttribute("data-layer-id")).toBe("f");
  });

  it("draws nothing for a Fill whose anchor lies outside every face", () => {
    expect(coverLayerSvg(fill(), measure, images, new Map())).toBe("");
    expect(
      coverLayerSvg(fill({ id: "missing" }), measure, images, coverFillFaces(ringScene()))
    ).toBe("");
  });
});

describe("coverBackgroundSvg() and coverSceneSvg()", () => {
  it("computes the faces once and draws each Fill in the scene", () => {
    const parsed = parseSvg(coverSceneSvg(ringScene(), measure));
    const paths = [...parsed.querySelectorAll('g[data-layer-id="f"] path')];
    expect(paths).toHaveLength(1);
    expect(paths[0].getAttribute("fill-rule")).toBe("evenodd");
    expect(paths[0].getAttribute("fill")).toBe("#ff0000");
  });

  it("draws a solid background as a full-page rect", () => {
    const rect = one(parseSvg(coverSceneSvg(scene(), measure)), "svg > rect");
    expect(rect.getAttribute("width")).toBe("1200");
    expect(rect.getAttribute("height")).toBe("1800");
    expect(rect.getAttribute("fill")).toBe("#111111");
  });

  it("sizes a linear background gradient to the document in user space", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          background: {
            type: "linear-gradient",
            angle: 90,
            stops: [
              { offset: 1, color: "white" },
              { offset: 0, color: "black" },
            ],
          },
        }),
        measure
      )
    );
    const gradient = one(parsed, "defs linearGradient");
    expect(gradient.getAttribute("gradientUnits")).toBe("userSpaceOnUse");
    expect(Number(gradient.getAttribute("x1"))).toBeCloseTo(600);
    expect(Number(gradient.getAttribute("y1"))).toBeCloseTo(0);
    expect(Number(gradient.getAttribute("x2"))).toBeCloseTo(600);
    expect(Number(gradient.getAttribute("y2"))).toBeCloseTo(1800);
    expect(
      [...gradient.querySelectorAll("stop")].map((node) => node.getAttribute("offset"))
    ).toEqual(["0", "1"]);
  });

  it("sizes a radial background gradient to the document in user space", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          background: {
            type: "radial-gradient",
            cx: 0.25,
            cy: 0.5,
            r: 0.75,
            stops: [{ offset: 0, color: "white" }],
          },
        }),
        measure
      )
    );
    const gradient = one(parsed, "defs radialGradient");
    expect(gradient.getAttribute("gradientUnits")).toBe("userSpaceOnUse");
    for (const [name, value] of [
      ["cx", 300],
      ["cy", 900],
      ["r", 1350],
      ["fx", 300],
      ["fy", 900],
    ] as const) {
      expect(Number(gradient.getAttribute(name))).toBeCloseTo(value);
    }
  });

  it("fits a background image the way Fabric anchors it", () => {
    for (const [fit, ratio] of [
      ["cover", "xMinYMin slice"],
      ["contain", "xMinYMin meet"],
      ["stretch", "none"],
    ] as const) {
      const parsed = parseSvg(
        coverSceneSvg(
          scene({
            background: {
              type: "image",
              image: "bg",
              fit,
              opacity: 0.4,
            },
            images: { bg: "data:image/png;base64,BBB" },
          }),
          measure
        )
      );
      const image = one(parsed, "svg > image");
      expect(image.getAttribute("href")).toBe("data:image/png;base64,BBB");
      expect(image.getAttribute("preserveAspectRatio")).toBe(ratio);
      expect(image.getAttribute("x")).toBe("0");
      expect(image.getAttribute("y")).toBe("0");
      expect(image.getAttribute("width")).toBe("1200");
      expect(image.getAttribute("height")).toBe("1800");
      expect(image.getAttribute("opacity")).toBe("0.4");
    }
  });

  it("applies background filters with the same builder pictures use", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          background: {
            type: "image",
            image: "bg",
            fit: "cover",
            opacity: 1,
            filters: { brightness: 0, contrast: 0, saturation: -0.5, blur: 2 },
          },
          images: { bg: "data:image/png;base64,BBB" },
        }),
        measure
      )
    );
    const image = one(parsed, "svg > image");
    expect(image.getAttribute("filter")).toBe("url(#cover-background-filter)");
    const filter = one(parsed, "defs filter");
    expect(Number(one(filter, "feColorMatrix").getAttribute("values"))).toBeCloseTo(0.5);
    expect(Number(one(filter, "feGaussianBlur").getAttribute("stdDeviation"))).toBeCloseTo(
      (2 * 1800) / 20
    );
  });

  it("falls back to the default rect when the background image id is missing", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          background: { type: "image", image: "missing", fit: "cover", opacity: 1 },
        }),
        measure
      )
    );
    expect(parsed.querySelector("svg > image")).toBeNull();
    expect(one(parsed, "svg > rect").getAttribute("fill")).toBe("#1a1a2e");
  });

  it("writes a standalone svg with the background then the layers in order", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          layers: [
            label({ id: "bottom" }),
            picture({ id: "hidden", hidden: true }),
            shape({ id: "top" }),
          ],
        }),
        measure
      )
    );
    const svg = parsed.documentElement;
    expect(svg.getAttribute("xmlns")).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("width")).toBe("1200");
    expect(svg.getAttribute("height")).toBe("1800");
    expect(svg.getAttribute("viewBox")).toBe("0 0 1200 1800");
    expect(svg.firstElementChild?.tagName).toBe("rect");
    expect(
      [...svg.querySelectorAll("g[data-layer-id]")].map((node) =>
        node.getAttribute("data-layer-id")
      )
    ).toEqual(["bottom", "top"]);
  });

  it("escapes text and attribute values", () => {
    const special = `A & B < C > D " E ' F`;
    const item = label({
      id: `id-"&'`,
      text: special,
      width: 1000,
      fill: { type: "solid", color: "r&b" },
    });
    const parsed = parseFragment(coverLayerSvg(item, measure, images));
    expect(one(parsed, "g").getAttribute("data-layer-id")).toBe(`id-"&'`);
    expect(one(parsed, "tspan").textContent).toBe(special);
    expect(one(parsed, "text").getAttribute("fill")).toBe("r&b");
  });

  it("gives two layers' defs distinct ids", () => {
    const parsed = parseSvg(
      coverSceneSvg(
        scene({
          layers: [
            label({
              id: "first",
              fill: { type: "linear-gradient", angle: 0, stops: [{ offset: 0, color: "red" }] },
            }),
            label({
              id: "second",
              fill: { type: "linear-gradient", angle: 0, stops: [{ offset: 0, color: "blue" }] },
            }),
          ],
        }),
        measure
      )
    );
    const ids = [...parsed.querySelectorAll("defs [id]")].map((node) => node.getAttribute("id"));
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("coverFontFamilies()", () => {
  it("returns each v2 label font once, ignoring other layers", () => {
    expect(
      coverFontFamilies(
        scene({
          layers: [
            label({ id: "a", font: "Georgia" }),
            label({ id: "b", font: "Georgia" }),
            picture({ id: "c" }),
            label({ id: "d", font: "Serif" }),
          ],
        })
      )
    ).toEqual(["Georgia", "Serif"]);
  });
});

let failImage = false;

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private source = "";

  get src(): string {
    return this.source;
  }

  set src(value: string) {
    this.source = value;
    queueMicrotask(() => {
      if (failImage) this.onerror?.();
      else this.onload?.();
    });
  }
}

describe("rasterizeCoverSvg()", () => {
  const drawImage = vi.fn();
  const toDataURL = vi.fn(() => "data:image/png;base64,OK");
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toDataURL };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    mockEnsureFontsLoaded.mockReset();
    drawImage.mockClear();
    toDataURL.mockClear();
    failImage = false;
  });

  it("draws the image to a canvas, resolves its data URL, and revokes the object URL", async () => {
    vi.stubGlobal("Image", FakeImage);
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) =>
      tagName === "canvas"
        ? (canvas as unknown as HTMLCanvasElement)
        : createElement(tagName)) as typeof document.createElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="Georgia">Hi</text></svg>`;

    await expect(rasterizeCoverSvg(svg, 120, 180)).resolves.toBe("data:image/png;base64,OK");
    expect(mockEnsureFontsLoaded).toHaveBeenCalledWith(["Georgia"]);
    expect(create).toHaveBeenCalledTimes(1);
    expect((create.mock.calls[0] as unknown as [Blob])[0].type).toBe("image/svg+xml");
    expect(canvas.width).toBe(120);
    expect(canvas.height).toBe(180);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(drawImage.mock.calls[0][0]).toBeInstanceOf(FakeImage);
    expect(drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 120, 180]);
    expect(toDataURL).toHaveBeenCalledWith("image/png");
    expect(revoke).toHaveBeenCalledWith("blob:cover");
  });

  it("loads the escaped font families before rasterizing", async () => {
    vi.stubGlobal("Image", FakeImage);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) =>
      tagName === "canvas"
        ? (canvas as unknown as HTMLCanvasElement)
        : createElement(tagName)) as typeof document.createElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="A &amp; B">Hi</text><text font-family="Georgia">Yo</text><text font-family="A &amp; B">Ho</text></svg>`;

    await rasterizeCoverSvg(svg, 10, 10);
    expect(mockEnsureFontsLoaded).toHaveBeenCalledWith(["A & B", "Georgia"]);
    expect(revoke).toHaveBeenCalledWith("blob:cover");
  });

  it("loads the bare family out of a quoted fallback stack", async () => {
    vi.stubGlobal("Image", FakeImage);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) =>
      tagName === "canvas"
        ? (canvas as unknown as HTMLCanvasElement)
        : createElement(tagName)) as typeof document.createElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="'Courier New', monospace">Hi</text><text font-family="'A &amp; B', serif">Yo</text></svg>`;

    await rasterizeCoverSvg(svg, 10, 10);
    expect(mockEnsureFontsLoaded).toHaveBeenCalledWith(["Courier New", "A & B"]);
    expect(revoke).toHaveBeenCalledWith("blob:cover");
  });

  it("passes an explicit image type and quality to the canvas encoder", async () => {
    vi.stubGlobal("Image", FakeImage);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) =>
      tagName === "canvas"
        ? (canvas as unknown as HTMLCanvasElement)
        : createElement(tagName)) as typeof document.createElement);

    await rasterizeCoverSvg("<svg/>", 10, 10, { type: "image/jpeg", quality: 0.92 });
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.92);
  });

  it("rejects and revokes the object URL when the image fails to load", async () => {
    failImage = true;
    vi.stubGlobal("Image", FakeImage);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    mockEnsureFontsLoaded.mockResolvedValue(undefined);

    await expect(rasterizeCoverSvg("<svg/>", 10, 10)).rejects.toThrow(/Cover SVG/i);
    expect(drawImage).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:cover");
  });
});
