/**
 * The Cover stage's drawing surface (#1113) in jsdom, ported from the Maps
 * Built-in Plugin's `plugins/maibuk-maps/frame.test.ts`: the same behaviors,
 * driven through `createStageSurface` with a fake `StagePort` and the hooks
 * seam (a point converter, because jsdom has no layout, and a screen scale).
 * Each behavior is asserted by what the surface drew and what it posted to the
 * controller. Tests keep the Maps file's order, so the two read side by side.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type TransformGesture as GeometryGesture,
  transformBox as geometryTransformBox,
  type TransformBox,
} from "@/features/covers/editor/geometry";
import type {
  ElementTransformBox,
  FrameToControllerMessage,
  StagePort,
} from "@/features/covers/stage/frame-protocol";
import {
  createStageSurface,
  STAGE_CSS,
  type TransformGesture,
} from "@/features/covers/stage/surface";

/** One `StagePort`: records what the surface posts, delivers scenes. */
class FakePort implements StagePort {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly messages: FrameToControllerMessage[] = [];
  postMessage(message: FrameToControllerMessage): void {
    this.messages.push(message);
  }
  /** Hands the surface one controller -> surface message. */
  deliver(message: unknown): void {
    this.onmessage?.({ data: message });
  }
}

interface Frame {
  port: FakePort;
  surface: HTMLElement;
  cleanups: (() => void)[];
  /**
   * Where page point 0,0 sits on screen. The fake screen matrix maps a client
   * point to page millimetres by subtracting it, so moving it mid-gesture is a
   * host layout shift that moves the stage under a still pointer.
   */
  origin: [number, number];
  /**
   * How many screen pixels one page millimetre spans (#795), which the surface
   * asks for to keep a transform handle the same size on screen at every zoom.
   * A browser answers from the stage's own pixel size; jsdom has no layout,
   * so a test says it, and `null` stands for a document that cannot.
   */
  scale: number | null;
  /** Sends one scene, with the defaults a Select-tool, unzoomed view has. */
  scene(overrides?: Record<string, unknown>): void;
  /**
   * The surface's mirrored copy of the handle maths (#795), which the parity
   * test holds to `geometry.ts`'s results.
   */
  transformBox(gesture: TransformGesture): ElementTransformBox;
}

/** Every mounted surface's cleanup, so a fresh load starts on an empty document. */
const mounted: (() => void)[] = [];

function unmountAll(): void {
  for (const cleanup of mounted.splice(0)) cleanup();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
}

/** Mounts a surface on a fresh stage element, with the stage's stylesheet. */
function loadFrame(options: { label?: string } = {}): Frame {
  unmountAll();
  const style = document.createElement("style");
  style.textContent = STAGE_CSS;
  document.head.append(style);
  const surface = document.createElement("div");
  surface.setAttribute("data-cover-surface", "");
  surface.tabIndex = 0;
  if (options.label !== undefined) surface.setAttribute("aria-label", options.label);
  document.body.append(surface);
  const port = new FakePort();
  const origin: [number, number] = [0, 0];
  const sizes: { scale: number | null } = { scale: 4 };
  let resolveTransformBox: ((gesture: TransformGesture) => ElementTransformBox) | null = null;
  const cleanup = createStageSurface(surface, port, {
    pagePoint: (event) => [event.clientX - origin[0], event.clientY - origin[1]],
    pxPerMm: () => sizes.scale,
    onTransformBox: (resolve) => {
      resolveTransformBox = resolve;
    },
  });
  mounted.push(cleanup);
  return {
    port,
    surface,
    cleanups: [cleanup],
    origin,
    get scale() {
      return sizes.scale;
    },
    set scale(value: number | null) {
      sizes.scale = value;
    },
    scene(overrides = {}) {
      port.deliver({
        kind: "scene",
        widthMm: 200,
        heightMm: 100,
        background: "#d7e6ec",
        elements: [],
        tool: "select",
        zoom: 1,
        panX: 0,
        panY: 0,
        penLabel: PEN_LABEL,
        readout: READOUT,
        ...overrides,
      });
    },
    transformBox(gesture) {
      if (resolveTransformBox === null) throw new Error("the surface registered no handle maths");
      return resolveTransformBox(gesture);
    },
  };
}

/** One pointer event; jsdom has no PointerEvent, and the surface reads no more. */
function pointer(
  target: Element,
  type: string,
  x: number,
  y: number,
  init: MouseEventInit = {}
): void {
  target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, ...init })
  );
}

/** The stage element, which holds focus and hears the keys. */
function stage(): HTMLElement {
  const element = document.querySelector<HTMLElement>("[data-cover-surface]");
  if (element === null) throw new Error("no stage is mounted");
  return element;
}

/** One keydown on the stage, which answers whether the surface kept it. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  stage().dispatchEvent(event);
  return event;
}

/** One keyup on the stage. */
function keyUp(name: string): void {
  stage().dispatchEvent(new KeyboardEvent("keyup", { key: name, bubbles: true }));
}

/** The Pen draft label the controller sends: both plural forms, `{{count}}` to fill. */
const PEN_LABEL = { one: "Pen line, {{count}} point", other: "Pen line, {{count}} points" };

/** The readout chip's text the controller sends: `{{value}}` for the millimetres or degrees. */
const READOUT = {
  size: "{{value}} mm",
  angle: "{{value}}°",
  shape: "{{width}} × {{height}} mm",
  label: "Cap {{size}} mm · {{width}} mm",
};

const shape = (overrides: Record<string, unknown> = {}) => ({
  d: "M 10 10 L 20 20",
  stroke: "#1f2933",
  strokeWidth: 0.6,
  dash: null,
  fill: null,
  opacity: 1,
  ...overrides,
});

const sceneElement = (overrides: Record<string, unknown> = {}) => ({
  id: "e1",
  shapes: [shape()],
  hidden: false,
  locked: false,
  selected: false,
  ...overrides,
});

const svg = (): SVGSVGElement => {
  const element = document.querySelector("svg");
  if (element === null) throw new Error("the surface drew no svg");
  return element;
};

let frame: Frame | null = null;

afterEach(() => {
  unmountAll();
  frame = null;
});

describe("drawing the scene", () => {
  it("draws the page, every visible Layer, and the selection", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({ id: "e1", selected: true }),
        sceneElement({ id: "e2", hidden: true, shapes: [shape({ d: "M 30 30 L 40 40" })] }),
        sceneElement({ id: "e3", locked: true, shapes: [] }),
      ],
    });

    const page = svg();
    expect(page.getAttribute("viewBox")).toBe("0 0 200 100");
    expect(page.getAttribute("data-tool")).toBe("select");
    expect(document.querySelector('[data-testid="cover-page"]')?.getAttribute("fill")).toBe(
      "#d7e6ec"
    );

    // A hidden Layer and one with no shape yet are not drawn; a locked one is.
    const groups = Array.from(document.querySelectorAll("[data-layer-id]"));
    expect(groups.map((group) => group.getAttribute("data-layer-id"))).toEqual(["e1"]);
    const line = groups[0].querySelector("path.cover-line");
    expect(line?.getAttribute("d")).toBe("M 10 10 L 20 20");
    expect(line?.getAttribute("stroke")).toBe("#1f2933");
    expect(groups[0].getAttribute("data-selected")).toBe("true");
    expect(groups[0].querySelector("path.cover-selection")).not.toBeNull();
  });

  it("draws each shape's stroke, width, dash, fill, and opacity", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            shape({ d: "M 1 1 L 2 2", stroke: "#8b1a1a", strokeWidth: 0.9, opacity: 0.6 }),
            shape({ d: "M 3 3 L 4 4", stroke: null, strokeWidth: 0, fill: "#3b6e8f" }),
            shape({ d: "M 5 5 L 6 6", strokeWidth: 0.5, dash: "2 1.2" }),
          ],
        }),
      ],
    });

    const lines = Array.from(document.querySelectorAll("path.cover-line"));
    expect(lines).toHaveLength(3);
    expect(lines[0].getAttribute("stroke")).toBe("#8b1a1a");
    expect(lines[0].getAttribute("stroke-width")).toBe("0.9");
    expect(lines[0].getAttribute("opacity")).toBe("0.6");
    expect(lines[1].getAttribute("stroke")).toBe("none");
    expect(lines[1].getAttribute("fill")).toBe("#3b6e8f");
    expect(lines[1].getAttribute("stroke-width")).toBeNull();
    expect(lines[2].getAttribute("stroke-dasharray")).toBe("2 1.2");
    expect(lines[2].getAttribute("opacity")).toBeNull();
  });

  it("draws no shape the controller sent without a usable stroke width", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            shape({ d: "M 1 1 L 2 2", strokeWidth: undefined }),
            shape({ d: "M 3 3 L 4 4", strokeWidth: -1 }),
            shape({ d: "M 5 5 L 6 6", stroke: null, strokeWidth: 0, fill: "#3b6e8f" }),
          ],
        }),
      ],
    });

    // Every shape the controller sends carries its width, so a missing one is a
    // malformed primitive and not a guess at 0.6 mm.
    const lines = Array.from(document.querySelectorAll("path.cover-line"));
    expect(lines).toHaveLength(1);
    expect(lines[0].getAttribute("d")).toBe("M 5 5 L 6 6");
    expect(lines[0].getAttribute("fill")).toBe("#3b6e8f");
  });

  it("hit-tests a filled shape by its area, and a stroke by its line", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            shape({ d: "M 3 3 L 4 4", stroke: null, strokeWidth: 0, fill: "#3b6e8f" }),
            shape({ d: "M 5 5 L 6 6" }),
          ],
        }),
      ],
    });

    const hits = Array.from(document.querySelectorAll("path.cover-hit"));
    expect(hits).toHaveLength(2);
    expect(hits[0].getAttribute("data-fill")).toBe("true");
    expect(hits[1].getAttribute("data-fill")).toBeNull();
  });

  it("draws a selected Layer without an outline once the controller clears it", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ selected: true })] });
    expect(document.querySelector("path.cover-selection")).not.toBeNull();

    frame.scene({ elements: [sceneElement()] });
    expect(document.querySelector("path.cover-selection")).toBeNull();
  });

  it("marks a selected fill's area outline only, not its paint or the shapes it scatters", () => {
    frame = loadFrame();
    const area = "M 0 0 L 10 0 L 10 10 Z";
    frame.scene({
      defs: ['<clipPath id="fill-clip-a1"><path d="M 0 0 L 10 0 L 10 10 Z"/></clipPath>'],
      elements: [
        sceneElement({
          selected: true,
          shapes: [
            // The fill's colour and the texture laid over it draw one area.
            shape({ d: area, stroke: null, strokeWidth: 0, fill: "#cbd59f", fillRule: "evenodd" }),
            shape({
              d: area,
              stroke: null,
              strokeWidth: 0,
              fill: "url(#texture-grass)",
              fillRule: "evenodd",
            }),
            // Two scattered shapes, each clipped to the area it sits in.
            shape({
              d: "M -2 -2 L 2 -2 L 2 2 Z",
              transform: "translate(2 2)",
              clip: "fill-clip-a1",
            }),
            shape({
              d: "M -2 -2 L 2 -2 L 2 2 Z",
              transform: "translate(8 8)",
              clip: "fill-clip-a1",
            }),
          ],
        }),
      ],
    });

    // One outline marks the area, whatever paint or scatter it holds; a
    // scattered shape is content inside the area, never an outline of its own.
    const highlights = Array.from(document.querySelectorAll("path.cover-selection"));
    expect(highlights).toHaveLength(1);
    expect(highlights[0].getAttribute("d")).toBe(area);
    expect(highlights[0].getAttribute("transform")).toBeNull();
  });

  it("clips every Layer to the page, as an export crops it, and leaves the live stroke whole", () => {
    frame = loadFrame();
    frame.scene({
      tool: "pencil",
      zoom: 0.5,
      elements: [sceneElement({ id: "e1", shapes: [shape({ d: "M -40 50 L 240 50" })] })],
    });

    const clip = document.querySelector("clipPath#cover-page-clip");
    const rect = clip?.querySelector("rect");
    expect(rect?.getAttribute("width")).toBe("200");
    expect(rect?.getAttribute("height")).toBe("100");
    const element = document.querySelector('[data-layer-id="e1"]');
    expect(element?.closest('[clip-path="url(#cover-page-clip)"]')).not.toBeNull();

    // What the hand is drawing right now still shows past the edge, so the
    // author sees the stroke they are making.
    pointer(svg(), "pointerdown", -30, 20);
    pointer(svg(), "pointermove", -20, 25);
    const live = document.querySelector("path.cover-live");
    expect(live?.closest("[clip-path]") ?? null).toBeNull();
  });

  it("crops and slides the viewBox with zoom and pan", () => {
    frame = loadFrame();
    frame.scene({ zoom: 2, panX: 10, panY: -5 });
    expect(svg().getAttribute("viewBox")).toBe("60 20 100 50");
  });

  it("drops a malformed scene and keeps drawing nothing", () => {
    frame = loadFrame();
    frame.port.deliver({ kind: "scene" });
    frame.port.deliver({ kind: "scene", widthMm: 0, heightMm: 100 });
    frame.port.deliver("nonsense");
    expect(document.querySelector("svg")).toBeNull();
  });
});

describe("the scene's definitions", () => {
  it("draws the patterns, Clip Paths, and filters the controller sends", () => {
    frame = loadFrame();
    frame.scene({
      defs: [
        '<pattern id="texture-grass" patternUnits="userSpaceOnUse" width="4" height="4"><path d="M 0.6 3.6 L 1.2 1.7"/></pattern>',
        '<clipPath id="fill-clip-a1"><path d="M 0 0 L 10 0 L 10 10 Z" clip-rule="evenodd"/></clipPath>',
        '<filter id="soft-edge-b2" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="-5" y="-5" width="30" height="30"><feGaussianBlur stdDeviation="2"/></filter>',
      ],
      elements: [
        sceneElement({
          filter: "soft-edge-b2",
          shapes: [
            shape({
              d: "M 0 0 L 10 0 L 10 10 Z",
              stroke: null,
              strokeWidth: 0,
              fill: "url(#texture-grass)",
            }),
          ],
        }),
      ],
    });

    const defs = document.querySelector("defs");
    expect(defs?.querySelector("pattern#texture-grass")).not.toBeNull();
    expect(defs?.querySelector("clipPath#fill-clip-a1 path")?.getAttribute("clip-rule")).toBe(
      "evenodd"
    );
    const blur = defs?.querySelector("filter#soft-edge-b2 feGaussianBlur");
    expect(blur?.getAttribute("stdDeviation")).toBe("2");
    expect(
      defs?.querySelector("filter#soft-edge-b2")?.getAttribute("color-interpolation-filters")
    ).toBe("sRGB");

    // The Layer's art draws through its filter, in the texture it references.
    const group = document.querySelector('g[data-layer-id="e1"]');
    const filtered = group?.querySelector('g[filter="url(#soft-edge-b2)"]');
    expect(filtered?.querySelector("path.cover-line")?.getAttribute("fill")).toBe(
      "url(#texture-grass)"
    );
  });

  it("draws no definitions for a scene that references none", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement()] });

    expect(document.querySelector("defs")).toBeNull();
    expect(document.querySelector("[filter]")).toBeNull();
  });

  it("drops a filter id a scene could write an attribute of its own into", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ filter: 'x" onload="alert(1)' })],
    });

    expect(document.querySelector("[filter]")).toBeNull();
  });

  it("draws a scattered shape's Clip Path on a group, where its transform cannot move the clip", () => {
    frame = loadFrame();
    const area = "M 0 0 L 10 0 L 10 10 Z";
    frame.scene({
      defs: ['<clipPath id="fill-clip-a1"><path d="M 0 0 L 10 0 L 10 10 Z"/></clipPath>'],
      elements: [
        sceneElement({
          shapes: [
            shape({ d: area, stroke: null, strokeWidth: 0, fill: "#cbd59f" }),
            shape({
              d: "M -2 -2 L 2 -2 L 2 2 Z",
              transform: "translate(5 5) scale(0.5)",
              clip: "fill-clip-a1",
            }),
          ],
        }),
      ],
    });

    const group = document.querySelector('g[data-layer-id="e1"]');
    // The fill's own paint draws in page space, so it takes no clip and sits
    // outside every clip group.
    expect(group?.querySelector(":scope > path.cover-line")?.getAttribute("d")).toBe(area);

    // The scattered art and its hit target both draw inside a group that
    // carries the Clip Path: SVG applies a clip in the user space of the
    // element that references it, so a clip on the transformed path itself
    // would move the clip with the art and cut the shape away.
    const clipGroups = group?.querySelectorAll('g[clip-path="url(#fill-clip-a1)"]') ?? [];
    expect(clipGroups).toHaveLength(2);
    const clipped = Array.from(clipGroups).flatMap((clipGroup) =>
      Array.from(clipGroup.querySelectorAll("path"))
    );
    expect(clipped).toHaveLength(2);
    for (const path of clipped) {
      expect(path.getAttribute("clip-path")).toBeNull();
      expect(path.getAttribute("transform")).toBe("translate(5 5) scale(0.5)");
    }
  });

  it("drops a clip id a scene could write an attribute of its own into", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ shapes: [shape({ clip: 'x" onload="alert(1)' })] })],
    });

    // Only the page's own clip is drawn; the scene's id never reaches an attribute.
    const clips = Array.from(document.querySelectorAll("[clip-path]"));
    expect(clips.map((node) => node.getAttribute("clip-path"))).toEqual(["url(#cover-page-clip)"]);
  });
});

describe("text shapes", () => {
  it("draws a text shape as SVG text and honours a shape's own transform", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            shape({ transform: "translate(100 50) scale(1.2)" }),
            {
              text: "200 km",
              x: 40,
              y: 60,
              size: 3,
              fill: "#1f2933",
              font: "Inter",
              anchor: "end",
              transform: "translate(100 50)",
            },
          ],
        }),
      ],
    });

    const line = document.querySelector("path.cover-line");
    expect(line?.getAttribute("transform")).toBe("translate(100 50) scale(1.2)");

    const text = document.querySelector("text");
    expect(text?.textContent).toBe("200 km");
    expect(text?.getAttribute("x")).toBe("40");
    expect(text?.getAttribute("y")).toBe("60");
    expect(text?.getAttribute("font-size")).toBe("3");
    expect(text?.getAttribute("font-family")).toBe("Inter");
    expect(text?.getAttribute("fill")).toBe("#1f2933");
    expect(text?.getAttribute("text-anchor")).toBe("end");
    expect(text?.getAttribute("transform")).toBe("translate(100 50)");
  });

  it("drops a text shape with no place, no size, or no colour", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            { text: "0", y: 10, size: 2, fill: "#1f2933", anchor: "start" },
            { text: "0", x: 1, y: 10, size: 0, fill: "#1f2933", anchor: "start" },
            { text: "0", x: 1, y: 10, size: 2, anchor: "start" },
          ],
        }),
      ],
    });

    expect(document.querySelector("text")).toBeNull();
    expect(document.querySelector("[data-layer-id]")).toBeNull();
  });
});

describe("text along a baseline", () => {
  /** The baseline the test's label follows: 40 mm wide, its middle lifted 8 mm. */
  const BASELINE = "M 0 30 Q 20 14 40 30";

  /** The label's selectable area, which paints no ink of its own. */
  const labelHit = () =>
    shape({ d: BASELINE, stroke: null, strokeWidth: 0, fill: null, hitOnly: true });

  /** The label's text, following `BASELINE`, with the halo it is drawn over. */
  const labelText = (overrides: Record<string, unknown> = {}) => ({
    text: "The Reach",
    x: 20,
    y: 30,
    size: 6,
    fill: "#1f2933",
    font: "IM Fell English",
    anchor: "middle",
    letterSpacing: 0.4,
    halo: { color: "#d7e6ec", width: 0.8 },
    path: { id: "label-path-a1", d: BASELINE },
    ...overrides,
  });

  it("draws a label's text along its baseline, which the defs define", () => {
    frame = loadFrame();
    frame.scene({
      defs: [`<path id="label-path-a1" d="${BASELINE}"/>`],
      elements: [sceneElement({ shapes: [labelHit(), labelText()] })],
    });

    expect(document.querySelector("defs path#label-path-a1")?.getAttribute("d")).toBe(BASELINE);
    const text = document.querySelector("text.cover-line");
    expect(text?.getAttribute("text-anchor")).toBe("middle");
    expect(text?.getAttribute("font-family")).toBe("IM Fell English");
    expect(text?.getAttribute("letter-spacing")).toBe("0.4");
    expect(text?.querySelector("textPath")?.getAttribute("href")).toBe("#label-path-a1");
    expect(text?.querySelector("textPath")?.getAttribute("startOffset")).toBe("50%");
    expect(text?.textContent).toBe("The Reach");
    // A text on a path starts from its startOffset. Chromium drops the textPath
    // when the same <text> also carries an x, laying the run out at the origin
    // with nothing painted (#751), so neither copy writes x or y.
    expect(text?.hasAttribute("x")).toBe(false);
    expect(text?.hasAttribute("y")).toBe(false);
  });

  it("draws the halo first, a stroked copy of the same text with no fill", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ shapes: [labelHit(), labelText()] })] });

    const texts = Array.from(document.querySelectorAll("text.cover-line"));
    expect(texts).toHaveLength(2);
    expect(texts[0].getAttribute("stroke")).toBe("#d7e6ec");
    expect(texts[0].getAttribute("fill")).toBe("none");
    expect(texts[0].getAttribute("stroke-width")).toBe("0.8");
    expect(texts[0].querySelector("textPath")).not.toBeNull();
    expect(texts[1].getAttribute("stroke")).toBeNull();
    expect(texts[1].getAttribute("fill")).toBe("#1f2933");
  });

  it("hit-tests a label by its baseline, which the selection outlines", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, shapes: [labelHit(), labelText()] })],
    });

    expect(document.querySelector("path.cover-hit")?.getAttribute("d")).toBe(BASELINE);
    // The hit path is a pointer target, not ink: the label's art is its text.
    expect(document.querySelectorAll("path.cover-line")).toHaveLength(0);
    expect(document.querySelector("path.cover-selection")?.getAttribute("d")).toBe(BASELINE);
  });

  it("draws an empty label's placeholder italic and muted, still picked by its baseline (#798)", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            labelHit(),
            labelText({
              text: "Write your text here",
              placeholder: true,
              opacity: 0.5,
            }),
          ],
        }),
      ],
    });

    // Halo and ink alike are italic and faded, in the label's own font, so the
    // prompt previews how the text will look.
    const texts = Array.from(document.querySelectorAll("text.cover-line"));
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text.textContent?.trim()).toBe("Write your text here");
      expect(text.getAttribute("font-style")).toBe("italic");
      expect(text.getAttribute("opacity")).toBe("0.5");
      expect(text.getAttribute("font-family")).toBe("IM Fell English");
    }

    const hit = document.querySelector('g[data-layer-id="e1"] path.cover-hit');
    if (hit === null) throw new Error("the label drew no hit path");
    pointer(hit, "pointerdown", 20, 30);
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);

    // A label with text carries neither mark.
    frame.scene({ elements: [sceneElement({ shapes: [labelHit(), labelText()] })] });
    for (const text of document.querySelectorAll("text.cover-line")) {
      expect(text.getAttribute("font-style")).toBeNull();
      expect(text.getAttribute("opacity")).toBeNull();
    }
  });

  it("draws a label without its baseline when the scene names an id it could write into", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [labelText({ path: { id: 'x" onload="alert(1)', d: BASELINE } })],
        }),
      ],
    });

    expect(document.querySelector("textPath")).toBeNull();
    expect(document.querySelector("text.cover-line")?.textContent).toBe("The Reach");
  });
});

describe("the Cover Label bend handle", () => {
  /** The baseline a label at (100, 50), 40 mm wide, arching 8 mm draws. */
  const bendLabel = (overrides: Record<string, unknown> = {}) => ({
    x: 100,
    y: 50,
    rotation: 0,
    width: 40,
    bend: 8,
    ...overrides,
  });

  /** The one bend handle the surface drew. */
  const handle = (): Element => {
    const circle = document.querySelector("circle.cover-bend-handle");
    if (circle === null) throw new Error("the surface drew no bend handle");
    return circle;
  };

  /** Where the handle sits, in page millimetres. */
  const apex = (): [string | null, string | null] => [
    handle().getAttribute("cx"),
    handle().getAttribute("cy"),
  ];

  it("draws one handle at the apex of the selected label's curve", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ selected: true, label: bendLabel() })] });

    // The label sits at (100, 50) and arches 8 mm toward the top of the page,
    // so its apex, which the quadratic reaches at its middle, is (100, 42).
    expect(handle().getAttribute("data-bend-handle")).toBe("e1");
    expect(apex()).toEqual(["100", "42"]);
  });

  it("places the handle on the turned curve, and hides it on a locked or hidden label", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, label: bendLabel({ rotation: 90 }) })],
    });
    // A quarter turn clockwise makes the label's arch lift toward page +x.
    expect(apex()).toEqual(["108", "50"]);

    for (const overrides of [{ locked: true }, { hidden: true }]) {
      frame.scene({
        elements: [sceneElement({ selected: true, label: bendLabel(), ...overrides })],
      });
      expect(document.querySelector("circle.cover-bend-handle")).toBeNull();
    }

    frame.scene({ elements: [sceneElement({ label: bendLabel() })] });
    expect(document.querySelector("circle.cover-bend-handle")).toBeNull();
  });

  it("drags the handle into a new bend, previews it, and posts one bendLabel", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });

    pointer(handle(), "pointerdown", 100, 42);
    pointer(svg(), "pointermove", 100, 36);
    // The drag previews live: the handle and the curve follow the pointer.
    expect(apex()).toEqual(["100", "36"]);
    expect(document.querySelector("path.cover-bend-preview")?.getAttribute("d")).toBe(
      "M 80 50 Q 100 22 120 50"
    );
    pointer(svg(), "pointerup", 100, 36);

    // The press shaped the curve: it never picked or moved the label, and the
    // whole drag is one message, so the controller can make it one undo step.
    expect(frame.port.messages).toEqual([{ kind: "bendLabel", id: "e1", bend: 14 }]);
    // The preview holds until the controller answers, so the curve never jumps back.
    expect(apex()).toEqual(["100", "36"]);
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });
    expect(apex()).toEqual(["100", "42"]);
  });

  it("straightens the label when the handle is dragged back to the chord", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });

    pointer(handle(), "pointerdown", 100, 42);
    // A third of a millimetre off the chord is too small to see: it snaps to 0.
    pointer(svg(), "pointermove", 100, 50.3);
    pointer(svg(), "pointerup", 100, 50.3);

    expect(frame.port.messages).toEqual([{ kind: "bendLabel", id: "e1", bend: 0 }]);
  });

  it("still picks and moves the label when the press lands off the handle", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });
    const label = document.querySelector('g[data-layer-id="e1"] path.cover-line');
    if (label === null) throw new Error("the Layer drew no line");

    pointer(label, "pointerdown", 100, 50);
    pointer(svg(), "pointermove", 110, 50);
    pointer(svg(), "pointerup", 110, 50);

    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      { kind: "move", id: "e1", dx: 10, dy: 0 },
    ]);
  });

  it("drops a bend drag the pointer cancels without posting it", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });

    pointer(handle(), "pointerdown", 100, 42);
    pointer(svg(), "pointermove", 100, 36);
    pointer(svg(), "pointercancel", 100, 36);

    expect(frame.port.messages).toEqual([]);
  });

  it("posts nothing when the handle is pressed and released without moving", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, movable: true, label: bendLabel() })],
    });

    // A press on the handle's edge is not a drag: the pointer never travelled
    // past the same threshold a Select drag uses, so the bend stays as it was.
    pointer(handle(), "pointerdown", 100, 44);
    pointer(svg(), "pointerup", 100, 44);

    expect(frame.port.messages).toEqual([]);
  });
});

describe("the Cover Label bend arithmetic", () => {
  /**
   * The Maps model's `labelBaselinePath` and `bendFromPoint` (`maps.ts`),
   * replicated here because the host may not import a Plugin: the surface's
   * handle must sit where that baseline's middle is and post the bend that
   * point gives, so a Cover bend matches a Map one.
   */
  interface Layout {
    id: string;
    x: number;
    y: number;
    rotation: number;
    width: number;
    bend: number;
  }
  const BEND_SNAP_MM = 0.5;
  function baselineMidpoint(label: Layout): [number, number] {
    const angle = (label.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const place = (dx: number, dy: number): [number, number] => [
      label.x + dx * cos - dy * sin,
      label.y + dx * sin + dy * cos,
    ];
    const start = place(-label.width / 2, 0);
    const control = place(0, -2 * label.bend);
    const end = place(label.width / 2, 0);
    return [(start[0] + 2 * control[0] + end[0]) / 4, (start[1] + 2 * control[1] + end[1]) / 4];
  }
  function bendFromPoint(label: Layout, point: [number, number]): number {
    const angle = (label.rotation * Math.PI) / 180;
    const bend = (point[0] - label.x) * Math.sin(angle) - (point[1] - label.y) * Math.cos(angle);
    const rounded = Math.round(bend * 10) / 10;
    return Math.abs(rounded) < BEND_SNAP_MM ? 0 : rounded;
  }

  /** The one bend handle the surface drew. */
  function handle(): Element {
    const circle = document.querySelector("circle.cover-bend-handle");
    if (circle === null) throw new Error("the surface drew no bend handle");
    return circle;
  }

  it("puts the handle at the baseline's apex and posts the bend the model computes from a point", () => {
    const base: Layout = { id: "label", x: 100, y: 50, rotation: 0, width: 40, bend: 8 };
    const cases: Layout[] = [
      base,
      { id: "turned", x: 60, y: 80, rotation: 37, width: 55, bend: -4.5 },
      { id: "leaned", x: 20, y: 20, rotation: -120, width: 30, bend: 12 },
    ];

    for (const one of cases) {
      const current = loadFrame();
      current.scene({
        elements: [sceneElement({ id: one.id, selected: true, movable: true, label: one })],
      });

      // The handle sits on the midpoint of the baseline the model draws.
      const [mx, my] = baselineMidpoint(one);
      const cx = Number(handle().getAttribute("cx"));
      const cy = Number(handle().getAttribute("cy"));
      expect(cx).toBeCloseTo(mx, 1);
      expect(cy).toBeCloseTo(my, 1);

      // Dragging to a point posts the bend the model computes for it.
      const point: [number, number] = [one.x + 13, one.y - 6];
      pointer(handle(), "pointerdown", cx, cy);
      pointer(svg(), "pointermove", point[0], point[1]);
      pointer(svg(), "pointerup", point[0], point[1]);
      expect(current.port.messages).toEqual([
        { kind: "bendLabel", id: one.id, bend: bendFromPoint(one, point) },
      ]);
    }
  });
});

describe("the Insert tool", () => {
  it("posts the page point of a click as one insert message", () => {
    frame = loadFrame();
    frame.scene({ tool: "insert" });
    expect(svg().getAttribute("data-tool")).toBe("insert");

    pointer(svg(), "pointerdown", 40, 30);
    expect(frame.port.messages).toEqual([{ kind: "insert", point: [40, 30] }]);
  });

  it("posts the page point of a Text tool click as the same insert message", () => {
    frame = loadFrame();
    frame.scene({ tool: "text" });
    // The surface keeps the tool the controller named, and knows no label: it
    // reports the spot, and the controller's tool decides what lands there.
    expect(svg().getAttribute("data-tool")).toBe("text");

    pointer(svg(), "pointerdown", 40, 30);
    expect(frame.port.messages).toEqual([{ kind: "insert", point: [40, 30] }]);
  });

  it("keeps the tool's keys out of the surface, so the host still moves the selection", () => {
    frame = loadFrame();
    frame.scene({ tool: "insert" });

    // Insert places with a pointer only; the arrows stay the host's Commands.
    expect(key("ArrowRight").defaultPrevented).toBe(false);
    expect(key("Enter").defaultPrevented).toBe(false);
    expect(frame.port.messages).toEqual([]);
  });

  it("shows the crosshair every placing tool shows, and only Select shows the pointer", () => {
    frame = loadFrame();
    const placing = [
      "pencil",
      "pen",
      "bucket",
      "insert",
      "text",
      "ellipse",
      "rectangle",
      "polygon",
    ];
    for (const tool of placing) {
      frame.scene({ tool });
      expect(getComputedStyle(svg()).cursor, tool).toBe("crosshair");
    }

    frame.scene({ tool: "select" });
    expect(getComputedStyle(svg()).cursor).toBe("default");
  });
});

describe("the Pencil", () => {
  it("reports a finished stroke in page millimetres and shows it live", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil", elements: [sceneElement()] });
    expect(svg().getAttribute("data-tool")).toBe("pencil");

    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointermove", 30, 40);
    expect(document.querySelector("path.cover-live")?.getAttribute("d")).toBe("M 10 20 L 30 40");

    pointer(svg(), "pointerup", 30, 40);
    expect(document.querySelector("path.cover-live")).toBeNull();
    expect(frame.port.messages).toEqual([
      {
        kind: "stroke",
        points: [
          [10, 20],
          [30, 40],
        ],
      },
    ]);
  });

  it("drops a tap that never moved", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });
    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointerup", 10, 20);
    expect(frame.port.messages).toEqual([]);
  });

  it("drops a cancelled stroke", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });
    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointermove", 30, 40);
    pointer(svg(), "pointercancel", 30, 40);
    expect(frame.port.messages).toEqual([]);
    expect(document.querySelector("path.cover-live")).toBeNull();
  });
});

describe("the Area tool", () => {
  it("posts a freehand drag as one closed Area Fill outline and draws it live", () => {
    frame = loadFrame();
    frame.scene({ tool: "area" });
    expect(svg().getAttribute("data-tool")).toBe("area");
    expect(getComputedStyle(svg()).cursor).toBe("crosshair");

    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointermove", 30, 20);
    pointer(svg(), "pointermove", 30, 40);
    expect(document.querySelector("path.cover-live")?.getAttribute("d")).toBe(
      "M 10 20 L 30 20 L 30 40"
    );

    pointer(svg(), "pointerup", 30, 40);
    expect(document.querySelector("path.cover-live")).toBeNull();
    // The controller smooths and closes it exactly as it smooths a Pencil stroke.
    expect(frame.port.messages).toEqual([
      {
        kind: "area",
        points: [
          [10, 20],
          [30, 20],
          [30, 40],
        ],
        curves: [],
        freehand: true,
      },
    ]);
  });

  it("drops a tap that never moved", () => {
    frame = loadFrame();
    frame.scene({ tool: "area" });
    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointerup", 10, 20);
    expect(frame.port.messages).toEqual([]);
  });

  it("draws an outline with the keyboard and closes it on the first point", () => {
    frame = loadFrame();
    frame.scene({ tool: "area" });

    // The crosshair starts at the page centre, 100 by 50 mm.
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 98.5 50 L 101.5 50 M 100 48.5 L 100 51.5"
    );

    // The Area tool keeps every key it handles, so the host's Commands never see it.
    expect(key("Enter").defaultPrevented).toBe(true);
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    key("ArrowRight");
    key("Enter");
    key("ArrowDown");
    key("ArrowDown");
    key("Enter");
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 100.5 52 L 103.5 52 M 102 50.5 L 102 53.5"
    );

    // Back on the first point, Enter closes the outline.
    key("ArrowLeft");
    key("ArrowLeft");
    key("ArrowUp");
    key("ArrowUp");
    expect(key("Enter").defaultPrevented).toBe(true);

    expect(frame.port.messages).toEqual([
      {
        kind: "area",
        points: [
          [100, 50],
          [102, 50],
          [102, 52],
        ],
        curves: [false, false, false],
        freehand: false,
      },
    ]);
    expect(document.querySelector("path.cover-crosshair")).not.toBeNull();
  });

  it("finishes the outline closed with Escape, and drops one that encloses nothing", () => {
    frame = loadFrame();
    frame.scene({ tool: "area" });

    key("Enter");
    key("ArrowRight");
    key("ArrowRight");
    key("Enter");
    key("ArrowDown");
    key("ArrowDown");
    key("Enter");
    expect(key("Backspace").defaultPrevented).toBe(true);
    key("Enter");
    expect(key("Escape").defaultPrevented).toBe(true);

    expect(frame.port.messages).toEqual([
      {
        kind: "area",
        points: [
          [100, 50],
          [102, 50],
          [102, 52],
        ],
        curves: [false, false, false],
        freehand: false,
      },
    ]);

    // One or two points enclose nothing, so Escape keeps no outline at all.
    key("Enter");
    key("ArrowRight");
    key("Enter");
    key("Escape");
    expect(frame.port.messages).toHaveLength(1);
    expect(document.querySelector("path.cover-live")).toBeNull();
  });

  it("leaves the host its own keys, as the Pen does", () => {
    frame = loadFrame();
    frame.scene({ tool: "area" });
    expect(key("p").defaultPrevented).toBe(false);
    expect(key("z", { ctrlKey: true }).defaultPrevented).toBe(false);
  });
});

describe("the Pen", () => {
  it("draws an outline with the keyboard and closes it on the first point", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });
    expect(svg().getAttribute("data-tool")).toBe("pen");

    // The crosshair starts at the page centre, 100 by 50 mm.
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 98.5 50 L 101.5 50 M 100 48.5 L 100 51.5"
    );

    // The Pen keeps every key it handles, so the host's Commands never see it.
    expect(key("Enter").defaultPrevented).toBe(true);
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    expect(key("ArrowRight", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 109.5 50 L 112.5 50 M 111 48.5 L 111 51.5"
    );
    key("Enter");
    key("ArrowDown");
    key("Enter");

    // Back on the first point, Enter closes the line.
    key("ArrowLeft", { shiftKey: true });
    key("ArrowLeft");
    key("ArrowUp");
    expect(key("Enter").defaultPrevented).toBe(true);

    expect(frame.port.messages).toEqual([
      {
        kind: "line",
        points: [
          [100, 50],
          [111, 50],
          [111, 51],
        ],
        curves: [false, false, false],
        closed: true,
      },
    ]);
    expect(document.querySelector("path.cover-crosshair")).not.toBeNull();
  });

  it("names the surface from the label the controller sends, not from English in the surface", () => {
    frame = loadFrame();
    frame.scene({
      tool: "pen",
      penLabel: {
        one: "Línea de pluma: {{count}} punto",
        other: "Línea de pluma: {{count}} puntos",
      },
    });
    const surface = frame.surface;

    // The controller sends both plural forms; the surface picks by the count it holds.
    key("Enter");
    expect(surface.getAttribute("aria-label")).toBe("Línea de pluma: 1 punto");
    key("ArrowRight");
    key("Enter");
    expect(surface.getAttribute("aria-label")).toBe("Línea de pluma: 2 puntos");
    key("Escape");
    expect(surface.hasAttribute("aria-label")).toBe(false);

    // A scene with no label leaves the surface unnamed rather than in English.
    frame.scene({ tool: "pen", penLabel: { one: "", other: "" } });
    key("Enter");
    expect(surface.hasAttribute("aria-label")).toBe(false);
  });

  it("keeps the arrow keys out of the host and forwards the rest", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });
    expect(key("ArrowUp").defaultPrevented).toBe(true);
    // A key the Pen does not handle is still the host's (#760).
    expect(key("p").defaultPrevented).toBe(false);
    expect(key("z", { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it("removes the last point with Backspace and finishes open with Escape", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });
    key("Enter");
    key("ArrowRight");
    key("Enter");
    key("ArrowRight");
    key("Enter");
    expect(key("Backspace").defaultPrevented).toBe(true);
    key("Escape");

    expect(frame.port.messages).toEqual([
      {
        kind: "line",
        points: [
          [100, 50],
          [101, 50],
        ],
        curves: [false],
        closed: false,
      },
    ]);
  });

  it("drops a draft of one point when Escape finishes it", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });
    key("Enter");
    key("Escape");
    expect(frame.port.messages).toEqual([]);
    expect(document.querySelector("path.cover-live")).toBeNull();
  });

  it("draws straight points, curves a Shift+click, and finishes on a double click", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });

    pointer(svg(), "pointerdown", 10, 20);
    pointer(svg(), "pointermove", 20, 30);
    expect(document.querySelector("path.cover-live")?.getAttribute("d")).toBe("M 10 20 L 20 30");

    pointer(svg(), "pointerdown", 30, 40, { shiftKey: true });
    pointer(svg(), "pointerdown", 50, 20);
    pointer(svg(), "dblclick", 50, 20);

    expect(frame.port.messages).toEqual([
      {
        kind: "line",
        points: [
          [10, 20],
          [30, 40],
          [50, 20],
        ],
        curves: [true, false],
        closed: false,
      },
    ]);
    expect(document.querySelector("path.cover-live")).toBeNull();
  });

  it("closes a pointer line on its first point and drops the double click's repeat", () => {
    frame = loadFrame();
    frame.scene({ tool: "pen" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointerdown", 40, 10);
    pointer(svg(), "pointerdown", 40, 40);
    pointer(svg(), "pointerdown", 11, 11);

    expect(frame.port.messages).toEqual([
      {
        kind: "line",
        points: [
          [10, 10],
          [40, 10],
          [40, 40],
        ],
        curves: [false, false, false],
        closed: true,
      },
    ]);

    // A double click lands its second point on the first; only one is kept.
    pointer(svg(), "pointerdown", 60, 60);
    pointer(svg(), "pointerdown", 70, 70);
    pointer(svg(), "pointerdown", 70, 70);
    pointer(svg(), "dblclick", 70, 70);
    expect(frame.port.messages[1]).toEqual({
      kind: "line",
      points: [
        [60, 60],
        [70, 70],
      ],
      curves: [false],
      closed: false,
    });
  });
});

describe("a double click on a Cover Label with the Select tool (#800)", () => {
  /** A label's layout: an 84 mm wide cap at (100, 50), no bend. */
  const labelLayout = {
    x: 100,
    y: 50,
    rotation: 0,
    width: 84,
    bend: 0,
  };

  /** The drawn Layer with the given id, as the surface rendered it. */
  const drawn = (id: string): Element => {
    const element = document.querySelector(`[data-layer-id="${id}"]`);
    if (element === null) throw new Error(`the surface drew no ${id} Layer`);
    return element;
  };

  it("asks the controller to write the text of the label double clicked", () => {
    frame = loadFrame();
    frame.scene({ tool: "select", elements: [sceneElement({ id: "label1", label: labelLayout })] });

    pointer(drawn("label1"), "dblclick", 120, 52);

    expect(frame.port.messages).toEqual([{ kind: "editLabel", id: "label1" }]);
  });

  it("asks for the label when the double click lands on one of its drawn shapes", () => {
    frame = loadFrame();
    frame.scene({ tool: "select", elements: [sceneElement({ id: "label1", label: labelLayout })] });

    const art = drawn("label1").querySelector("path");
    if (art === null) throw new Error("the surface drew no shape for the label");
    pointer(art, "dblclick", 120, 52);

    expect(frame.port.messages).toEqual([{ kind: "editLabel", id: "label1" }]);
  });

  it("posts nothing when the double click lands on a Layer that is not a label", () => {
    frame = loadFrame();
    frame.scene({ tool: "select", elements: [sceneElement({ id: "line1" })] });

    pointer(drawn("line1"), "dblclick", 15, 15);

    expect(frame.port.messages).toEqual([]);
  });

  it("posts nothing for a locked label", () => {
    frame = loadFrame();
    frame.scene({
      tool: "select",
      elements: [sceneElement({ id: "label1", locked: true, label: labelLayout })],
    });

    pointer(drawn("label1"), "dblclick", 120, 52);

    expect(frame.port.messages).toEqual([]);
  });

  it("asks for the label when the double click lands on its bend handle", () => {
    frame = loadFrame();
    frame.scene({
      tool: "select",
      elements: [sceneElement({ id: "label1", selected: true, label: labelLayout })],
    });

    const handle = document.querySelector("[data-bend-handle]");
    if (handle === null) throw new Error("the surface drew no bend handle");
    pointer(handle, "dblclick", 100, 42);

    expect(frame.port.messages).toEqual([{ kind: "editLabel", id: "label1" }]);
  });

  it("finds the label under the pointer when the double click's target is the svg", () => {
    frame = loadFrame();
    frame.scene({ tool: "select", elements: [sceneElement({ id: "label1", label: labelLayout })] });

    // The press's pointer capture retargets the double click to the <svg>. jsdom
    // has no elementFromPoint, so the test stubs one that reports the label.
    const elementFromPoint = vi.fn(() => drawn("label1"));
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: elementFromPoint,
    });
    try {
      pointer(svg(), "dblclick", 120, 52);
    } finally {
      delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint;
    }

    expect(elementFromPoint).toHaveBeenCalledWith(120, 52);
    expect(frame.port.messages).toEqual([{ kind: "editLabel", id: "label1" }]);
  });
});

describe("the Eraser", () => {
  it("sends one erase message for the whole drag, its reach scaled by zoom", () => {
    frame = loadFrame();
    frame.scene({ tool: "eraser", zoom: 2 });
    expect(svg().getAttribute("data-tool")).toBe("eraser");

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 20);
    expect(document.querySelector("path.cover-live")?.getAttribute("d")).toBe("M 10 10 L 20 20");
    pointer(svg(), "pointerup", 20, 20);

    expect(frame.port.messages).toEqual([
      {
        kind: "erase",
        points: [
          [10, 10],
          [20, 20],
        ],
        radiusMm: 1,
      },
    ]);
    expect(document.querySelector("path.cover-live")).toBeNull();
  });

  it("drops a cancelled drag", () => {
    frame = loadFrame();
    frame.scene({ tool: "eraser" });
    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 20);
    pointer(svg(), "pointercancel", 20, 20);
    expect(frame.port.messages).toEqual([]);
  });
});

describe("the Shape tools", () => {
  for (const tool of ["ellipse", "rectangle", "polygon"] as const) {
    it(`previews a ${tool} drag and posts it between its two corners`, () => {
      frame = loadFrame();
      frame.scene({ tool });
      expect(svg().getAttribute("data-tool")).toBe(tool);

      pointer(svg(), "pointerdown", 10, 20);
      pointer(svg(), "pointermove", 50, 40);
      const preview = document.querySelector("path.cover-shape-preview");
      // The outline the controller would draw, closed: a 40 by 20 mm box around (30, 30).
      expect(preview?.getAttribute("d")).toMatch(/^M /);
      expect(preview?.getAttribute("d")).toMatch(/ Z$/);

      pointer(svg(), "pointerup", 50, 40);
      expect(document.querySelector("path.cover-shape-preview")).toBeNull();
      expect(frame.port.messages).toEqual([
        { kind: "shape", shape: tool, start: [10, 20], end: [50, 40], constrain: false },
      ]);
    });
  }

  it("squares the box from the start corner while Shift is held", () => {
    frame = loadFrame();
    frame.scene({ tool: "rectangle" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 50, 30, { shiftKey: true });
    // The drag is 40 mm wide and 20 mm tall, so Shift makes a 40 mm square
    // growing the way the drag went, exactly as `shapeFromCorners` does.
    expect(document.querySelector("path.cover-shape-preview")?.getAttribute("d")).toBe(
      "M 10 10 L 50 10 L 50 50 L 10 50 Z"
    );

    pointer(svg(), "pointerup", 50, 30, { shiftKey: true });
    expect(frame.port.messages).toEqual([
      { kind: "shape", shape: "rectangle", start: [10, 10], end: [50, 30], constrain: true },
    ]);
  });

  it("posts the Shift the preview used, even when it lifts before the pointerup", () => {
    frame = loadFrame();
    frame.scene({ tool: "ellipse" });

    // Shift is down for the move, which squares the preview, and up again
    // before the button lifts: the stored Shape follows the draft's Shift.
    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 50, 30, { shiftKey: true });
    pointer(svg(), "pointerup", 50, 30);

    expect(frame.port.messages).toEqual([
      { kind: "shape", shape: "ellipse", start: [10, 10], end: [50, 30], constrain: true },
    ]);
  });

  it("draws no Shape for a drag shorter than a millimetre on either side", () => {
    frame = loadFrame();
    frame.scene({ tool: "ellipse" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 50, 10.5);
    pointer(svg(), "pointerup", 50, 10.5);

    // A drag a little short on both sides draws nothing either.
    pointer(svg(), "pointerdown", 60, 10);
    pointer(svg(), "pointermove", 60.5, 10.5);
    pointer(svg(), "pointerup", 60.5, 10.5);

    expect(frame.port.messages).toEqual([]);
  });

  it("drops the draft on pointer cancel and on Escape", () => {
    frame = loadFrame();
    frame.scene({ tool: "polygon" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 50, 40);
    pointer(svg(), "pointercancel", 50, 40);
    expect(document.querySelector("path.cover-shape-preview")).toBeNull();
    pointer(svg(), "pointerup", 50, 40);

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 50, 40);
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(document.querySelector("path.cover-shape-preview")).toBeNull();
    pointer(svg(), "pointerup", 50, 40);

    expect(frame.port.messages).toEqual([]);
  });
});

describe("the Bucket", () => {
  it("posts a pour at the page point of a click or tap", () => {
    frame = loadFrame();
    frame.scene({ tool: "bucket" });
    expect(svg().getAttribute("data-tool")).toBe("bucket");

    pointer(svg(), "pointerdown", 40, 30);
    expect(frame.port.messages).toEqual([{ kind: "pour", point: [40, 30] }]);
  });

  it("moves the keyboard crosshair and pours at it with Enter", () => {
    frame = loadFrame();
    frame.scene({ tool: "bucket" });

    // The crosshair starts where the Pen's does: the page centre, 100 by 50 mm.
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 98.5 50 L 101.5 50 M 100 48.5 L 100 51.5"
    );

    // The Bucket keeps the keys it handles, so the host's Commands never see them.
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    expect(document.querySelector("path.cover-crosshair")?.getAttribute("d")).toBe(
      "M 99.5 50 L 102.5 50 M 101 48.5 L 101 51.5"
    );
    expect(key("Enter").defaultPrevented).toBe(true);
    expect(frame.port.messages).toEqual([{ kind: "pour", point: [101, 50] }]);

    // A key the Bucket does not handle is still the host's (#760).
    expect(key("Backspace").defaultPrevented).toBe(false);
    expect(key("p").defaultPrevented).toBe(false);
  });

  it("draws a shape's fill-rule, so a face with a hole shows the hole", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            shape({
              d: "M 0 0 L 40 0 L 40 40 L 0 40 Z M 10 10 L 30 10 L 30 30 L 10 30 Z",
              stroke: null,
              strokeWidth: 0,
              fill: "#c8d5a3",
              fillRule: "evenodd",
            }),
          ],
        }),
      ],
    });

    expect(document.querySelector("path.cover-line")?.getAttribute("fill-rule")).toBe("evenodd");
    expect(document.querySelector("path.cover-hit")?.getAttribute("fill-rule")).toBe("evenodd");

    // A shape without one carries no attribute at all.
    frame.scene({ elements: [sceneElement()] });
    expect(document.querySelector("path.cover-line")?.getAttribute("fill-rule")).toBeNull();
  });
});

describe("the Select tool", () => {
  it("reports the Layer under the pointer, locked ones included", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ locked: true })] });
    const line = document.querySelector('g[data-layer-id="e1"] path.cover-line');
    if (line === null) throw new Error("the Layer drew no line");
    pointer(line, "pointerdown", 12, 12);
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("reports an empty pick for the page around the Layers", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement()] });
    pointer(svg(), "pointerdown", 150, 80);
    expect(frame.port.messages).toEqual([{ kind: "select", id: null }]);
  });

  /** The drawn group of one Layer, whose transform carries the live drag. */
  const group = (id = "e1"): Element => {
    const element = document.querySelector(`g[data-layer-id="${id}"]`);
    if (element === null) throw new Error(`the surface drew no ${id}`);
    return element;
  };
  const lineOf = (id = "e1"): Element => {
    const line = group(id).querySelector("path.cover-line");
    if (line === null) throw new Error(`${id} drew no line`);
    return line;
  };

  it("drags a movable Layer live and posts one move on release", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 20, 15);
    expect(group().getAttribute("transform")).toBe("translate(8 3)");
    expect(group().getAttribute("data-dragging")).toBe("true");
    pointer(svg(), "pointermove", 30, 10);
    expect(group().getAttribute("transform")).toBe("translate(18 -2)");
    pointer(svg(), "pointerup", 30, 10);

    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      { kind: "move", id: "e1", dx: 18, dy: -2 },
    ]);
    // The preview holds until the controller's answer, so the line never jumps back.
    expect(group().getAttribute("transform")).toBe("translate(18 -2)");
    frame.scene({ elements: [sceneElement({ movable: true })] });
    expect(group().getAttribute("transform")).toBeNull();
    expect(group().getAttribute("data-dragging")).toBeNull();
  });

  it("follows the pointer's travel when the host moves the stage mid-drag", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 20, 15);
    expect(group().getAttribute("transform")).toBe("translate(8 3)");
    // The press selected the Layer, the host's Properties panel grew, and
    // the stage now sits 23 px lower under the same pointer: the Layer must
    // keep following the pointer, not jump by the shift.
    frame.origin[1] = 23;
    pointer(svg(), "pointermove", 30, 10);
    expect(group().getAttribute("transform")).toBe("translate(18 -2)");
    pointer(svg(), "pointerup", 30, 10);

    expect(frame.port.messages.at(-1)).toEqual({ kind: "move", id: "e1", dx: 18, dy: -2 });
  });

  it("only selects on a press that never passes the drag threshold", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 12.5, 12.5);
    expect(group().getAttribute("transform")).toBeNull();
    pointer(svg(), "pointerup", 12.5, 12.5);

    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("measures the drag threshold in screen pixels, whatever the zoom", () => {
    for (const zoom of [1, 4]) {
      const current = loadFrame();
      current.scene({ elements: [sceneElement({ movable: true })], zoom });

      // Three pixels is a shaky press; five is a drag, and the Layer jumps
      // to the pointer's whole travel so it stays under the pointer.
      pointer(lineOf(), "pointerdown", 12, 12);
      pointer(svg(), "pointermove", 15, 12);
      expect(group().getAttribute("transform")).toBeNull();
      pointer(svg(), "pointermove", 17, 12);
      expect(group().getAttribute("transform")).toBe("translate(5 0)");
      pointer(svg(), "pointerup", 17, 12);

      expect(current.port.messages).toEqual([
        { kind: "select", id: "e1" },
        { kind: "move", id: "e1", dx: 5, dy: 0 },
      ]);
    }
  });

  /** The snap guide lines the surface drew, in page millimetres. */
  const guides = (): Element[] => [
    ...document.querySelectorAll('[data-testid="cover-snap-guide"]'),
  ];

  it("snaps a dragged Layer to the page's centre lines and draws them", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } })],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 99, 49);
    // The drag is one page millimetre short on each axis: the Layer's centre
    // meets the page's, and the offset carries that one millimetre.
    expect(group().getAttribute("transform")).toBe("translate(95 45)");
    expect(guides().map((line) => line.getAttribute("x1"))).toEqual(["100", "0"]);
    expect(guides().map((line) => line.getAttribute("y1"))).toEqual(["0", "50"]);

    pointer(svg(), "pointerup", 99, 49);
    expect(frame.port.messages.at(-1)).toEqual({ kind: "move", id: "e1", dx: 95, dy: 45 });
    expect(guides()).toEqual([]);
  });

  it("snaps to another Layer's edges as well as the page's", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({ id: "e1", movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } }),
        sceneElement({
          id: "e2",
          shapes: [shape({ d: "M 60 80 L 80 90" })],
          bounds: { x: 60, y: 80, width: 20, height: 10 },
        }),
      ],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 54, 74);
    // The right edge is one millimetre short of e2's left, its bottom edge one
    // short of e2's top, so both land on the other Layer's lines.
    expect(group().getAttribute("transform")).toBe("translate(50 70)");
    expect(guides().map((line) => line.getAttribute("x1"))).toEqual(["60", "0"]);
    expect(guides().map((line) => line.getAttribute("y1"))).toEqual(["0", "80"]);
  });

  it("does not snap to a hidden Layer", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({ id: "e1", movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } }),
        sceneElement({
          id: "e2",
          hidden: true,
          bounds: { x: 60, y: 80, width: 20, height: 10 },
        }),
      ],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 54, 74);
    expect(group().getAttribute("transform")).toBe("translate(49 69)");
    expect(guides()).toEqual([]);
  });

  it("passes freely with Alt held, keeping no guide", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } })],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 99, 49, { altKey: true });
    expect(group().getAttribute("transform")).toBe("translate(94 44)");
    expect(guides()).toEqual([]);
  });

  it("snaps only the axis Shift lets move", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } })],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 99, 49, { shiftKey: true });
    // The drag is horizontal, so the centre snaps on x and y keeps its own
    // place: snapping y would leave the straight line Shift asks for.
    expect(group().getAttribute("transform")).toBe("translate(95 0)");
    expect(guides().map((line) => line.getAttribute("x1"))).toEqual(["100"]);
  });

  it("drops the guide lines when the drag is cancelled", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ movable: true, bounds: { x: 0, y: 0, width: 10, height: 10 } })],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 99, 49);
    expect(guides()).not.toEqual([]);
    key("Escape");
    expect(guides()).toEqual([]);
    expect(group().getAttribute("transform")).toBeNull();
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("ignores a malformed box in the scene and never snaps to it", () => {
    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ movable: true, bounds: { x: 0, y: 0, width: -1, height: 10 } })],
    });

    pointer(lineOf(), "pointerdown", 5, 5);
    pointer(svg(), "pointermove", 99, 49);
    expect(group().getAttribute("transform")).toBe("translate(94 44)");
    expect(guides()).toEqual([]);
  });

  it("ignores a second pointer, and drops the drag when its capture is lost", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });
    const withId = (type: string, x: number, y: number, pointerId: number, target: Element) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
      Object.defineProperty(event, "pointerId", { value: pointerId });
      target.dispatchEvent(event);
    };

    withId("pointerdown", 12, 12, 1, lineOf());
    withId("pointermove", 30, 30, 1, svg());
    // A second finger neither picks nor drags, nor moves the first one's drag.
    withId("pointerdown", 40, 40, 2, lineOf());
    withId("pointermove", 60, 60, 2, svg());
    expect(group().getAttribute("transform")).toBe("translate(18 18)");

    // The engine took the capture away with no pointerup: the drag ends, and
    // the next press drags again instead of being ignored.
    withId("lostpointercapture", 30, 30, 1, svg());
    expect(group().getAttribute("transform")).toBeNull();
    withId("pointerdown", 12, 12, 3, lineOf());
    withId("pointermove", 20, 12, 3, svg());
    withId("pointerup", 20, 12, 3, svg());

    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      { kind: "select", id: "e1" },
      { kind: "move", id: "e1", dx: 8, dy: 0 },
    ]);
  });

  it("constrains the drag to its longer axis while Shift is held, even mid-drag", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 20, 15, { shiftKey: true });
    expect(group().getAttribute("transform")).toBe("translate(8 0)");
    pointer(svg(), "pointermove", 14, 25, { shiftKey: true });
    expect(group().getAttribute("transform")).toBe("translate(0 13)");

    // Letting go of Shift with the pointer still frees the drag at once.
    keyUp("Shift");
    expect(group().getAttribute("transform")).toBe("translate(2 13)");
    // Pressing it again constrains it again, before the pointer moves.
    const shift = key("Shift", { shiftKey: true });
    expect(shift.defaultPrevented).toBe(false);
    expect(group().getAttribute("transform")).toBe("translate(0 13)");

    pointer(svg(), "pointerup", 14, 25, { shiftKey: true });
    expect(frame.port.messages.at(-1)).toEqual({ kind: "move", id: "e1", dx: 0, dy: 13 });
  });

  it("cancels the drag on Escape, restoring the start position and posting no move", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 30, 30);
    const cancel = key("Escape");
    expect(cancel.defaultPrevented).toBe(true);
    expect(group().getAttribute("transform")).toBeNull();
    pointer(svg(), "pointermove", 40, 40);
    pointer(svg(), "pointerup", 40, 40);

    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
    // With no drag in progress, Escape is the host's again.
    expect(key("Escape").defaultPrevented).toBe(false);
  });

  it("drops the drag on pointer cancel", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 30, 30);
    pointer(svg(), "pointercancel", 30, 30);

    expect(group().getAttribute("transform")).toBeNull();
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("never drags a locked or unmovable Layer, though a press still selects it", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({ locked: true, movable: true }),
        sceneElement({ id: "fill", movable: false }),
      ],
    });

    for (const id of ["e1", "fill"]) {
      pointer(lineOf(id), "pointerdown", 12, 12);
      pointer(svg(), "pointermove", 30, 30);
      expect(group(id).getAttribute("transform")).toBeNull();
      pointer(svg(), "pointerup", 30, 30);
    }

    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      { kind: "select", id: "fill" },
    ]);
  });

  it("drops a drag whose Layer a new scene no longer offers to move", () => {
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ movable: true })] });

    pointer(lineOf(), "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 30, 30);
    frame.scene({ elements: [sceneElement({ locked: true, movable: false })] });
    expect(group().getAttribute("transform")).toBeNull();
    pointer(svg(), "pointerup", 30, 30);

    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("needs a scene before it answers a pointer", () => {
    frame = loadFrame();
    pointer(frame.surface, "pointerdown", 5, 5);
    expect(frame.port.messages).toEqual([]);
  });
});

describe("the transform handles (#795)", () => {
  /** The box a selected Layer's handles sit on: 40 by 20 mm about (100, 50). */
  const handleBox = (overrides: Record<string, unknown> = {}) => ({
    box: { x: 100, y: 50, width: 40, height: 20, rotation: 0, ...overrides },
    handles: "corners",
  });

  /** One Layer carrying that box, selected. */
  const selected = (overrides: Record<string, unknown> = {}) =>
    sceneElement({ selected: true, transform: handleBox(), ...overrides });

  /** The overlay the surface drew for the selection. */
  const overlay = (): Element => {
    const group = document.querySelector("g.cover-transform");
    if (group === null) throw new Error("the surface drew no transform handles");
    return group;
  };

  /** One grip the surface drew, under `data-cover-handle`. */
  const grip = (id: string): Element => {
    const element = document.querySelector(`[data-cover-handle="${id}"]`);
    if (element === null) throw new Error(`the surface drew no ${id} grip`);
    return element;
  };

  /** The invisible shape that catches a press on one grip. */
  const target = (id: string): Element => {
    const element = document.querySelector(`[data-cover-handle-hit="${id}"]`);
    if (element === null) throw new Error(`the surface drew no ${id} target`);
    return element;
  };

  /** The middle of a drawn rectangle, in the box's own millimetres. */
  const centre = (element: Element): [number, number] => [
    Number(element.getAttribute("x")) + Number(element.getAttribute("width")) / 2,
    Number(element.getAttribute("y")) + Number(element.getAttribute("height")) / 2,
  ];

  /** Where a `translate(x y)` transform puts an element, in page millimetres. */
  const translated = (element: Element): [number, number] => {
    const match = /^translate\(\s*(-?[\d.]+)\s+(-?[\d.]+)/.exec(
      element.getAttribute("transform") ?? ""
    );
    if (match === null) throw new Error("the element carries no translate");
    return [Number(match[1]), Number(match[2])];
  };

  /** The box the overlay draws around the selection. */
  const outline = (): Element => {
    const element = overlay().querySelector("rect.cover-transform-box");
    if (element === null) throw new Error("the selection drew no box");
    return element;
  };

  /** The selected Layer's own group, where a drag previews the art. */
  const elementGroup = (): Element => {
    const group = document.querySelector('g[data-layer-id="e1"]');
    if (group === null) throw new Error("the Layer drew no group");
    return group;
  };

  /** How many screen pixels wide a drawn rectangle is, at `scale` px per mm. */
  const pixels = (element: Element, scale: number): number =>
    Number(element.getAttribute("width")) * scale;

  /** The cursor a grip shows. */
  const cursor = (id: string): string => (target(id) as SVGElement).style.cursor;

  /** Makes the document report a finger's pointer, for the length of the call. */
  function withCoarsePointer<T>(run: () => T): T {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      return run();
    } finally {
      window.matchMedia = original;
    }
  }

  it("draws the selected Layer's box, a grip on each corner, and the turn grip above it", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    // The box arrives from the controller, so the surface never guesses it from
    // the art: it draws the box as given, in the Layer's own turned frame.
    const group = overlay();
    expect(group.getAttribute("data-transform")).toBe("e1");
    expect(group.getAttribute("transform")).toBe("translate(100 50)");
    const box = group.querySelector("rect.cover-transform-box");
    expect(box?.getAttribute("x")).toBe("-20");
    expect(box?.getAttribute("y")).toBe("-10");
    expect(box?.getAttribute("width")).toBe("40");
    expect(box?.getAttribute("height")).toBe("20");

    // A grip sits on each corner of the box, not on the art it marks.
    expect(
      document.querySelectorAll(
        "[data-cover-handle='nw'], [data-cover-handle='ne'], [data-cover-handle='se'], [data-cover-handle='sw']"
      )
    ).toHaveLength(4);
    expect(centre(grip("nw"))).toEqual([expect.closeTo(-20, 1), expect.closeTo(-10, 1)]);
    expect(centre(grip("se"))).toEqual([expect.closeTo(20, 1), expect.closeTo(10, 1)]);

    // The turn grip is a circle on a stalk above the top edge's middle.
    const turn = grip("rotate");
    expect(turn.tagName.toLowerCase()).toBe("circle");
    expect(Number(turn.getAttribute("cx"))).toBe(0);
    expect(Number(turn.getAttribute("cy"))).toBeLessThan(-10);
    expect(group.querySelector("path.cover-transform-stalk")).not.toBeNull();
  });

  it("hides the box and the bend handle while a Select drag moves the Label", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        selected({
          movable: true,
          label: {
            x: 100,
            y: 50,
            rotation: 0,
            width: 40,
            bend: 0,
            text: "Gulf",
            lines: 1,
            sizing: "auto",
            font: "Cinzel",
            fill: "#000000",
            size: 6,
            letterSpacing: 0,
            lineHeight: 7.2,
            ascent: 0.9,
            descent: 0.3,
            align: "center",
            weight: "normal",
            italic: false,
          },
        }),
      ],
    });
    expect(overlay()).not.toBeNull();
    expect(document.querySelector('[data-testid="cover-handle-bend"]')).not.toBeNull();

    const art = elementGroup().querySelector("path.cover-line");
    if (art === null) throw new Error("the Label drew no ink");
    pointer(art, "pointerdown", 15, 15);
    pointer(svg(), "pointermove", 25, 20);

    // Only the Layer follows the pointer: its box and bend handle wait for it.
    expect(elementGroup().getAttribute("transform")).toBe("translate(10 5)");
    expect(document.querySelector("g.cover-transform")).toBeNull();
    expect(document.querySelector('[data-testid="cover-selection"]')).toBeNull();
    expect(document.querySelector('[data-testid="cover-handle-bend"]')).toBeNull();

    pointer(svg(), "pointerup", 25, 20);
    expect(overlay()).not.toBeNull();
    expect(document.querySelector('[data-testid="cover-handle-bend"]')).not.toBeNull();
  });

  it("turns the box and its grips with the Layer", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ transform: handleBox({ rotation: 30 }) })] });

    expect(overlay().getAttribute("transform")).toBe("translate(100 50) rotate(30)");
    // The grips keep their corners of the box: the frame turns them, not the maths.
    expect(centre(grip("nw"))).toEqual([expect.closeTo(-20, 1), expect.closeTo(-10, 1)]);
  });

  it("keeps each grip the same size on screen at every zoom", () => {
    frame = loadFrame();
    frame.scale = 4;
    frame.scene({ elements: [selected()], zoom: 1 });
    const atOne = pixels(grip("nw"), 4);

    // Zooming in doubles every page millimetre on screen, so the grip is drawn
    // in half as many of them: 9 px at either zoom.
    frame.scale = 8;
    frame.scene({ elements: [selected()], zoom: 2 });
    const atTwo = pixels(grip("nw"), 8);

    expect(atOne).toBeCloseTo(9, 1);
    expect(atTwo).toBeCloseTo(9, 1);
  });

  it("hits a wider target than it draws, and a finger's on a coarse pointer", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    // 24 px of slack around a 9 px square, so a mouse need not be precise.
    expect(pixels(target("nw"), 4)).toBeCloseTo(24, 1);
    expect(pixels(grip("nw"), 4)).toBeCloseTo(9, 1);

    withCoarsePointer(() => {
      frame = loadFrame();
      frame.scene({ elements: [selected()] });

      // A finger has no fine aim: larger grips and a 44 px target.
      expect(pixels(target("nw"), 4)).toBeCloseTo(44, 1);
      expect(pixels(grip("nw"), 4)).toBeGreaterThan(9);
    });
  });

  it("picks the resize cursor from the corner's direction on screen, and a turn cursor", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    expect(cursor("nw")).toBe("nwse-resize");
    expect(cursor("ne")).toBe("nesw-resize");
    expect(cursor("se")).toBe("nwse-resize");
    expect(cursor("sw")).toBe("nesw-resize");
    expect(cursor("rotate")).toBe("grab");

    // A quarter turn carries each corner's arrow round with it, so the cursor
    // still shows the way a drag would go.
    frame.scene({ elements: [selected({ transform: handleBox({ rotation: 90 }) })] });
    expect(cursor("nw")).toBe("nesw-resize");
    expect(cursor("ne")).toBe("nwse-resize");
  });

  it("fills and grows the grip under the pointer, and lets it rest when the pointer moves off", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });
    const resting = pixels(grip("nw"), 4);
    expect(grip("nw").getAttribute("data-hovered")).toBeNull();

    // A grip under the pointer is the one a press would take, so it stands out.
    pointer(target("nw"), "pointermove", 20, 20);
    expect(grip("nw").getAttribute("data-hovered")).toBe("true");
    expect(pixels(grip("nw"), 4)).toBeGreaterThan(resting);
    // Filled solid by the stylesheet; the growth is drawn in page millimetres.
    expect(STAGE_CSS).toMatch(/\[data-hovered="true"\][\s\S]*?fill-opacity:\s*1/);

    // The turn grip answers the pointer the same way.
    pointer(target("rotate"), "pointermove", 100, 35);
    expect(grip("rotate").getAttribute("data-hovered")).toBe("true");
    expect(grip("nw").getAttribute("data-hovered")).toBeNull();

    // Moving off the grips lets them rest again.
    pointer(svg(), "pointermove", 300, 300);
    expect(grip("nw").getAttribute("data-hovered")).toBeNull();
    expect(grip("rotate").getAttribute("data-hovered")).toBeNull();
    expect(pixels(grip("nw"), 4)).toBeCloseTo(resting, 1);
  });

  it("marks a locked Layer with a dashed box, a lock badge, and no grips", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ locked: true })] });

    expect(overlay().getAttribute("data-locked")).toBe("true");
    expect(overlay().querySelector("rect.cover-transform-box")).not.toBeNull();
    expect(document.querySelector("[data-cover-handle]")).toBeNull();
    expect(document.querySelector("[data-cover-handle-hit]")).toBeNull();
    // The dash is the stylesheet's, on the box of a locked Layer.
    expect(STAGE_CSS).toMatch(
      /\[data-locked="true"\]\s+\.cover-transform-box[\s\S]*?stroke-dasharray/
    );

    // A small padlock at the box's corner says why it cannot be sized.
    const badge = overlay().querySelector("[data-transform-lock]");
    expect(badge).not.toBeNull();
    const body = overlay().querySelector("rect.cover-transform-lock-body");
    if (body === null) throw new Error("the badge drew no body");
    expect(overlay().querySelector("path.cover-transform-lock-shackle")).not.toBeNull();
    // Sized from the screen scale, so it stays legible at every zoom.
    const atOne = pixels(body, 4);
    expect(atOne).toBeGreaterThan(0);
    frame.scale = 8;
    frame.scene({ elements: [selected({ locked: true })], zoom: 2 });
    const zoomed = overlay().querySelector("rect.cover-transform-lock-body");
    if (zoomed === null) throw new Error("the badge drew no body when zoomed");
    expect(pixels(zoomed, 8)).toBeCloseTo(atOne, 1);

    // An unlocked Layer carries grips instead, and no badge.
    frame.scale = 4;
    frame.scene({ elements: [selected()] });
    expect(document.querySelector("[data-transform-lock]")).toBeNull();
  });

  it("draws no grips for a hidden Layer, even when it is selected", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ hidden: true })] });

    expect(document.querySelector("g.cover-transform")).toBeNull();
    expect(document.querySelector("[data-cover-handle]")).toBeNull();
    expect(document.querySelector("[data-cover-handle-hit]")).toBeNull();
    expect(document.querySelector("[data-transform-lock]")).toBeNull();
  });

  it("replaces the traced outline with the box, above the Layer's own hit target", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ movable: true })] });

    // One outline marks a selected Layer: the box the grips sit on, not a
    // second trace of the art under it.
    expect(document.querySelector("path.cover-selection")).toBeNull();
    // The overlay is drawn last, so a press reaches a grip before the art.
    const drawn = Array.from(svg().querySelectorAll("g[data-layer-id], g.cover-transform"));
    expect(drawn.at(-1)).toBe(overlay());
  });

  it("never picks or moves the Layer when the press lands on a grip", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ movable: true })] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 70);
    pointer(svg(), "pointerup", 130, 70);
    // The grip's own drag is the only edit it makes: no select and no move.
    expect(frame.port.messages).not.toContainEqual(expect.objectContaining({ kind: "select" }));
    expect(frame.port.messages).not.toContainEqual(expect.objectContaining({ kind: "move" }));
    frame.port.messages.length = 0;

    // The Layer's body still moves as it always did.
    const line = document.querySelector('g[data-layer-id="e1"] path.cover-line');
    if (line === null) throw new Error("the Layer drew no line");
    pointer(line, "pointerdown", 12, 12);
    pointer(svg(), "pointermove", 20, 12);
    pointer(svg(), "pointerup", 20, 12);
    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      { kind: "move", id: "e1", dx: 8, dy: 0 },
    ]);
  });

  it("resizes from a corner, previews the box live, and sends one transform on release", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected({ movable: true })] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 65);

    // Nothing travels to the controller until release: the box, its handles,
    // and the art itself follow the pointer inside this surface.
    expect(frame.port.messages).toEqual([]);
    expect(outline().getAttribute("width")).toBe("50");
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(105 52.5) scale(1.25) translate(-100 -50)"
    );

    pointer(svg(), "pointerup", 130, 65);
    expect(frame.port.messages).toEqual([
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 105, y: 52.5, width: 50, height: 25, rotation: 0 },
      },
    ]);
  });

  it("resizes about the centre while Alt holds", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 65, { altKey: true });
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) scale(1.5) translate(-100 -50)"
    );
    pointer(svg(), "pointerup", 130, 65);

    // Both sides grow away from the centre, which stays where it was.
    expect(frame.port.messages).toEqual([
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 60, height: 30, rotation: 0 },
      },
    ]);
  });

  it("turns about the centre from the rotate handle, Shift snapping to 15° steps", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("rotate"), "pointerdown", 100, 35);
    pointer(svg(), "pointermove", 110, 50);
    expect(overlay().getAttribute("transform")).toBe("translate(100 50) rotate(90)");
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) rotate(90) translate(-100 -50)"
    );

    // 44° round from the grip's start is 134° from the box's own upright, and
    // Shift lands it on 135°.
    const aim = (degrees: number): [number, number] => [
      100 + 15 * Math.cos((degrees * Math.PI) / 180),
      50 + 15 * Math.sin((degrees * Math.PI) / 180),
    ];
    const [x, y] = aim(44);
    pointer(svg(), "pointermove", x, y, { shiftKey: true });
    expect(overlay().getAttribute("transform")).toBe("translate(100 50) rotate(135)");
    pointer(svg(), "pointerup", x, y);

    expect(frame.port.messages).toEqual([
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 40, height: 20, rotation: 135 },
      },
    ]);
  });

  it("sticks a turn to a right angle within 2°", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("rotate"), "pointerdown", 100, 35);
    // 89° round from the grip's start is 179° from the box's own upright, a
    // degree short of a half turn, which the drag treats as straight down.
    const [x, y] = [
      100 + 15 * Math.cos((89 * Math.PI) / 180),
      50 + 15 * Math.sin((89 * Math.PI) / 180),
    ];
    pointer(svg(), "pointermove", x, y);
    expect(overlay().getAttribute("transform")).toBe("translate(100 50) rotate(180)");
  });

  it("keeps the preview after release until the next scene arrives", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 65);
    pointer(svg(), "pointerup", 130, 65);

    // The controller has not answered, so the Layer keeps the size the drag gave it.
    expect(outline().getAttribute("width")).toBe("50");
    expect(elementGroup().getAttribute("transform")).toContain("scale(1.25)");

    // A scene that still holds the start box ends the preview, as a refused drag does.
    frame.scene({ elements: [selected()] });
    expect(outline().getAttribute("width")).toBe("40");
    expect(elementGroup().getAttribute("transform")).toBeNull();
  });

  it("cancels the drag on Escape, restoring the box and sending nothing", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 65);
    expect(outline().getAttribute("width")).toBe("50");
    expect(document.querySelector("g.cover-readout")).not.toBeNull();
    expect(document.querySelector("rect.cover-transform-ghost")).not.toBeNull();

    // Escape takes the start box back and the controller never hears of the drag.
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(outline().getAttribute("width")).toBe("40");
    expect(elementGroup().getAttribute("transform")).toBeNull();
    // The chip and the ghost go with the drag, as the preview does.
    expect(document.querySelector("g.cover-readout")).toBeNull();
    expect(document.querySelector("rect.cover-transform-ghost")).toBeNull();

    pointer(svg(), "pointerup", 130, 65);
    expect(frame.port.messages).toEqual([]);
  });

  it("reads the size in page millimetres on a chip beside the pointer while resizing", () => {
    frame = loadFrame();
    // The controller's own readout text, so the chip reads in the app's language.
    frame.scene({
      elements: [selected()],
      readout: { size: "Tamaño {{value}} mm", angle: "{{value}}°" },
    });

    pointer(target("se"), "pointerdown", 120, 60);
    // The press alone has not moved the box yet, so there is nothing to read.
    expect(document.querySelector("g.cover-readout")).toBeNull();
    pointer(svg(), "pointermove", 130, 65);

    const chip = document.querySelector("g.cover-readout");
    if (chip === null) throw new Error("the surface drew no readout chip");
    expect(chip.querySelector("text")?.textContent).toBe("Tamaño 50 mm");
    // Beside the pointer the drag follows, not at the box's own middle.
    const [x, y] = translated(chip);
    expect(Math.hypot(x - 130, y - 65)).toBeLessThan(10);

    // The chip goes with the drag; a turn reads its angle instead (below).
    pointer(svg(), "pointerup", 130, 65);
    expect(document.querySelector("g.cover-readout")).toBeNull();
  });

  it("reads the angle in degrees on the chip while turning", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("rotate"), "pointerdown", 100, 35);
    pointer(svg(), "pointermove", 110, 50);

    const chip = document.querySelector("g.cover-readout");
    if (chip === null) throw new Error("the surface drew no readout chip");
    expect(chip.querySelector("text")?.textContent).toBe("90°");
  });

  it("keeps a dashed ghost of the start box while resizing, and only then", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("se"), "pointerdown", 120, 60);
    pointer(svg(), "pointermove", 130, 65);

    // The ghost stays where the drag began, so the author compares old and new.
    const ghost = document.querySelector("rect.cover-transform-ghost");
    if (ghost === null) throw new Error("the surface drew no start-box ghost");
    expect(ghost.getAttribute("width")).toBe("40");
    expect(ghost.getAttribute("height")).toBe("20");
    expect(ghost.getAttribute("transform")).toBe("translate(100 50)");
    // Dashed by the stylesheet, so it reads as a guide rather than the live box.
    expect(STAGE_CSS).toMatch(/\.cover-transform-ghost[\s\S]*?stroke-dasharray/);

    pointer(svg(), "pointerup", 130, 65);
    expect(document.querySelector("rect.cover-transform-ghost")).toBeNull();

    // A turn keeps the size it started with, so only a resize needs comparing.
    pointer(target("rotate"), "pointerdown", 100, 35);
    pointer(svg(), "pointermove", 110, 50);
    expect(document.querySelector("rect.cover-transform-ghost")).toBeNull();
  });

  it("marks each 15° step around the box while Shift turns", () => {
    frame = loadFrame();
    frame.scene({ elements: [selected()] });

    pointer(target("rotate"), "pointerdown", 100, 35);
    pointer(svg(), "pointermove", 110, 50);
    expect(document.querySelectorAll("line.cover-transform-tick")).toHaveLength(0);

    pointer(svg(), "pointermove", 110, 50, { shiftKey: true });
    const ticks = Array.from(document.querySelectorAll("line.cover-transform-tick"));
    expect(ticks).toHaveLength(24);
    // One tick per step, the first due up, which is a turn of 0°.
    const angles = ticks
      .map((tick) => {
        const dx = (Number(tick.getAttribute("x1")) + Number(tick.getAttribute("x2"))) / 2 - 100;
        const dy = (Number(tick.getAttribute("y1")) + Number(tick.getAttribute("y2"))) / 2 - 50;
        return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      })
      .sort((one, two) => one - two);
    expect(angles.map((angle) => Math.round(angle) % 15)).toEqual(Array(24).fill(0));
    // Written to two decimals, so a tick's own angle is within a rounding step.
    expect(angles[0]).toBeCloseTo(0, 1);
    expect(angles[1]).toBeCloseTo(15, 1);

    pointer(svg(), "pointerup", 110, 50);
    expect(document.querySelectorAll("line.cover-transform-tick")).toHaveLength(0);
  });

  it("previews the minimum size the controller keeps when a drag passes the opposite corner", () => {
    frame = loadFrame();
    // The controller clamps the size and says so through the handle data, so
    // the preview stops where the controller will.
    frame.scene({ elements: [selected({ transform: { ...handleBox(), minSize: 1 } })] });

    pointer(target("se"), "pointerdown", 120, 60);
    // Well past the anchored corner at (80, 40): the box must not flip.
    pointer(svg(), "pointermove", 0, 0);

    expect(outline().getAttribute("width")).toBe("1");
    expect(outline().getAttribute("height")).toBe("0.5");
    pointer(svg(), "pointerup", 0, 0);
    expect(frame.port.messages).toEqual([
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 80.5, y: 40.25, width: 1, height: 0.5, rotation: 0 },
      },
    ]);
  });

  it("draws every grip at every zoom, however small the box is on screen", () => {
    frame = loadFrame();
    frame.scale = 4;
    const grips = () => document.querySelectorAll("[data-cover-handle-hit]");
    // 4 mm is 16 px, and 40 by 3 mm a long thin strip: all four corners
    // and the turn grip still draw.
    for (const [width, height] of [
      [4, 4],
      [40, 3],
    ]) {
      frame.scene({ elements: [selected({ transform: handleBox({ width, height }) })] });
      expect(grips()).toHaveLength(5);
    }
  });

  it("draws no grips for a Layer with no box, no other tool, and no selection", () => {
    frame = loadFrame();
    // A Layer with no box keeps the traced outline: nothing for a handle to resize.
    frame.scene({ elements: [sceneElement({ selected: true })] });
    expect(document.querySelector("g.cover-transform")).toBeNull();
    expect(document.querySelector("path.cover-selection")).not.toBeNull();

    // Every other tool's press draws or picks, so it shows no grips.
    frame.scene({ tool: "pencil", elements: [selected()] });
    expect(document.querySelector("g.cover-transform")).toBeNull();

    frame.scene({ elements: [sceneElement({ transform: handleBox() })] });
    expect(document.querySelector("g.cover-transform")).toBeNull();
  });

  it("draws the box without grips when the document cannot measure its screen", () => {
    frame = loadFrame();
    frame.scale = null;
    frame.scene({ elements: [selected()] });

    // The box's stroke needs no scale, but a grip's size does: a surface that
    // cannot say how large a pixel is draws no grip at all.
    expect(overlay().querySelector("rect.cover-transform-box")).not.toBeNull();
    expect(document.querySelector("[data-cover-handle]")).toBeNull();
  });

  it("drops a box with no size or a handle set it does not know", () => {
    frame = loadFrame();
    for (const transform of [
      { box: { x: 100, y: 50, width: 0, height: 20, rotation: 0 }, handles: "corners" },
      { box: { x: 100, y: 50, width: 40, height: 20, rotation: 0 }, handles: "sides" },
      { box: { x: 100, y: 50, width: 40, rotation: 0 }, handles: "corners" },
      { handles: "corners" },
    ]) {
      frame.scene({ elements: [sceneElement({ selected: true, transform })] });
      expect(document.querySelector("g.cover-transform")).toBeNull();
    }
  });

  describe("handle set all: a selected Shape (#796)", () => {
    /** The box a selected Shape's handles sit on: 64 by 34 mm about (100, 50). */
    const allBox = (overrides: Record<string, unknown> = {}) => ({
      box: { x: 100, y: 50, width: 64, height: 34, rotation: 0, ...overrides },
      handles: "all",
    });

    /** The selected Shape carrying that box. */
    const shaped = (overrides: Record<string, unknown> = {}) =>
      selected({ transform: allBox(), ...overrides });

    it("stacks the corner hit areas above the sides', so an overlapping press takes the corner", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });
      const order = [...document.querySelectorAll("[data-cover-handle-hit]")].map((hit) =>
        hit.getAttribute("data-cover-handle-hit")
      );
      const lastSide = Math.max(...["n", "e", "s", "w"].map((id) => order.indexOf(id)));
      const firstCorner = Math.min(...["nw", "ne", "se", "sw"].map((id) => order.indexOf(id)));
      expect(lastSide).toBeGreaterThanOrEqual(0);
      expect(firstCorner).toBeGreaterThan(lastSide);
    });

    it("draws eight handles plus the turn grip, hover growing the one under the pointer", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      expect(overlay().getAttribute("transform")).toBe("translate(100 50)");
      expect(document.querySelectorAll("[data-cover-handle-hit]")).toHaveLength(9);
      for (const id of ["nw", "ne", "se", "sw", "n", "e", "s", "w", "rotate"]) {
        expect(document.querySelector(`[data-cover-handle="${id}"]`)).not.toBeNull();
      }
      // The sides sit on the middle of each edge, in the box's own millimetres.
      expect(centre(grip("e"))).toEqual([expect.closeTo(32, 1), expect.closeTo(0, 1)]);
      expect(centre(grip("n"))).toEqual([expect.closeTo(0, 1), expect.closeTo(-17, 1)]);

      // A side grip answers the pointer the way a corner does.
      const resting = pixels(grip("e"), 4);
      pointer(target("e"), "pointermove", 132, 50);
      expect(grip("e").getAttribute("data-hovered")).toBe("true");
      expect(pixels(grip("e"), 4)).toBeGreaterThan(resting);
      pointer(svg(), "pointermove", 300, 300);
      expect(grip("e").getAttribute("data-hovered")).toBeNull();
    });

    it("marks a locked Shape with a dashed box, a lock badge, and no grips", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped({ locked: true })] });

      expect(overlay().getAttribute("data-locked")).toBe("true");
      expect(document.querySelector("[data-cover-handle]")).toBeNull();
      expect(document.querySelector("[data-cover-handle-hit]")).toBeNull();
      expect(overlay().querySelector("[data-transform-lock]")).not.toBeNull();
    });

    it("resizes width and height freely from a corner, previews each axis, posts one transform", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped({ movable: true })] });

      pointer(target("se"), "pointerdown", 132, 67);
      pointer(svg(), "pointermove", 142, 77);

      expect(frame.port.messages).toEqual([]);
      expect(outline().getAttribute("width")).toBe("74");
      expect(outline().getAttribute("height")).toBe("44");
      // The art follows on each axis, not by one uniform scale.
      expect(elementGroup().getAttribute("transform")).toBe(
        "translate(105 55) scale(1.156 1.294) translate(-100 -50)"
      );

      pointer(svg(), "pointerup", 142, 77);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: { x: 105, y: 55, width: 74, height: 44, rotation: 0 },
        },
      ]);
    });

    it("keeps a corner's aspect while Shift holds, and grows about the centre with Alt", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      pointer(target("se"), "pointerdown", 132, 67);
      pointer(svg(), "pointermove", 142, 77, { shiftKey: true });
      // The taller side rules: 44 mm keeps 64:34, so the width follows it.
      expect(outline().getAttribute("height")).toBe("44");
      expect(Number(outline().getAttribute("width"))).toBeCloseTo((64 * 44) / 34, 1);
      pointer(svg(), "pointerup", 142, 77);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: {
            x: expect.closeTo(109.41, 1),
            y: 55,
            width: expect.closeTo(82.82, 1),
            height: 44,
            rotation: 0,
          },
        },
      ]);
      frame.port.messages.length = 0;

      pointer(target("se"), "pointerdown", 132, 67);
      pointer(svg(), "pointermove", 142, 77, { altKey: true });
      pointer(svg(), "pointerup", 142, 77);
      // Both sides grow away from the centre, which stays where it was.
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: { x: 100, y: 50, width: 84, height: 54, rotation: 0 },
        },
      ]);
    });

    it("stretches one axis from a side handle, along the Shape's own turned side", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      // Straight on: ten right and ten down still only widens, by ten.
      pointer(target("e"), "pointerdown", 132, 50);
      pointer(svg(), "pointermove", 142, 60);
      pointer(svg(), "pointerup", 142, 60);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: { x: 105, y: 50, width: 74, height: 34, rotation: 0 },
        },
      ]);

      // Turned 18°: a pull along the side stretches the side, not a screen axis.
      const angle = (18 * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      frame.scene({ elements: [shaped({ transform: allBox({ rotation: 18 }) })] });
      const start: [number, number] = [100 + 32 * cos, 50 + 32 * sin];
      const end: [number, number] = [start[0] + 10 * cos, start[1] + 10 * sin];
      pointer(target("e"), "pointerdown", start[0], start[1]);
      pointer(svg(), "pointermove", end[0], end[1]);
      pointer(svg(), "pointerup", end[0], end[1]);
      expect(frame.port.messages[1]).toEqual({
        kind: "transformElement",
        id: "e1",
        box: {
          x: expect.closeTo(100 + 5 * cos, 5),
          y: expect.closeTo(50 + 5 * sin, 5),
          width: expect.closeTo(74, 5),
          height: expect.closeTo(34, 5),
          rotation: 18,
        },
      });
    });

    it("reads width by height on the chip while resizing a Shape", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      pointer(target("se"), "pointerdown", 132, 67);
      expect(document.querySelector("g.cover-readout")).toBeNull();
      pointer(svg(), "pointermove", 142, 77);

      const chip = document.querySelector("g.cover-readout");
      if (chip === null) throw new Error("the surface drew no readout chip");
      expect(chip.querySelector("text")?.textContent).toBe("74 × 44 mm");

      pointer(svg(), "pointerup", 142, 77);
      expect(document.querySelector("g.cover-readout")).toBeNull();
    });

    it("picks side cursors from the side's direction on screen, turning with the box", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      expect(cursor("n")).toBe("n-resize");
      expect(cursor("e")).toBe("e-resize");
      expect(cursor("s")).toBe("s-resize");
      expect(cursor("w")).toBe("w-resize");

      // A quarter turn carries each side's arrow round with it.
      frame.scene({ elements: [shaped({ transform: allBox({ rotation: 90 }) })] });
      expect(cursor("e")).toBe("s-resize");
      expect(cursor("n")).toBe("e-resize");
    });

    it("cancels a side drag on Escape, restoring the box and sending nothing", () => {
      frame = loadFrame();
      frame.scene({ elements: [shaped()] });

      pointer(target("e"), "pointerdown", 132, 50);
      pointer(svg(), "pointermove", 142, 60);
      expect(outline().getAttribute("width")).toBe("74");
      expect(document.querySelector("rect.cover-transform-ghost")).not.toBeNull();

      expect(key("Escape").defaultPrevented).toBe(true);
      expect(outline().getAttribute("width")).toBe("64");
      expect(outline().getAttribute("height")).toBe("34");
      expect(document.querySelector("g.cover-readout")).toBeNull();
      expect(document.querySelector("rect.cover-transform-ghost")).toBeNull();

      pointer(svg(), "pointerup", 142, 60);
      expect(frame.port.messages).toEqual([]);
    });
  });

  describe("handle set label: a selected Cover Label (#796)", () => {
    /** The box a selected label's handles sit on: 84 mm wide, a 7 mm cap, about (100, 50). */
    const labelBox = (overrides: Record<string, unknown> = {}) => ({
      box: { x: 100, y: 50, width: 84, height: 7, rotation: 0, ...overrides },
      handles: "label",
    });

    /** The selected label carrying that box. */
    const labelled = (overrides: Record<string, unknown> = {}) =>
      selected({ transform: labelBox(), ...overrides });

    /** The label's baseline fields, so its bend handle draws beside its transform box. */
    const labelLayout = (overrides: Record<string, unknown> = {}) => ({
      x: 100,
      y: 50,
      rotation: 0,
      width: 84,
      bend: 0,
      ...overrides,
    });

    /** The one bend handle the surface drew. */
    const bendHandle = (): Element => {
      const circle = document.querySelector("circle.cover-bend-handle");
      if (circle === null) throw new Error("the surface drew no bend handle");
      return circle;
    };

    it("shows its sides at the default cap size, 28 px tall at the test zoom", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled()] });
      expect(document.querySelectorAll("[data-cover-handle-hit]")).toHaveLength(7);
      expect(document.querySelector('[data-cover-handle-hit="e"]')).not.toBeNull();
    });

    it("draws four corners, the east and west sides, and the turn grip, but no north or south side", () => {
      frame = loadFrame();
      frame.scale = 8;
      frame.scene({ elements: [labelled()] });

      expect(overlay().getAttribute("transform")).toBe("translate(100 50)");
      expect(document.querySelectorAll("[data-cover-handle-hit]")).toHaveLength(7);
      for (const id of ["nw", "ne", "se", "sw", "e", "w", "rotate"]) {
        expect(document.querySelector(`[data-cover-handle="${id}"]`)).not.toBeNull();
      }
      expect(document.querySelector('[data-cover-handle="n"]')).toBeNull();
      expect(document.querySelector('[data-cover-handle="s"]')).toBeNull();
      expect(document.querySelector('[data-cover-handle-hit="n"]')).toBeNull();
      expect(document.querySelector('[data-cover-handle-hit="s"]')).toBeNull();
      // The sides sit on the middle of the left and right edges.
      expect(centre(grip("e"))).toEqual([expect.closeTo(42, 1), expect.closeTo(0, 1)]);
      expect(centre(grip("w"))).toEqual([expect.closeTo(-42, 1), expect.closeTo(0, 1)]);
    });

    it("marks a locked label with a dashed box, a lock badge, and no grips", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled({ locked: true, label: labelLayout() })] });

      expect(overlay().getAttribute("data-locked")).toBe("true");
      expect(document.querySelector("[data-cover-handle]")).toBeNull();
      expect(document.querySelector("[data-cover-handle-hit]")).toBeNull();
      expect(overlay().querySelector("[data-transform-lock]")).not.toBeNull();
      // A locked label neither bends nor resizes.
      expect(document.querySelector("circle.cover-bend-handle")).toBeNull();
    });

    it("grows the cap size and the width together from a corner, and posts one transform with its size", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled({ movable: true })] });

      pointer(target("se"), "pointerdown", 142, 53.5);
      pointer(svg(), "pointermove", 152, 53.5);

      // Nothing travels to the controller until release; the box follows the pointer.
      expect(frame.port.messages).toEqual([]);
      expect(outline().getAttribute("width")).toBe("94");
      expect(Number(outline().getAttribute("height"))).toBeCloseTo(7.83, 1);
      // The chip reads the cap size and the width in the scene's own template.
      const chip = document.querySelector("g.cover-readout");
      if (chip === null) throw new Error("the surface drew no readout chip");
      expect(chip.querySelector("text")?.textContent).toBe("Cap 7.8 mm · 94 mm");
      expect(document.querySelector("rect.cover-transform-ghost")).not.toBeNull();

      pointer(svg(), "pointerup", 152, 53.5);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: {
            x: 105,
            y: expect.closeTo(50.42, 1),
            width: 94,
            height: expect.closeTo(7.83, 1),
            rotation: 0,
          },
          size: expect.closeTo(7.83, 1),
        },
      ]);
    });

    it("widens from a side handle without touching the cap size, and names no size, which sets a fixed width (#800)", () => {
      frame = loadFrame();
      frame.scale = 8;
      frame.scene({ elements: [labelled({ movable: true })] });

      // Ten right and ten down still only widen, by ten: the cap size stays 7 mm.
      pointer(target("e"), "pointerdown", 142, 50);
      pointer(svg(), "pointermove", 152, 60);

      expect(outline().getAttribute("width")).toBe("94");
      expect(outline().getAttribute("height")).toBe("7");
      const chip = document.querySelector("g.cover-readout");
      if (chip === null) throw new Error("the surface drew no readout chip");
      expect(chip.querySelector("text")?.textContent).toBe("Cap 7 mm · 94 mm");

      pointer(svg(), "pointerup", 152, 60);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: { x: 105, y: 50, width: 94, height: 7, rotation: 0 },
        },
      ]);
    });

    it("stretches along its own turned side", () => {
      frame = loadFrame();
      frame.scale = 8;
      frame.scene({ elements: [labelled({ transform: labelBox({ rotation: 18 }) })] });

      // A pull along the side stretches the side, not a screen axis.
      const angle = (18 * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const start: [number, number] = [100 + 42 * cos, 50 + 42 * sin];
      const end: [number, number] = [start[0] + 10 * cos, start[1] + 10 * sin];
      pointer(target("e"), "pointerdown", start[0], start[1]);
      pointer(svg(), "pointermove", end[0], end[1]);
      pointer(svg(), "pointerup", end[0], end[1]);

      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: {
            x: expect.closeTo(100 + 5 * cos, 5),
            y: expect.closeTo(50 + 5 * sin, 5),
            width: expect.closeTo(94, 5),
            height: expect.closeTo(7, 5),
            rotation: 18,
          },
        },
      ]);
    });

    it("never previews a cap size below the scene's minimum", () => {
      frame = loadFrame();
      // The controller clamps a label's width and cap size, and says the
      // width's floor through the handle data, so the preview stops where it will.
      frame.scene({ elements: [labelled({ transform: { ...labelBox(), minSize: 2 } })] });

      pointer(target("se"), "pointerdown", 142, 53.5);
      // Well past the anchored corner: the cap size must not sink below 2 mm.
      pointer(svg(), "pointermove", 0, 0);

      expect(outline().getAttribute("width")).toBe("24");
      expect(outline().getAttribute("height")).toBe("2");
      pointer(svg(), "pointerup", 0, 0);
      expect(frame.port.messages).toEqual([
        {
          kind: "transformElement",
          id: "e1",
          box: {
            x: 70,
            y: 47.5,
            width: expect.closeTo(24, 2),
            height: expect.closeTo(2, 2),
            rotation: 0,
          },
          size: expect.closeTo(2, 2),
        },
      ]);
    });

    it("cancels a label drag on Escape, restoring the box and sending nothing", () => {
      frame = loadFrame();
      frame.scale = 8;
      frame.scene({ elements: [labelled()] });

      pointer(target("e"), "pointerdown", 142, 50);
      pointer(svg(), "pointermove", 152, 60);
      expect(outline().getAttribute("width")).toBe("94");
      expect(document.querySelector("rect.cover-transform-ghost")).not.toBeNull();

      expect(key("Escape").defaultPrevented).toBe(true);
      expect(outline().getAttribute("width")).toBe("84");
      expect(outline().getAttribute("height")).toBe("7");
      expect(document.querySelector("g.cover-readout")).toBeNull();
      expect(document.querySelector("rect.cover-transform-ghost")).toBeNull();

      pointer(svg(), "pointerup", 152, 60);
      expect(frame.port.messages).toEqual([]);
    });

    it("keeps the preview after release until the next scene arrives", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled()] });

      pointer(target("se"), "pointerdown", 142, 53.5);
      pointer(svg(), "pointermove", 152, 53.5);
      pointer(svg(), "pointerup", 152, 53.5);

      // The controller has not answered, so the label keeps the size the drag gave it.
      expect(outline().getAttribute("width")).toBe("94");
      expect(Number(outline().getAttribute("height"))).toBeCloseTo(7.83, 1);

      // A scene that still holds the start box ends the preview, as a refused drag does.
      frame.scene({ elements: [labelled()] });
      expect(outline().getAttribute("width")).toBe("84");
      expect(outline().getAttribute("height")).toBe("7");
    });

    it("still bends from the bend handle, which no transform grip covers", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled({ movable: true, label: labelLayout() })] });

      // The straight label's apex sits at its own middle, where no grip sits
      // once the top and bottom middles are gone.
      expect(bendHandle().getAttribute("cx")).toBe("100");
      expect(bendHandle().getAttribute("cy")).toBe("50");

      pointer(bendHandle(), "pointerdown", 100, 50);
      pointer(svg(), "pointermove", 100, 36);
      pointer(svg(), "pointerup", 100, 36);

      // The press shaped the curve: it never picked, moved, or resized the label.
      expect(frame.port.messages).toEqual([{ kind: "bendLabel", id: "e1", bend: 14 }]);
      frame.port.messages.length = 0;

      // A grip press still resizes, and never bends.
      pointer(target("se"), "pointerdown", 142, 53.5);
      pointer(svg(), "pointermove", 152, 53.5);
      pointer(svg(), "pointerup", 152, 53.5);
      expect(frame.port.messages).toHaveLength(1);
      expect(frame.port.messages[0]).toMatchObject({ kind: "transformElement", id: "e1" });
    });

    it("draws the bend handle above the transform box, so it wins a tie", () => {
      frame = loadFrame();
      frame.scene({ elements: [labelled({ movable: true, label: labelLayout() })] });

      // Later in the document paints above, so a press where a grip and the
      // bend handle meet reaches the bend handle first.
      const order = overlay().compareDocumentPosition(bendHandle());
      expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it("grows the side grip under the pointer, and reads side cursors", () => {
      frame = loadFrame();
      frame.scale = 8;
      frame.scene({ elements: [labelled()] });
      const resting = pixels(grip("e"), 8);

      pointer(target("e"), "pointermove", 142, 50);
      expect(grip("e").getAttribute("data-hovered")).toBe("true");
      expect(pixels(grip("e"), 8)).toBeGreaterThan(resting);
      pointer(svg(), "pointermove", 300, 300);
      expect(grip("e").getAttribute("data-hovered")).toBeNull();

      expect(cursor("e")).toBe("e-resize");
      expect(cursor("w")).toBe("w-resize");
      expect(cursor("rotate")).toBe("grab");

      // A quarter turn carries each side's arrow round with it.
      frame.scene({ elements: [labelled({ transform: labelBox({ rotation: 90 }) })] });
      expect(cursor("e")).toBe("s-resize");
      expect(cursor("w")).toBe("n-resize");
    });
  });
});

describe("the surface's mirrored handle maths (#795)", () => {
  /** A box centred on the page, 40 mm wide and 20 mm high unless a case says otherwise. */
  const box = (overrides: Partial<TransformBox> = {}): TransformBox => ({
    x: 100,
    y: 50,
    width: 40,
    height: 20,
    rotation: 0,
    ...overrides,
  });

  /** Where a point of a box's own frame sits on the page, in millimetres. */
  const pageOf = (frame: TransformBox, local: [number, number]): [number, number] => {
    const angle = (frame.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [frame.x + local[0] * cos - local[1] * sin, frame.y + local[0] * sin + local[1] * cos];
  };

  /** The page point of one corner of a box, named the way a handle is. */
  const cornerOf = (frame: TransformBox, corner: "nw" | "ne" | "se" | "sw"): [number, number] => {
    const signX = corner === "ne" || corner === "se" ? 1 : -1;
    const signY = corner === "sw" || corner === "se" ? 1 : -1;
    return pageOf(frame, [(signX * frame.width) / 2, (signY * frame.height) / 2]);
  };

  /** Where a point sits a given angle and distance from the page centre. */
  const aim = (degrees: number, radius = 10): [number, number] => [
    100 + radius * Math.cos((degrees * Math.PI) / 180),
    50 + radius * Math.sin((degrees * Math.PI) / 180),
  ];

  /** Ten millimetres along the local +x of an 18° box, from its east side. */
  const turned18 = box({ rotation: 18 });
  const east18 = pageOf(turned18, [20, 0]);
  const along18: [number, number] = [
    east18[0] + 10 * Math.cos((18 * Math.PI) / 180),
    east18[1] + 10 * Math.sin((18 * Math.PI) / 180),
  ];

  const cases: { name: string; gesture: GeometryGesture }[] = [
    {
      name: "a corner growing with its aspect kept",
      gesture: { box: box(), handle: "se", start: [120, 60], point: [130, 65], aspect: true },
    },
    {
      name: "a corner shrinking with its aspect kept",
      gesture: { box: box(), handle: "nw", start: [80, 40], point: [85, 45], aspect: true },
    },
    {
      name: "a corner growing about the centre with Alt",
      gesture: {
        box: box(),
        handle: "se",
        start: [120, 60],
        point: [130, 65],
        aspect: true,
        fromCentre: true,
      },
    },
    {
      name: "a side moving one axis",
      gesture: { box: box(), handle: "e", start: [120, 50], point: [130, 50], aspect: false },
    },
    {
      name: "a free corner with no aspect kept",
      gesture: { box: box(), handle: "se", start: [120, 60], point: [130, 65] },
    },
    {
      name: "a side of an 18° box pulled along its own side",
      gesture: {
        box: turned18,
        handle: "e",
        start: east18,
        point: along18,
      },
    },
    {
      name: "a corner of a turned box in its own frame",
      gesture: {
        box: box({ rotation: 90 }),
        handle: "se",
        start: cornerOf(box({ rotation: 90 }), "se"),
        point: [90, 80],
        aspect: true,
      },
    },
    {
      name: "a turn the pointer sweeps",
      gesture: { box: box(), handle: "rotate", start: [100, 40], point: [110, 50] },
    },
    {
      name: "a turn added to the angle the box had",
      gesture: {
        box: box({ rotation: 350 }),
        handle: "rotate",
        start: [100, 40],
        point: [110, 50],
      },
    },
    {
      name: "a turn snapped to a 15° step with Shift",
      gesture: { box: box(), handle: "rotate", start: [110, 50], point: aim(44), snap: true },
    },
    {
      name: "a turn stuck to a right angle within 2°",
      gesture: { box: box(), handle: "rotate", start: [110, 50], point: aim(89) },
    },
    {
      name: "a drag past the anchor kept above zero",
      gesture: {
        box: box(),
        handle: "se",
        start: [120, 60],
        point: [60, 40],
        aspect: false,
        minWidth: 1,
        minHeight: 1,
      },
    },
  ];

  it("returns the same box as the Cover editor's geometry.ts over the table of cases", () => {
    frame = loadFrame();
    for (const { name, gesture } of cases) {
      const mirrored = frame.transformBox(gesture);
      const geometry = geometryTransformBox(gesture);
      for (const key of ["x", "y", "width", "height", "rotation"] as const) {
        expect(mirrored[key], `${name}: ${key}`).toBeCloseTo(geometry[key], 6);
      }
    }
  });
});

describe("pointer zoom and pan (#777)", () => {
  /** One wheel event over the drawing; jsdom neither scrolls nor throttles it. */
  function wheel(x: number, y: number, init: WheelEventInit = {}): WheelEvent {
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      ...init,
    });
    svg().dispatchEvent(event);
    return event;
  }

  /** One pointer event of a named kind of pointer, which jsdom has no class for. */
  function pointerOf(
    type: string,
    x: number,
    y: number,
    pointerId: number,
    pointerType: string,
    button = 0
  ) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button });
    Object.defineProperty(event, "pointerId", { value: pointerId });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    svg().dispatchEvent(event);
  }

  /**
   * One pointer event of a named kind of pointer that never reaches the
   * surface, the way a finger lifted past the drawing's edge does.
   */
  function pointerOffSurface(
    type: string,
    x: number,
    y: number,
    pointerId: number,
    pointerType: string
  ) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(event, "pointerId", { value: pointerId });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    window.dispatchEvent(event);
  }

  it("zooms around the pointer for a Ctrl or Cmd wheel, and keeps the wheel's default", () => {
    frame = loadFrame();
    frame.scene();

    const pinch = wheel(60, 25, { ctrlKey: true, deltaY: -100 });
    const command = wheel(60, 25, { metaKey: true, deltaY: 100 });

    expect(pinch.defaultPrevented).toBe(true);
    expect(command.defaultPrevented).toBe(true);
    // The page point under the pointer travels with the request, so the
    // controller can crop the view around it instead of around the centre.
    expect(frame.port.messages[0]).toEqual({
      kind: "zoom",
      point: [60, 25],
      factor: expect.closeTo(Math.exp(0.2), 5),
    });
    expect(frame.port.messages[1]).toEqual({
      kind: "zoom",
      point: [60, 25],
      factor: expect.closeTo(Math.exp(-0.2), 5),
    });
  });

  it("leaves a plain wheel to the document", () => {
    frame = loadFrame();
    frame.scene();

    const event = wheel(60, 25, { deltaY: -100 });

    expect(event.defaultPrevented).toBe(false);
    expect(frame.port.messages).toEqual([]);
  });

  it("pans with Space held whatever tool is active, and draws nothing", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });
    key(" ");

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 15);
    pointer(svg(), "pointerup", 20, 15);

    // The drawing follows the gesture, so the view slides the other way.
    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -10, dy: -5 }]);

    // Releasing Space gives the Pencil back: the next drag draws a line.
    keyUp(" ");
    pointer(svg(), "pointerdown", 30, 30);
    pointer(svg(), "pointermove", 40, 30);
    pointer(svg(), "pointerup", 40, 30);

    expect(frame.port.messages).toEqual([
      { kind: "pan", dx: -10, dy: -5 },
      {
        kind: "stroke",
        points: [
          [30, 30],
          [40, 30],
        ],
      },
    ]);
  });

  it("keeps the key to itself while Space is held, so the host never draws from it", () => {
    frame = loadFrame();
    frame.scene();

    expect(key(" ").defaultPrevented).toBe(true);
  });

  it("pans on a primary drag with the Hand, picks nothing, and shows the grab cursor state", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand", elements: [sceneElement()] });
    expect(svg().getAttribute("data-tool")).toBe("hand");
    expect(svg().getAttribute("data-panning")).toBe("false");

    // The press lands on a Layer, which Select would pick.
    const line = document.querySelector('g[data-layer-id="e1"] path.cover-line');
    if (line === null) throw new Error("the Layer drew no line");
    pointer(line, "pointerdown", 10, 10);
    expect(svg().getAttribute("data-panning")).toBe("true");
    pointer(svg(), "pointermove", 20, 15);
    pointer(svg(), "pointerup", 20, 15);

    // The Hand never selects, draws, or moves: the drag is one pan step.
    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -10, dy: -5 }]);
    expect(svg().getAttribute("data-panning")).toBe("false");
  });

  it("slides the view in the surface while a pan drags, and sends one pan on release", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand", elements: [sceneElement()] });
    expect(svg().getAttribute("viewBox")).toBe("0 0 200 100");

    // Every step moves the view at once, and none of them reaches the
    // controller: a step per pointermove made it rebuild and resend the whole
    // scene sixty times a second, which a large scene could not keep up with.
    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 15, 12);
    expect(svg().getAttribute("viewBox")).toBe("-5 -2 200 100");
    pointer(svg(), "pointermove", 20, 15);
    pointer(svg(), "pointermove", 30, 20);
    expect(svg().getAttribute("viewBox")).toBe("-20 -10 200 100");
    expect(frame.port.messages).toEqual([]);

    pointer(svg(), "pointerup", 30, 20);
    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -20, dy: -10 }]);
    // Until the controller answers, the view stays where the drag left it.
    expect(svg().getAttribute("viewBox")).toBe("-20 -10 200 100");

    // The controller's answer carries the pan, so the surface stops adding its own.
    frame.scene({ tool: "hand", elements: [sceneElement()], panX: -20, panY: -10 });
    expect(svg().getAttribute("viewBox")).toBe("-20 -10 200 100");
    frame.scene({ tool: "hand", elements: [sceneElement()], panX: -20, panY: -10 });
    expect(svg().getAttribute("viewBox")).toBe("-20 -10 200 100");
  });

  it("keeps the dragged view when an unrelated scene arrives mid-pan", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 10);
    // An edit elsewhere sends a scene whose pan is the controller's, without
    // the drag's; the drag keeps its place on top of it.
    frame.scene({ tool: "hand", elements: [sceneElement()] });
    expect(svg().getAttribute("viewBox")).toBe("-10 0 200 100");
    pointer(svg(), "pointermove", 25, 10);
    pointer(svg(), "pointerup", 25, 10);

    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -15, dy: 0 }]);
  });

  it("holds two quick pans until the controller has answered both", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand" });

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 10);
    pointer(svg(), "pointerup", 20, 10);
    pointer(svg(), "pointerdown", 20, 10);
    pointer(svg(), "pointermove", 20, 30);
    pointer(svg(), "pointerup", 20, 30);
    expect(svg().getAttribute("viewBox")).toBe("-10 -20 200 100");

    // The first answer arrives: the second pan is still the surface's to show.
    frame.scene({ tool: "hand", panX: -10, panY: 0 });
    expect(svg().getAttribute("viewBox")).toBe("-10 -20 200 100");
    frame.scene({ tool: "hand", panX: -10, panY: -20 });
    expect(svg().getAttribute("viewBox")).toBe("-10 -20 200 100");
    expect(frame.port.messages).toEqual([
      { kind: "pan", dx: -10, dy: 0 },
      { kind: "pan", dx: 0, dy: -20 },
    ]);
  });

  it("keeps a Hand pan's travel when a second finger joins it", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand" });

    pointerOf("pointerdown", 10, 10, 1, "touch");
    pointerOf("pointermove", 20, 10, 1, "touch");
    // The second finger hands the pan to the pair: what the first finger slid
    // goes to the controller, and the view does not jump back.
    pointerOf("pointerdown", 40, 40, 2, "touch");
    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -10, dy: 0 }]);
    expect(svg().getAttribute("viewBox")).toBe("-10 0 200 100");

    // Both fingers travel 5 mm down, a millimetre per event each, so their
    // average does too and their spread only wobbles.
    for (let step = 1; step <= 5; step++) {
      pointerOf("pointermove", 20, 10 + step, 1, "touch");
      pointerOf("pointermove", 40, 40 + step, 2, "touch");
    }
    pointerOf("pointerup", 20, 15, 1, "touch");
    pointerOf("pointerup", 40, 45, 2, "touch");

    expect(frame.port.messages).toEqual([
      { kind: "pan", dx: -10, dy: 0 },
      { kind: "pan", dx: 0, dy: -5 },
    ]);
    expect(svg().getAttribute("viewBox")).toBe("-10 -5 200 100");
  });

  it("pans on a one-finger drag with the Hand", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand" });

    pointerOf("pointerdown", 10, 10, 1, "touch");
    pointerOf("pointermove", 16, 13, 1, "touch");
    pointerOf("pointerup", 16, 13, 1, "touch");

    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -6, dy: -3 }]);
  });

  it("ignores a right-button press with the Hand", () => {
    frame = loadFrame();
    frame.scene({ tool: "hand" });

    pointerOf("pointerdown", 10, 10, 1, "mouse", 2);
    pointerOf("pointermove", 20, 15, 1, "mouse", 2);
    pointerOf("pointerup", 20, 15, 1, "mouse", 2);

    expect(frame.port.messages).toEqual([]);
  });

  it("pans on a middle-button drag and never draws", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });

    pointer(svg(), "pointerdown", 10, 10, { button: 1 });
    pointer(svg(), "pointermove", 15, 12);
    pointer(svg(), "pointerup", 15, 12, { button: 1 });

    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -5, dy: -2 }]);
  });

  it("pans on a two-finger drag, dropping the stroke one finger began", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });

    pointerOf("pointerdown", 10, 10, 1, "touch");
    pointerOf("pointermove", 12, 10, 1, "touch");
    // The second finger turns the gesture into a pan: the stroke under way is
    // dropped without reaching the controller.
    pointerOf("pointerdown", 40, 40, 2, "touch");
    // Both fingers travel together, a millimetre at a time each as real events
    // arrive, so their spread only wobbles and the pan follows their average:
    // the pair moved ten millimetres right of where it began.
    for (let step = 1; step <= 10; step++) {
      pointerOf("pointermove", 12 + step, 10, 1, "touch");
      pointerOf("pointermove", 40 + step, 40, 2, "touch");
    }
    pointerOf("pointerup", 22, 10, 1, "touch");
    pointerOf("pointerup", 50, 40, 2, "touch");

    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -10, dy: 0 }]);
  });

  it("zooms the view by the fingers' spread, about the point between them (a Cover departure)", () => {
    frame = loadFrame();
    frame.scene({ tool: "select" });

    pointerOf("pointerdown", 40, 30, 1, "touch");
    pointerOf("pointerdown", 40, 50, 2, "touch");
    // The fingers spread from 20 to 30 apart about the same midpoint.
    pointerOf("pointermove", 40, 25, 1, "touch");
    pointerOf("pointermove", 40, 55, 2, "touch");
    pointerOf("pointerup", 40, 25, 1, "touch");
    pointerOf("pointerup", 40, 55, 2, "touch");

    const zooms = frame.port.messages.filter(
      (message): message is Extract<typeof message, { kind: "zoom" }> => message.kind === "zoom"
    );
    expect(zooms).toHaveLength(2);
    const total = zooms.reduce((product, zoom) => product * zoom.factor, 1);
    expect(total).toBeCloseTo(30 / 20, 6);
    expect(zooms.at(-1)?.point).toEqual([40, 40]);
    // The midpoint wobbled as one finger moved before the other and came back,
    // so whatever it panned nets out.
    const pans = frame.port.messages.filter(
      (message): message is Extract<typeof message, { kind: "pan" }> => message.kind === "pan"
    );
    expect(pans.reduce((sum, pan) => sum + pan.dx, 0)).toBeCloseTo(0, 6);
    expect(pans.reduce((sum, pan) => sum + pan.dy, 0)).toBeCloseTo(0, 6);
  });

  it("forgets a finger that lifts off the surface, so the next tap draws", () => {
    frame = loadFrame();
    frame.scene({ tool: "bucket" });

    // A touch lands on the drawing and pours where it fell.
    pointerOf("pointerdown", 20, 20, 1, "touch");
    // It slides off the surface and lifts there, so the surface never hears
    // its pointerup and no capture ever brings it back.
    pointerOffSurface("pointerup", 20, 20, 1, "touch");

    // The next tap is one finger alone, so it pours rather than panning.
    pointerOf("pointerdown", 40, 30, 2, "touch");
    pointerOf("pointermove", 45, 30, 2, "touch");
    pointerOf("pointerup", 45, 30, 2, "touch");

    expect(frame.port.messages).toEqual([
      { kind: "pour", point: [20, 20] },
      { kind: "pour", point: [40, 30] },
    ]);
  });
});

describe("pinching and twisting a selected Layer (#796)", () => {
  /** One touch event on a target, carrying the finger's pointer id. */
  function touch(target: Element, type: string, x: number, y: number, pointerId: number): void {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(event, "pointerId", { value: pointerId });
    Object.defineProperty(event, "pointerType", { value: "touch" });
    target.dispatchEvent(event);
  }

  /** The box a selected Layer's pinch starts from: 20 by 10 mm about (100, 50). */
  const pinchBox = (overrides: Record<string, unknown> = {}) => ({
    box: { x: 100, y: 50, width: 20, height: 10, rotation: 0, ...overrides },
    handles: "corners",
  });

  /** One selected Layer carrying that box. */
  const pinched = (overrides: Record<string, unknown> = {}) =>
    sceneElement({ selected: true, movable: true, transform: pinchBox(), ...overrides });

  /** The Layer's own group, where a pinch previews the art. */
  const elementGroup = (): Element => {
    const group = document.querySelector('g[data-layer-id="e1"]');
    if (group === null) throw new Error("the Layer drew no group");
    return group;
  };

  /** The Layer's art, which the first finger lands on. */
  const art = (): Element => {
    const line = document.querySelector('g[data-layer-id="e1"] path.cover-line');
    if (line === null) throw new Error("the Layer drew no art");
    return line;
  };

  it("pinches a selected Layer to size, previews live, and sends one transformElement on release", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    // The first finger lands on the Layer, which selects it as a tap would.
    touch(art(), "pointerdown", 90, 50, 1);
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
    // The second finger starts the pinch, not a pan: the view stays put.
    touch(svg(), "pointerdown", 110, 50, 2);
    expect(svg().getAttribute("viewBox")).toBe("0 0 200 100");

    // Spreading the fingers to twice the distance doubles both sides live,
    // through the same preview a handle drag draws.
    touch(svg(), "pointermove", 80, 50, 1);
    touch(svg(), "pointermove", 120, 50, 2);
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) scale(2) translate(-100 -50)"
    );
    expect(svg().getAttribute("viewBox")).toBe("0 0 200 100");
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);

    touch(svg(), "pointerup", 80, 50, 1);
    touch(svg(), "pointerup", 120, 50, 2);
    // One gesture is one message, so it is one undo step.
    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 40, height: 20, rotation: 0 },
      },
    ]);
    // The preview holds until the controller answers, so the art never jumps back.
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) scale(2) translate(-100 -50)"
    );
    frame.scene({ elements: [pinched()] });
    expect(elementGroup().getAttribute("transform")).toBeNull();
  });

  it("pinches the selection when the first finger lands on one of its grips (a Cover departure)", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });
    // A short Label's coarse grip targets cover most of it on a phone, so a
    // finger meant for the Layer often lands on a grip.
    const grip = document.querySelector<SVGElement>(
      '.cover-transform-hit[data-cover-handle-hit]:not([data-cover-handle-hit="rotate"])'
    );
    expect(grip).not.toBeNull();

    touch(grip as SVGElement, "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    touch(svg(), "pointermove", 80, 50, 1);
    touch(svg(), "pointermove", 120, 50, 2);
    touch(svg(), "pointerup", 80, 50, 1);
    touch(svg(), "pointerup", 120, 50, 2);

    // One pinch, not a grip drag and not a pan of the view.
    expect(frame.port.messages.filter((message) => message.kind !== "select")).toEqual([
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 40, height: 20, rotation: 0 },
      },
    ]);
    expect(svg().getAttribute("viewBox")).toBe("0 0 200 100");
  });

  it("twists the Layer from the angle change, about the fingers' midpoint", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    // A quarter turn of the pair turns the Layer a quarter turn, at the same size.
    touch(svg(), "pointermove", 100, 40, 1);
    touch(svg(), "pointermove", 100, 60, 2);
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) rotate(90) translate(-100 -50)"
    );

    touch(svg(), "pointerup", 100, 40, 1);
    touch(svg(), "pointerup", 100, 60, 2);
    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 20, height: 10, rotation: 90 },
      },
    ]);
  });

  it("carries the Layer with the fingers' midpoint", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    // Both fingers slide ten right and five down at the same spread and angle.
    touch(svg(), "pointermove", 100, 55, 1);
    touch(svg(), "pointermove", 120, 55, 2);

    touch(svg(), "pointerup", 100, 55, 1);
    touch(svg(), "pointerup", 120, 55, 2);
    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 110, y: 55, width: 20, height: 10, rotation: 0 },
      },
    ]);
  });

  it("carries a Cover Label's cap size, scaling it with the width", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        pinched({
          transform: {
            box: { x: 100, y: 50, width: 40, height: 6, rotation: 0 },
            handles: "label",
            minSize: 2,
          },
        }),
      ],
    });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    touch(svg(), "pointermove", 80, 50, 1);
    touch(svg(), "pointermove", 120, 50, 2);
    touch(svg(), "pointerup", 80, 50, 1);
    touch(svg(), "pointerup", 120, 50, 2);

    // The corner's uniform growth, as one message with the cap size the
    // preview showed.
    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 80, height: 12, rotation: 0 },
        size: 12,
      },
    ]);
  });

  it("clamps the pinch to the minimum size the scene gives", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched({ transform: { ...pinchBox(), minSize: 8 } })] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    // A tenth of the spread would shrink the width to 2 mm, under the 8 mm floor.
    touch(svg(), "pointermove", 99, 50, 1);
    touch(svg(), "pointermove", 101, 50, 2);
    touch(svg(), "pointerup", 99, 50, 1);
    touch(svg(), "pointerup", 101, 50, 2);

    expect(frame.port.messages).toEqual([
      { kind: "select", id: "e1" },
      {
        kind: "transformElement",
        id: "e1",
        box: { x: 100, y: 50, width: 8, height: 4, rotation: 0 },
      },
    ]);
  });

  it("sends nothing when the fingers lift without moving", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    touch(svg(), "pointerup", 90, 50, 1);
    touch(svg(), "pointerup", 110, 50, 2);

    // The press selected, but the gesture never shaped anything.
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });

  it("pans when the first finger lands anywhere but the selected Layer", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    // Both fingers land on empty page, missing the Layer entirely.
    touch(svg(), "pointerdown", 10, 10, 1);
    touch(svg(), "pointerdown", 40, 40, 2);
    touch(svg(), "pointermove", 22, 10, 1);
    touch(svg(), "pointerup", 22, 10, 1);
    touch(svg(), "pointerup", 40, 40, 2);

    expect(frame.port.messages).toContainEqual(expect.objectContaining({ kind: "pan" }));
    expect(frame.port.messages).not.toContainEqual(
      expect.objectContaining({ kind: "transformElement" })
    );
  });

  it("pans on a locked Layer instead of pinching it", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched({ locked: true, movable: false })] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    // Both fingers slide right together, so their average does too.
    touch(svg(), "pointermove", 100, 50, 1);
    touch(svg(), "pointermove", 120, 50, 2);
    touch(svg(), "pointerup", 100, 50, 1);
    touch(svg(), "pointerup", 120, 50, 2);

    expect(frame.port.messages).toContainEqual(expect.objectContaining({ kind: "pan" }));
    expect(frame.port.messages).not.toContainEqual(
      expect.objectContaining({ kind: "transformElement" })
    );
  });

  it("cancels the pinch on Escape without posting it", () => {
    frame = loadFrame();
    frame.scene({ elements: [pinched()] });

    touch(art(), "pointerdown", 90, 50, 1);
    touch(svg(), "pointerdown", 110, 50, 2);
    touch(svg(), "pointermove", 80, 50, 1);
    touch(svg(), "pointermove", 120, 50, 2);
    expect(elementGroup().getAttribute("transform")).toBe(
      "translate(100 50) scale(2) translate(-100 -50)"
    );

    key("Escape");
    expect(elementGroup().getAttribute("transform")).toBeNull();
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);

    touch(svg(), "pointerup", 80, 50, 1);
    touch(svg(), "pointerup", 120, 50, 2);
    expect(frame.port.messages).toEqual([{ kind: "select", id: "e1" }]);
  });
});

describe("the on-stage text box (#800)", () => {
  /** A one-line label's layout, as the controller sends it. */
  const layout = (overrides: Record<string, unknown> = {}) => ({
    x: 100,
    y: 50,
    rotation: 30,
    width: 40,
    bend: 0,
    text: "Gulf",
    lines: 1,
    sizing: "auto",
    font: "Cinzel",
    fill: "#8b1a1a",
    size: 6,
    letterSpacing: 0.5,
    lineHeight: 7.2,
    ascent: 0.9,
    descent: 0.3,
    ...overrides,
  });
  const STRINGS = { label: "Cover Label text", placeholder: "Write your text here" };
  const field = () => document.querySelector<HTMLTextAreaElement>("textarea.cover-label-editor");
  const open = (overrides: Record<string, unknown> = {}) => {
    frame = loadFrame();
    frame.scene({
      labelEditor: STRINGS,
      editLabel: "e1",
      elements: [sceneElement({ selected: true, label: layout(), ...overrides })],
    });
  };
  /** One key pressed in the text box, which answers whether anything handled it. */
  const type = (name: string, init: KeyboardEventInit & { keyCode?: number } = {}) => {
    const event = new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    field()?.dispatchEvent(event);
    return event;
  };

  it("opens focused over the label on the scene that asks, in its type, named and prompted", () => {
    open();
    const box = field();
    if (box === null) throw new Error("the surface opened no text box");
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("Gulf");
    expect(box.getAttribute("aria-label")).toBe("Cover Label text");
    expect(box.placeholder).toBe("Write your text here");
    // 4 px per mm: the box draws at the zoom's screen size, turned with the label.
    expect(box.style.fontSize).toBe("24px");
    expect(box.style.lineHeight).toBe("28.8px");
    expect(box.style.letterSpacing).toBe("2px");
    expect(box.style.fontFamily).toContain("Cinzel");
    expect(box.style.whiteSpace).toBe("pre");
    expect(box.style.transform).toContain("rotate(30deg)");
    // The label's own ink hides while its text box stands in for it.
    expect(document.querySelector('[data-layer-id="e1"]')?.getAttribute("data-editing")).toBe(
      "true"
    );
  });

  it("wraps a fixed box at the label's width", () => {
    open({ label: layout({ sizing: "fixed", width: 30 }) });
    const box = field();
    expect(box?.style.whiteSpace).toBe("pre-wrap");
    expect(box?.wrap).toBe("soft");
    expect(box?.style.width).toBe("120px");
  });

  it("fits an empty auto box to its italic prompt, slant included, and a written one to its text", () => {
    // jsdom lays nothing out: the scroll width is 10 px a letter, in whatever
    // style the box holds when it is read.
    const styles: string[] = [];
    const scrollWidth = vi
      .spyOn(HTMLTextAreaElement.prototype, "scrollWidth", "get")
      .mockImplementation(function (this: HTMLTextAreaElement) {
        styles.push(this.style.fontStyle);
        return this.value.length * 10;
      });
    try {
      open({ label: layout({ text: "" }) });
      const box = field();
      if (box === null) throw new Error("the surface opened no text box");
      // 20 letters of prompt, a quarter em of slant at 24 px, and the caret's 2 px.
      expect(box.style.width).toBe("208px");
      expect(box.wrap).toBe("off");
      expect(styles).toContain("italic");
      expect(box.value).toBe("");
      expect(box.style.fontStyle).toBe("");

      box.value = "Gulf";
      box.dispatchEvent(new Event("input"));
      expect(box.style.width).toBe("42px");
    } finally {
      scrollWidth.mockRestore();
    }
  });

  it("measures an auto box unwrapped, at its longest line's own width", () => {
    // A soft-wrapping textarea reports its own box width, not the line's, so
    // the box turns wrapping off and measures at zero: that scroll width is
    // the longest line's own, as both Chromium and WebKitGTK report it.
    const readAt: string[] = [];
    const scrollWidth = vi
      .spyOn(HTMLTextAreaElement.prototype, "scrollWidth", "get")
      .mockImplementation(function (this: HTMLTextAreaElement) {
        readAt.push(this.style.width);
        const content = this.value.length * 10;
        if (this.wrap === "off") return content;
        const box = Number.parseFloat(this.style.width) || 0;
        return Math.min(content, Math.max(box, 10));
      });
    try {
      open({ label: layout({ text: "Gulf of Mexico" }) });
      const box = field();
      expect(box?.wrap).toBe("off");
      expect(box?.style.width).toBe("142px");
      expect(readAt.length).toBeGreaterThan(0);
      expect(readAt.every((width) => width === "0px")).toBe(true);
    } finally {
      scrollWidth.mockRestore();
    }
  });

  it("opens no box for a locked or hidden label, or on a scene that does not ask", () => {
    open({ locked: true });
    expect(field()).toBeNull();
    open({ hidden: true });
    expect(field()).toBeNull();
    frame = loadFrame();
    frame.scene({ elements: [sceneElement({ label: layout() })] });
    expect(field()).toBeNull();
  });

  it("keeps every key from the tool keys and the host while it is open", () => {
    open();
    // A key the text box let through would reach the stage and then the
    // window; a stopped one reaches neither.
    const seen: string[] = [];
    const listen = (event: KeyboardEvent) => seen.push(event.key);
    window.addEventListener("keydown", listen);
    try {
      for (const name of ["v", "e", " ", "z", "Enter"]) {
        const event = type(name, name === "z" ? { ctrlKey: true } : {});
        // Typing is never cancelled: the textarea writes the letter.
        expect(event.defaultPrevented).toBe(false);
      }
    } finally {
      window.removeEventListener("keydown", listen);
    }
    expect(seen).toEqual([]);
    expect(frame?.port.messages).toEqual([]);
  });

  it("commits a changed text on Escape as one labelText and keeps the ink hidden until the controller answers", () => {
    open();
    const box = field();
    if (box === null) throw new Error("no text box");
    box.value = "North\nSea";
    const escapeKey = type("Escape");
    expect(escapeKey.defaultPrevented).toBe(true);
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([{ kind: "labelText", id: "e1", text: "North\nSea" }]);
    expect(document.querySelector('[data-layer-id="e1"]')?.getAttribute("data-editing")).toBe(
      "true"
    );
    frame?.scene({ elements: [sceneElement({ selected: true, label: layout() })] });
    expect(document.querySelector('[data-layer-id="e1"]')?.getAttribute("data-editing")).toBeNull();
  });

  it("commits on Ctrl+Enter and when focus leaves, and posts nothing when the text is unchanged", () => {
    open();
    type("Enter", { ctrlKey: true });
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([]);

    open();
    const box = field();
    if (box === null) throw new Error("no text box");
    box.value = "Bay";
    box.blur();
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([{ kind: "labelText", id: "e1", text: "Bay" }]);
  });

  it("ignores the composing Escape and Ctrl+Enter that belong to an IME", () => {
    open();
    const box = field();
    if (box === null) throw new Error("no text box");
    box.value = "Bay";

    // The IME's own keys: still composing, and Safari's commit key that only
    // `keyCode` 229 tells apart. None may commit, and none cancels the key.
    const composing = [
      type("Enter", { ctrlKey: true, isComposing: true }),
      type("Enter", { ctrlKey: true, keyCode: 229 }),
      type("Escape", { isComposing: true }),
      type("Escape", { keyCode: 229 }),
    ];
    for (const event of composing) expect(event.defaultPrevented).toBe(false);
    expect(field()).not.toBeNull();
    expect(frame?.port.messages).toEqual([]);

    // The author's Ctrl+Enter still commits.
    type("Enter", { ctrlKey: true });
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([{ kind: "labelText", id: "e1", text: "Bay" }]);
  });

  it("commits on Tab, which still moves focus on, and when the window loses focus", () => {
    open();
    const box = field();
    if (box === null) throw new Error("no text box");
    box.value = "Sound";
    const tab = type("Tab");
    expect(tab.defaultPrevented).toBe(false);
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([{ kind: "labelText", id: "e1", text: "Sound" }]);

    open();
    const again = field();
    if (again === null) throw new Error("no text box");
    again.value = "Strait";
    window.dispatchEvent(new Event("blur"));
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([{ kind: "labelText", id: "e1", text: "Strait" }]);
  });

  it("commits before a press on the stage does what it does", () => {
    open();
    const box = field();
    if (box === null) throw new Error("no text box");
    box.value = "Sound";
    pointer(svg(), "pointerdown", 10, 10);
    expect(frame?.port.messages[0]).toEqual({ kind: "labelText", id: "e1", text: "Sound" });
    expect(frame?.port.messages[1]).toEqual({ kind: "select", id: null });
  });

  it("closes without a commit when the label is locked or undone away", () => {
    open();
    frame?.scene({ elements: [sceneElement({ locked: true, label: layout() })] });
    expect(field()).toBeNull();
    expect(frame?.port.messages).toEqual([]);
  });

  it("hides the bend handle and the grips while it is open, and a multi-line label never bends", () => {
    open({
      transform: { box: { x: 100, y: 47, width: 40, height: 6, rotation: 0 }, handles: "label" },
    });
    expect(document.querySelector("circle.cover-bend-handle")).toBeNull();
    expect(document.querySelector("[data-transform]")).toBeNull();
    type("Escape");
    expect(document.querySelector("circle.cover-bend-handle")).not.toBeNull();

    frame = loadFrame();
    frame.scene({
      elements: [sceneElement({ selected: true, label: layout({ lines: 3 }) })],
    });
    expect(document.querySelector("circle.cover-bend-handle")).toBeNull();
  });

  it("draws a multi-line label as a tspan per line, one line height apart", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          shapes: [
            {
              text: "North\nSea",
              x: 100,
              y: 50,
              size: 6,
              fill: "#000",
              anchor: "middle",
              lines: ["North", "Sea"],
              lineHeight: 7.2,
              style: "font-kerning:none;font-variant-ligatures:none",
            },
          ],
        }),
      ],
    });
    const spans = [...document.querySelectorAll("text.cover-line tspan")];
    expect(spans.map((span) => span.textContent)).toEqual(["North", "Sea"]);
    expect(spans.map((span) => span.getAttribute("y"))).toEqual(["50", "57.2"]);
    expect(document.querySelector("text.cover-line")?.getAttribute("style")).toMatch(
      /font-kerning: ?none/
    );
  });

  it("sends a corner drag's cap size scaled from the label's own, not the box height", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          selected: true,
          movable: true,
          label: layout({ rotation: 0, lines: 2 }),
          transform: {
            box: { x: 100, y: 50.6, width: 40, height: 13.2, rotation: 0 },
            handles: "label",
          },
        }),
      ],
    });
    // Drag the bottom-right corner out until the box is twice as tall.
    const corner = document.querySelector('[data-cover-handle-hit="se"]');
    if (corner === null) throw new Error("no se grip");
    pointer(corner, "pointerdown", 120, 57.2);
    pointer(svg(), "pointermove", 160, 70.4);
    pointer(svg(), "pointerup", 160, 70.4);
    const [message] = frame.port.messages as unknown as {
      size?: number;
      box: { height: number };
    }[];
    expect(message.box.height).toBeCloseTo(26.4, 1);
    expect(message.size).toBeCloseTo(12, 1);
  });

  it("seats the box from the label's left or right edge as it aligns, in its weight and slant (#1113)", () => {
    // A fixed box is 40 mm, 160 px at 4 px per mm, and jsdom measures nothing,
    // so its width is the one the surface set.
    const hang = () => /translate\((-?[\d.]+)px/.exec(field()?.style.transform ?? "")?.[1];

    open({ label: layout({ sizing: "fixed", rotation: 0 }) });
    expect(hang()).toBe("-80");
    expect(field()?.style.textAlign).toBe("center");

    open({ label: layout({ sizing: "fixed", rotation: 0, align: "left" }) });
    expect(hang()).toBe("0");
    expect(field()?.style.textAlign).toBe("left");

    open({
      label: layout({ sizing: "fixed", rotation: 0, align: "right", weight: "bold", italic: true }),
    });
    expect(hang()).toBe("-160");
    expect(field()?.style.textAlign).toBe("right");
    expect(field()?.style.fontWeight).toBe("bold");
    expect(field()?.style.fontStyle).toBe("italic");
  });

  it("gives an italic label's empty box its slant back after measuring the prompt (#1113)", () => {
    open({ label: layout({ text: "", italic: true }) });
    expect(field()?.style.fontStyle).toBe("italic");
  });
});

describe("a short label's side grips (#800)", () => {
  it("keeps the middle of each side for its side grip, however tall the corners' hit areas", () => {
    frame = loadFrame();
    // 4 px per mm: a 24 px hit is 6 mm, as tall as this 6 mm label's whole box.
    frame.scene({
      elements: [
        sceneElement({
          selected: true,
          transform: {
            box: { x: 100, y: 47, width: 40, height: 6, rotation: 0 },
            handles: "label",
          },
        }),
      ],
    });
    const hit = (id: string) => {
      const rect = document.querySelector(`[data-cover-handle-hit="${id}"]`);
      if (rect === null) throw new Error(`no ${id} grip`);
      return { y: Number(rect.getAttribute("y")), height: Number(rect.getAttribute("height")) };
    };
    // The corners reach 60% of the box's height, centred on their corner.
    expect(hit("ne").height).toBeCloseTo(3.6, 5);
    expect(hit("se").height).toBeCloseTo(3.6, 5);
    // So the side's own middle, on the box's centre line, is no corner's.
    expect(hit("ne").y + hit("ne").height).toBeLessThan(0);
    expect(hit("se").y).toBeGreaterThan(0);
    expect(hit("e").height).toBeCloseTo(6, 5);
  });
});

describe("a Cover Layer's markup (#1113)", () => {
  /** A Picture's export markup: a 400 by 200 px image, drawn at 0.2 mm per px. */
  const PICTURE = '<image href="data:image/png;base64,AAAA" x="0" y="0" width="400" height="200"/>';

  /** The hit-only box the controller sends beside the markup, 80 by 40 mm. */
  const pictureHit = () =>
    shape({
      d: "M 0 0 L 80 0 L 80 40 L 0 40 Z",
      stroke: null,
      strokeWidth: 0,
      fill: "transparent",
      hitOnly: true,
    });

  const picture = (overrides: Record<string, unknown> = {}) =>
    sceneElement({
      id: "pic",
      movable: true,
      shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 0.2 }],
      ...overrides,
    });

  const markup = (): Element => {
    const group = document.querySelector('g[data-layer-id="pic"] g.cover-markup');
    if (group === null) throw new Error("the surface drew no markup");
    return group;
  };

  const hitOf = (): Element => {
    const hit = document.querySelector('g[data-layer-id="pic"] path.cover-hit');
    if (hit === null) throw new Error("the picture drew no hit path");
    return hit;
  };

  /** Watches the drawing for nodes added to it, read back without waiting. */
  function watchAdded(): { images(): Element[]; stop(): void } {
    const added: Node[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) added.push(...record.addedNodes);
    });
    observer.observe(svg(), { childList: true, subtree: true });
    const take = () => {
      for (const record of observer.takeRecords()) added.push(...record.addedNodes);
    };
    return {
      images() {
        take();
        return added.flatMap((node) =>
          node instanceof Element
            ? [...(node.localName === "image" ? [node] : []), ...node.querySelectorAll("image")]
            : []
        );
      },
      stop() {
        observer.disconnect();
      },
    };
  }

  it("draws a Layer's markup as SVG in a group scaled into page millimetres", () => {
    frame = loadFrame();
    frame.scene({ elements: [picture()] });

    expect(markup().getAttribute("transform")).toBe("scale(0.2)");
    const image = markup().querySelector("image");
    expect(image?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(image?.getAttribute("width")).toBe("400");
    // The markup is picked by the hit-only box beside it, which paints no ink.
    expect(document.querySelectorAll('g[data-layer-id="pic"] path.cover-hit')).toHaveLength(1);
    expect(document.querySelectorAll('g[data-layer-id="pic"] path.cover-line')).toHaveLength(0);
  });

  it("writes the scale to six decimals, so a 300 dpi Cover lands to the micrometre", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        picture({ shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 25.4 / 300 }] }),
      ],
    });

    expect(markup().getAttribute("transform")).toBe("scale(0.084667)");
  });

  it("moves a Layer's markup without adding an <image> or rebuilding its group", () => {
    frame = loadFrame();
    frame.scene({ elements: [picture()] });
    const group = markup();
    const image = group.querySelector("image");
    const watch = watchAdded();
    try {
      // A whole Select drag, past the threshold, then the controller's answer
      // with the Layer's markup unchanged.
      pointer(hitOf(), "pointerdown", 40, 20);
      pointer(svg(), "pointermove", 50, 25);
      pointer(svg(), "pointermove", 60, 30);
      expect(document.querySelector('g[data-layer-id="pic"]')?.getAttribute("transform")).toBe(
        "translate(20 10)"
      );
      pointer(svg(), "pointerup", 60, 30);
      frame.scene({ elements: [picture({ selected: true })] });

      // The picture never blinked: no <image> was added, and the drawn one is
      // the same node the drag started with.
      expect(watch.images()).toEqual([]);
      expect(markup()).toBe(group);
      expect(markup().querySelector("image")).toBe(image);
      expect(frame.port.messages).toEqual([
        { kind: "select", id: "pic" },
        { kind: "move", id: "pic", dx: 20, dy: 10 },
      ]);
    } finally {
      watch.stop();
    }
  });

  it("rebuilds the markup once when the Layer's art changes", () => {
    frame = loadFrame();
    frame.scene({ elements: [picture()] });
    const image = markup().querySelector("image");
    const watch = watchAdded();
    try {
      // The watcher sees a real change, so the drag's empty list above is no
      // blind spot.
      const recoloured = PICTURE.replace('width="400"', 'width="401"');
      frame.scene({
        elements: [
          picture({ shapes: [pictureHit(), { kind: "markup", svg: recoloured, scale: 0.2 }] }),
        ],
      });
      expect(watch.images()).toHaveLength(1);
      expect(markup().querySelector("image")).not.toBe(image);
      expect(markup().querySelector("image")?.getAttribute("width")).toBe("401");
    } finally {
      watch.stop();
    }
  });

  it("keeps the picture when only the scale changes, as a new page size does", () => {
    frame = loadFrame();
    frame.scene({ elements: [picture()] });
    const image = markup().querySelector("image");

    frame.scene({
      elements: [
        picture({ shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 0.25 }] }),
      ],
    });

    expect(markup().getAttribute("transform")).toBe("scale(0.25)");
    expect(markup().querySelector("image")).toBe(image);
  });

  it("applies a markup offset as a translation inside the scale", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        picture({
          shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 0.2, offset: [12.5, -3] }],
        }),
      ],
    });

    expect(markup().getAttribute("transform")).toBe("scale(0.2) translate(12.5 -3)");
  });

  it("keeps the same <image> when a second scene only changes the offset", () => {
    frame = loadFrame();
    const at = (dx: number, dy: number) =>
      picture({
        shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 0.2, offset: [dx, dy] }],
      });
    frame.scene({ elements: [at(10, 20)] });
    const group = markup();
    const image = group.querySelector("image");
    expect(image).not.toBeNull();
    const watch = watchAdded();
    try {
      frame.scene({ elements: [at(35, -5)] });

      expect(markup()).toBe(group);
      expect(markup().querySelector("image")).toBe(image);
      expect(markup().getAttribute("transform")).toBe("scale(0.2) translate(35 -5)");
      expect(watch.images()).toEqual([]);
    } finally {
      watch.stop();
    }
  });

  it("ignores a malformed markup offset", () => {
    frame = loadFrame();
    for (const offset of [[1, 2, 3], [1], ["1", 2], [Number.NaN, 2], [1, Infinity], null]) {
      frame.scene({
        elements: [
          picture({
            shapes: [pictureHit(), { kind: "markup", svg: PICTURE, scale: 0.2, offset }],
          }),
        ],
      });
      expect(markup().getAttribute("transform")).toBe("scale(0.2)");
    }
  });

  it("keeps the scene's definitions in place across a drag", () => {
    frame = loadFrame();
    const defs = ['<linearGradient id="sky"><stop offset="0" stop-color="#fff"/></linearGradient>'];
    frame.scene({ defs, elements: [picture()] });
    const gradient = document.querySelector("defs linearGradient#sky");

    pointer(hitOf(), "pointerdown", 40, 20);
    pointer(svg(), "pointermove", 60, 30);
    pointer(svg(), "pointerup", 60, 30);
    frame.scene({ defs, elements: [picture()] });

    expect(document.querySelector("defs linearGradient#sky")).toBe(gradient);
  });

  it("traces a selected markup Layer by its hit path alone", () => {
    frame = loadFrame();
    frame.scene({ elements: [picture({ selected: true })] });

    const traces = Array.from(document.querySelectorAll("path.cover-selection"));
    expect(traces.map((trace) => trace.getAttribute("d"))).toEqual([
      "M 0 0 L 80 0 L 80 40 L 0 40 Z",
    ]);
  });

  it("drops markup with no art or no scale", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({
          id: "broken",
          shapes: [
            { kind: "markup", svg: "", scale: 0.2 },
            { kind: "markup", svg: PICTURE, scale: 0 },
            { kind: "markup", svg: PICTURE },
            { kind: "markup", scale: 0.2 },
          ],
        }),
      ],
    });

    expect(document.querySelector("g.cover-markup")).toBeNull();
    expect(document.querySelector('[data-layer-id="broken"]')).toBeNull();
  });

  it("keeps the markup's own nodes from the pointer, so only the hit path picks", () => {
    expect(STAGE_CSS).toMatch(/\.cover-markup,\s*\.cover-markup \*\s*\{\s*pointer-events:\s*none/);
  });
});

describe("the Cover's DOM hooks (#1113)", () => {
  it("names the page, the selection, and every grip for tests and specs", () => {
    frame = loadFrame();
    frame.scene({
      elements: [
        sceneElement({ id: "line", selected: true }),
        sceneElement({ id: "other", shapes: [shape({ d: "M 1 1 L 2 2" })] }),
      ],
    });
    expect(document.querySelector('[data-testid="cover-page"]')?.tagName.toLowerCase()).toBe(
      "rect"
    );
    expect(document.querySelector('[data-testid="cover-selection"]')?.getAttribute("class")).toBe(
      "cover-selection"
    );

    frame.scene({
      elements: [
        sceneElement({
          selected: true,
          label: { x: 100, y: 50, rotation: 0, width: 40, bend: 0 },
          transform: {
            box: { x: 100, y: 50, width: 64, height: 34, rotation: 0 },
            handles: "all",
          },
        }),
      ],
    });
    expect(document.querySelector('[data-testid="cover-selection"]')?.getAttribute("class")).toBe(
      "cover-transform-box"
    );
    for (const name of ["nw", "n", "ne", "e", "se", "s", "sw", "w", "rotate"]) {
      const grip = document.querySelector(`[data-testid="cover-handle-${name}"]`);
      expect(grip?.getAttribute("data-cover-handle"), name).toBe(name);
    }
    expect(document.querySelector('[data-testid="cover-handle-bend"]')?.tagName).toBe("circle");
  });
});

describe("sharing the host's document (#1113)", () => {
  it("gives the stage back the host's own name once a Pen line ends", () => {
    frame = loadFrame({ label: "Cover" });
    frame.scene({ tool: "pen" });
    expect(frame.surface.getAttribute("aria-label")).toBe("Cover");

    key("Enter");
    expect(frame.surface.getAttribute("aria-label")).toBe("Pen line, 1 point");
    key("Escape");
    expect(frame.surface.getAttribute("aria-label")).toBe("Cover");
  });

  it("keeps a press, a double click, and a wheel in the text box out of the stage", () => {
    frame = loadFrame();
    frame.scene({
      labelEditor: { label: "Text", placeholder: "" },
      editLabel: "e1",
      elements: [
        sceneElement({
          selected: true,
          label: { x: 100, y: 50, rotation: 0, width: 40, bend: 0, text: "Gulf" },
        }),
      ],
    });
    const box = document.querySelector("textarea.cover-label-editor");
    if (box === null) throw new Error("the surface opened no text box");
    // The box lives inside the stage, so its events bubble through it.
    expect(frame.surface.contains(box)).toBe(true);

    pointer(box, "pointerdown", 100, 50);
    pointer(box, "dblclick", 100, 50);
    const wheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: 100,
    });
    box.dispatchEvent(wheel);

    // Placing the caret is the box's own: it stays open and nothing is posted.
    expect(document.querySelector("textarea.cover-label-editor")).toBe(box);
    expect(wheel.defaultPrevented).toBe(false);
    expect(frame.port.messages).toEqual([]);
  });

  it("lets go of Space when the window loses focus, whose keyup the stage never hears", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });
    key(" ");
    window.dispatchEvent(new Event("blur"));

    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 10);
    pointer(svg(), "pointerup", 20, 10);

    expect(frame.port.messages).toEqual([
      {
        kind: "stroke",
        points: [
          [10, 10],
          [20, 10],
        ],
      },
    ]);
  });

  it("lets go of Space when focus leaves the stage, but not when it moves into the stage", () => {
    frame = loadFrame();
    frame.scene({ tool: "pencil" });
    const inside = document.createElement("button");
    frame.surface.append(inside);
    const outside = document.createElement("button");
    document.body.append(outside);

    key(" ");
    frame.surface.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: inside })
    );
    pointer(svg(), "pointerdown", 10, 10);
    pointer(svg(), "pointermove", 20, 10);
    pointer(svg(), "pointerup", 20, 10);
    expect(frame.port.messages).toEqual([{ kind: "pan", dx: -10, dy: 0 }]);

    frame.surface.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: outside })
    );
    pointer(svg(), "pointerdown", 30, 30);
    pointer(svg(), "pointermove", 40, 30);
    pointer(svg(), "pointerup", 40, 30);
    expect(frame.port.messages.at(-1)).toEqual({
      kind: "stroke",
      points: [
        [30, 30],
        [40, 30],
      ],
    });
  });

  it("stops listening, unhooks the port, and empties the stage on cleanup", () => {
    frame = loadFrame({ label: "Cover" });
    frame.scene({ tool: "pen", elements: [sceneElement()] });
    key("Enter");
    const stageElement = frame.surface;
    const port = frame.port;

    for (const cleanup of frame.cleanups) cleanup();

    expect(stageElement.querySelector("svg")).toBeNull();
    expect(port.onmessage).toBeNull();
    expect(stageElement.getAttribute("aria-label")).toBe("Cover");
    pointer(stageElement, "pointerdown", 10, 10);
    expect(key("ArrowRight").defaultPrevented).toBe(false);
    expect(port.messages).toEqual([]);
  });
});
