import { describe, expect, it, vi } from "vitest";
import { type CoverEditor, createCoverEditor } from "@/features/covers/editor/cover-editor";
import {
  createCoverController,
  type CoverController,
  type CoverControllerOptions,
  type CoverLayerNames,
} from "@/features/covers/stage/cover-controller";
import type {
  CoverFill,
  CoverLabel,
  CoverLayer,
  CoverLine,
  CoverLineShape,
  CoverPicture,
  CoverSceneV2,
} from "@/features/covers/scene/v2";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { StagePoint } from "@/features/covers/stage/frame-protocol";

const DOC: CoverDoc = { width: 600, height: 900, dpi: 300, bleed: 0, safeMargin: 50 };
const MM_PER_INCH = 25.4;
const PX_PER_MM = DOC.dpi / MM_PER_INCH;
const STROKE_COLOR = "#123456";
const FILL_COLOR = "#00ff00";
const LAYER_NAMES: CoverLayerNames = {
  label: "Label",
  line: "Line",
  ellipse: "Ellipse",
  rectangle: "Rectangle",
  polygon: "Polygon",
};

function controllerOptions(over: Partial<CoverControllerOptions> = {}): CoverControllerOptions {
  return {
    strokeColor: () => STROKE_COLOR,
    fillColor: () => FILL_COLOR,
    strokeWidth: () => 4,
    layerNames: () => LAYER_NAMES,
    ...over,
  };
}

function mm(pxValue: number): number {
  return pxValue / PX_PER_MM;
}

function point(xPx: number, yPx: number): StagePoint {
  return [mm(xPx), mm(yPx)];
}

function sceneOf(...layers: CoverLayer[]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: {},
    layers,
  };
}

function label(over: Partial<CoverLabel> = {}): CoverLabel {
  return {
    id: "title",
    name: "Title",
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
    font: "Georgia",
    size: 32,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "auto",
    bend: 0,
    fill: { type: "solid", color: "#000000" },
    ...over,
  };
}

function picture(over: Partial<CoverPicture> = {}): CoverPicture {
  return {
    id: "pic",
    name: "Picture",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "picture",
    x: 100,
    y: 200,
    width: 120,
    height: 60,
    rotation: 0,
    image: "img-1",
    ...over,
  };
}

function ring(over: Partial<CoverLine> = {}): CoverLine {
  return {
    id: "ring",
    name: "Ring",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "line",
    points: [
      [0, 0],
      [120, 0],
      [120, 120],
      [0, 120],
    ],
    closed: true,
    curves: [false, false, false, false],
    stroke: { color: STROKE_COLOR, width: 4 },
    ...over,
  };
}

function setup(...layers: CoverLayer[]): { editor: CoverEditor; controller: CoverController } {
  const editor = createCoverEditor(sceneOf(...layers));
  const controller = createCoverController(editor, controllerOptions());
  return { editor, controller };
}

function close(actual: number, expected: number): void {
  expect(actual).toBeCloseTo(expected, 5);
}

describe("createCoverController() editor subscription", () => {
  it("listens to the editor only while it has listeners of its own", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const subscribe = vi.spyOn(editor, "subscribe");
    const controller = createCoverController(editor, controllerOptions());
    expect(subscribe).not.toHaveBeenCalled();

    const listener = vi.fn();
    const stop = controller.subscribe(listener);
    const stopSecond = controller.subscribe(() => {});
    expect(subscribe).toHaveBeenCalledTimes(1);
    editor.dispatch({ type: "select", id: "title" });
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    stopSecond();
    editor.dispatch({ type: "select", id: null });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reads a selection made while nobody listened, as one stable view", () => {
    const { editor, controller } = setup(label());
    editor.dispatch({ type: "select", id: "title" });
    const first = controller.view();
    expect(first.selectedId).toBe("title");
    expect(controller.view()).toBe(first);
  });
});

describe("createCoverController()", () => {
  it("selects a Layer, clears the selection, and ignores an unknown id", () => {
    const { editor, controller } = setup(label());
    controller.handle({ kind: "select", id: "title" });
    expect(editor.selectedId).toBe("title");
    expect(controller.view().selectedId).toBe("title");

    const scene = editor.scene;
    controller.handle({ kind: "select", id: "missing" });
    expect(editor.selectedId).toBe("title");
    expect(editor.scene).toBe(scene);

    controller.handle({ kind: "select", id: null });
    expect(editor.selectedId).toBeNull();
    expect(controller.view().selectedId).toBeNull();
  });

  it("moves by a millimetre offset converted once to px", () => {
    const { editor, controller } = setup(label());
    controller.handle({ kind: "move", id: "title", dx: mm(30), dy: mm(-10) });
    const layer = editor.scene.layers[0] as CoverLabel;
    close(layer.x, 130);
    close(layer.y, 190);

    const scene = editor.scene;
    controller.handle({ kind: "move", id: "missing", dx: mm(5), dy: 0 });
    expect(editor.scene).toBe(scene);
  });

  it("applies a centre-based transform box as a top-left Cover box", () => {
    const { editor, controller } = setup(picture());
    controller.handle({
      kind: "transformElement",
      id: "pic",
      box: {
        x: mm(200),
        y: mm(300),
        width: mm(160),
        height: mm(80),
        rotation: 30,
      },
    });
    const layer = editor.scene.layers[0] as CoverPicture;
    close(layer.x, 120);
    close(layer.y, 260);
    close(layer.width, 160);
    close(layer.height, 80);
    expect(layer.rotation).toBe(30);
  });

  it("scales a Label's cap size from a transform box, and fixes a side's width", () => {
    const { editor, controller } = setup(label());
    controller.handle({
      kind: "transformElement",
      id: "title",
      box: { x: mm(100), y: mm(200), width: mm(180), height: mm(80), rotation: 10 },
      size: mm(64),
    });
    let layer = editor.scene.layers[0] as CoverLabel;
    close(layer.size, 64);
    close(layer.width, 180);
    close(layer.x, 10);
    close(layer.y, 160);
    expect(layer.sizing).toBe("fixed");
    expect(layer.rotation).toBe(10);

    controller.handle({
      kind: "transformElement",
      id: "title",
      box: { x: mm(100), y: mm(200), width: mm(90), height: mm(40), rotation: 10 },
    });
    layer = editor.scene.layers[0] as CoverLabel;
    close(layer.size, 64);
    close(layer.width, 90);
    expect(layer.sizing).toBe("fixed");
  });

  it("turns a Label without fixing its auto box", () => {
    const { editor, controller } = setup(label());
    controller.handle({
      kind: "transformElement",
      id: "title",
      box: { x: mm(160), y: mm(220), width: mm(120), height: mm(40), rotation: 45 },
      size: mm(32),
    });
    const layer = editor.scene.layers[0] as CoverLabel;
    expect(layer.rotation).toBe(45);
    expect(layer.sizing).toBe("auto");
    expect(layer.width).toBe(120);
  });

  it("writes a Shape line's geometry from a transform box, recomputing its outline", () => {
    const shape: CoverLineShape = {
      kind: "rectangle",
      cx: 60,
      cy: 60,
      width: 120,
      height: 120,
      rotation: 0,
      sides: 4,
      cornerRadius: 0,
    };
    const { editor, controller } = setup(ring({ shape }));
    controller.handle({
      kind: "transformElement",
      id: "ring",
      box: {
        x: mm(80),
        y: mm(90),
        width: mm(140),
        height: mm(100),
        rotation: 45,
      },
    });
    const layer = editor.scene.layers[0] as CoverLine;
    expect(layer.shape).toBeDefined();
    close(layer.shape?.cx ?? 0, 80);
    close(layer.shape?.cy ?? 0, 90);
    close(layer.shape?.width ?? 0, 140);
    close(layer.shape?.height ?? 0, 100);
    expect(layer.shape?.rotation).toBe(45);
    expect(layer.points.length).toBeGreaterThan(2);
  });

  it("bends a Label in px, ignoring ids that are not Labels", () => {
    const { editor, controller } = setup(label(), picture());
    controller.handle({ kind: "bendLabel", id: "title", bend: mm(12) });
    close((editor.scene.layers[0] as CoverLabel).bend, 12);

    const scene = editor.scene;
    controller.handle({ kind: "bendLabel", id: "pic", bend: mm(2) });
    controller.handle({ kind: "bendLabel", id: "missing", bend: mm(2) });
    expect(editor.scene).toBe(scene);
  });

  it("inserts a Label at the point with the Text tool, selects it, and opens its text box", () => {
    const { editor, controller } = setup();
    controller.setTool("text");
    controller.handle({ kind: "insert", point: point(300, 400) });
    expect(editor.scene.layers).toHaveLength(1);
    const layer = editor.scene.layers[0] as CoverLabel;
    expect(layer.kind).toBe("label");
    expect(layer.text).toBe("");
    close(layer.x, 300 - layer.width / 2);
    close(layer.y, 400 - layer.height / 2);
    expect(editor.selectedId).toBe(layer.id);
    expect(controller.view().editLabel).toBe(layer.id);
  });

  it("places no Label for the Insert tool, which uploads a Picture instead", () => {
    const { editor, controller } = setup();
    controller.setTool("insert");
    controller.handle({ kind: "insert", point: point(300, 400) });
    expect(editor.scene.layers).toHaveLength(0);
  });

  it("names new Layers in the language's words and draws with the tool defaults", () => {
    const names: CoverLayerNames = {
      label: "Etiqueta",
      line: "Línea",
      ellipse: "Elipse",
      rectangle: "Rectángulo",
      polygon: "Polígono",
    };
    const editor = createCoverEditor(sceneOf());
    const controller = createCoverController(
      editor,
      controllerOptions({
        layerNames: () => names,
        strokeWidth: () => 7,
        strokeColor: () => "#abcdef",
        fillColor: () => "#fedcba",
      })
    );
    controller.setTool("pencil");
    controller.handle({ kind: "stroke", points: [point(0, 0), point(30, 10)] });
    const line = editor.scene.layers[0] as CoverLine;
    expect(line.name).toBe("Línea 1");
    expect(line.stroke).toEqual({ color: "#abcdef", width: 7 });

    controller.setTool("rectangle");
    controller.handle({
      kind: "shape",
      shape: "rectangle",
      start: point(10, 10),
      end: point(80, 60),
      constrain: false,
    });
    expect(editor.scene.layers[1]?.name).toBe("Rectángulo 1");

    controller.setTool("text");
    controller.handle({ kind: "insert", point: point(100, 100) });
    const label = editor.scene.layers[2] as CoverLabel;
    expect(label.name).toBe("Etiqueta");
    expect(label.fill).toEqual({ type: "solid", color: "#fedcba" });
  });

  it("edits and commits Label text; a blank commit keeps the Label", () => {
    const { editor, controller } = setup(label());
    controller.handle({ kind: "editLabel", id: "title" });
    expect(controller.view().editLabel).toBe("title");

    controller.handle({ kind: "labelText", id: "title", text: "   " });
    const kept = editor.scene.layers[0] as CoverLabel;
    expect(kept.kind).toBe("label");
    expect(kept.text).toBe("");
    expect(controller.view().editLabel).toBeNull();

    controller.handle({ kind: "editLabel", id: "title" });
    controller.handle({ kind: "labelText", id: "title", text: "Hello\r\nWorld" });
    expect((editor.scene.layers[0] as CoverLabel).text).toBe("Hello\nWorld");
    expect(controller.view().editLabel).toBeNull();

    const scene = editor.scene;
    controller.handle({ kind: "labelText", id: "missing", text: "x" });
    expect(editor.scene).toBe(scene);
  });

  it("hands out each text box request once, even for an already selected Label", () => {
    const { editor, controller } = setup(label());
    const requests: (string | null)[] = [];
    // The stage's push: it takes the pending request, then reads the view.
    const push = () => {
      requests.push(controller.takeEditLabel());
      controller.view();
    };
    editor.subscribe(push);
    controller.subscribe(push);

    // The first double click selects the Label, so the editor publishes too.
    controller.handle({ kind: "editLabel", id: "title" });
    expect(requests).toEqual(["title"]);
    // Closing without a text commit posts nothing, so the second double click
    // finds the Label already selected and changes no editor scene.
    controller.handle({ kind: "editLabel", id: "title" });
    expect(requests).toEqual(["title", "title"]);

    // A later scene carries no request: a closed box must not reopen itself.
    controller.setTool("hand");
    expect(requests).toEqual(["title", "title", null]);
  });

  it("closes the text box before the text lands, so the next scene never reopens it", () => {
    const { editor, controller } = setup(label());
    controller.handle({ kind: "editLabel", id: "title" });
    const seen: (string | null | undefined)[] = [];
    // The stage redraws from the editor's own notification, mid-dispatch.
    editor.subscribe(() => seen.push(controller.view().editLabel));
    controller.handle({ kind: "labelText", id: "title", text: "Hello" });
    expect(seen).toEqual([null]);
  });

  it("names a new Label by its first line, and keeps a name the author gave", () => {
    const { editor, controller } = setup();
    controller.setTool("text");
    controller.handle({ kind: "insert", point: [20, 20] });
    const id = editor.scene.layers[0]?.id ?? "";
    controller.handle({ kind: "labelText", id, text: "Hello Cover\nSubtitle" });
    expect(editor.scene.layers[0]?.name).toBe("Hello Cover");

    const named = setup(label());
    named.controller.handle({ kind: "labelText", id: "title", text: "Other" });
    expect(named.editor.scene.layers[0]?.name).toBe("Title");
  });

  it("places a keyboard Label at the view centre, pulled onto the page", () => {
    const { editor, controller } = setup();
    controller.insertAtViewCentre();
    const placed = editor.scene.layers[0] as CoverLabel;
    close(placed.x + placed.width / 2, DOC.width / 2);
    expect(controller.view().editLabel).toBe(placed.id);
    expect(controller.view().selectedId).toBe(placed.id);

    controller.panBy(1000, 0);
    controller.insertAtViewCentre();
    const clamped = editor.scene.layers[1] as CoverLabel;
    close(clamped.x + clamped.width / 2, DOC.width);
  });

  it("makes a smoothed Pencil Line from a stroke", () => {
    const { editor, controller } = setup();
    controller.handle({
      kind: "stroke",
      points: [point(0, 0), point(50, 40), point(100, 0)],
    });
    const layer = editor.scene.layers[0] as CoverLine;
    expect(layer.kind).toBe("line");
    expect(layer.points).toHaveLength(3);
    close(layer.points[0][0], 0);
    close(layer.points[1][1], 40);
    close(layer.points[2][0], 100);
    expect(layer.curves).toEqual([false, false]);
    expect(layer.closed).toBe(false);
    expect(layer.stroke).toEqual({ color: STROKE_COLOR, width: 4 });
  });

  it("keeps the Pen's curves and closure", () => {
    const { editor, controller } = setup();
    controller.handle({
      kind: "line",
      points: [point(0, 0), point(80, 0), point(80, 60)],
      curves: [false, true],
      closed: true,
    });
    const layer = editor.scene.layers[0] as CoverLine;
    expect(layer.points).toHaveLength(3);
    close(layer.points[2][1], 60);
    expect(layer.curves).toEqual([false, true, false]);
    expect(layer.closed).toBe(true);
    expect(layer.stroke.color).toBe(STROKE_COLOR);
  });

  it("numbers new Layers per kind, past the highest number in use", () => {
    const { editor, controller } = setup();
    const stroke = () =>
      controller.handle({ kind: "stroke", points: [point(0, 0), point(50, 40), point(100, 0)] });
    const rectangle = () =>
      controller.handle({
        kind: "shape",
        shape: "rectangle",
        start: point(0, 0),
        end: point(100, 50),
        constrain: false,
      });
    stroke();
    stroke();
    rectangle();
    expect(editor.scene.layers.map((layer) => layer.name)).toEqual([
      "Line 1",
      "Line 2",
      "Rectangle 1",
    ]);
    editor.dispatch({ type: "remove", id: editor.scene.layers[0]?.id ?? "" });
    stroke();
    expect(editor.scene.layers.at(-1)?.name).toBe("Line 3");
  });

  it("makes a closed Shape Line with exact geometry", () => {
    const { editor, controller } = setup();
    controller.handle({
      kind: "shape",
      shape: "rectangle",
      start: point(0, 0),
      end: point(100, 50),
      constrain: false,
    });
    const layer = editor.scene.layers[0] as CoverLine;
    expect(layer.kind).toBe("line");
    expect(layer.closed).toBe(true);
    expect(layer.shape?.kind).toBe("rectangle");
    close(layer.shape?.cx ?? 0, 50);
    close(layer.shape?.cy ?? 0, 25);
    close(layer.shape?.width ?? 0, 100);
    close(layer.shape?.height ?? 0, 50);
    expect(layer.points.length).toBeGreaterThan(2);
  });

  it("erases with a path and radius converted to px", () => {
    const { editor, controller } = setup(
      ring({
        id: "open",
        closed: false,
        points: [
          [0, 50],
          [200, 50],
        ],
        curves: [false],
      })
    );
    controller.handle({ kind: "erase", points: [point(100, 50)], radiusMm: mm(5) });
    const pieces = editor.scene.layers as CoverLine[];
    expect(pieces).toHaveLength(2);
    close(pieces[0].points[1][0], 95);
    close(pieces[1].points[0][0], 105);
  });

  it("pours a Fill inside a face and recolours the page outside every face", () => {
    const inside = setup(ring());
    inside.controller.handle({ kind: "pour", point: point(60, 60) });
    const fills = inside.editor.scene.layers.filter(
      (layer): layer is CoverFill => layer.kind === "fill"
    );
    expect(fills).toHaveLength(1);
    expect(fills[0].color).toBe(FILL_COLOR);

    const outside = setup(ring());
    outside.controller.handle({ kind: "pour", point: point(400, 400) });
    expect(outside.editor.scene.layers).toHaveLength(1);
    expect(outside.editor.scene.background).toEqual({ type: "solid", color: FILL_COLOR });
  });

  it("drops the selection when a tool other than Select is chosen", () => {
    const { editor, controller } = setup(label());
    controller.handle({ kind: "select", id: "title" });
    controller.setTool("pencil");
    expect(controller.view().tool).toBe("pencil");
    expect(editor.selectedId).toBeNull();
    controller.setTool("select");
    expect(controller.view().tool).toBe("select");
    expect(editor.selectedId).toBeNull();
  });

  it("zooms about a page point with Maps' clamping and no drift at a limit", () => {
    const { controller } = setup();
    expect(controller.view()).toMatchObject({ zoom: 1, panX: 0, panY: 0 });
    const focus = point(400, 300);
    const centreX = (DOC.width * MM_PER_INCH) / DOC.dpi / 2;
    const centreY = (DOC.height * MM_PER_INCH) / DOC.dpi / 2;

    controller.handle({ kind: "zoom", point: focus, factor: 2 });
    close(controller.view().zoom, 2);
    close(controller.view().panX, (focus[0] - centreX) / 2);
    close(controller.view().panY, (focus[1] - centreY) / 2);

    controller.handle({ kind: "zoom", point: focus, factor: 100 });
    expect(controller.view().zoom).toBe(4);
    const atMax = controller.view();
    controller.handle({ kind: "zoom", point: focus, factor: 10 });
    expect(controller.view()).toEqual(atMax);

    controller.handle({ kind: "zoom", point: focus, factor: 0.001 });
    expect(controller.view().zoom).toBe(0.25);
    const atMin = controller.view();
    controller.handle({ kind: "zoom", point: focus, factor: 0.1 });
    expect(controller.view()).toEqual(atMin);
  });

  it("pans in page millimetres and notifies only on view changes", () => {
    const { controller } = setup();
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);

    controller.handle({ kind: "pan", dx: 2, dy: -3 });
    close(controller.view().panX, 2);
    close(controller.view().panY, -3);
    expect(listener).toHaveBeenCalledTimes(1);

    // A scene-only edit does not change the view.
    controller.handle({ kind: "pour", point: point(400, 400) });
    expect(listener).toHaveBeenCalledTimes(1);

    controller.setTool("hand");
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    controller.setTool("select");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("zooms by a factor about the page centre and clamps like the zoom message", () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.zoomBy(1.25);
    close(controller.view().zoom, 1.25);
    close(controller.view().panX, 0);
    close(controller.view().panY, 0);
    expect(listener).toHaveBeenCalledTimes(1);

    controller.handle({ kind: "pan", dx: 4, dy: -2 });
    controller.zoomBy(2);
    close(controller.view().zoom, 2.5);
    // Pan is measured from the page centre, so a centre zoom scales it.
    close(controller.view().panX, 2);
    close(controller.view().panY, -1);

    controller.zoomBy(100);
    expect(controller.view().zoom).toBe(4);
    const atMax = controller.view();
    controller.zoomBy(10);
    expect(controller.view()).toEqual(atMax);
    controller.zoomBy(0.001);
    expect(controller.view().zoom).toBe(0.25);
    const atMin = controller.view();
    controller.zoomBy(0.1);
    expect(controller.view()).toEqual(atMin);
  });

  it("fits to zoom 1 with no pan and publishes once", () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.handle({ kind: "pan", dx: 5, dy: 7 });
    controller.zoomBy(2);
    expect(listener).toHaveBeenCalledTimes(2);

    controller.fit();
    expect(controller.view()).toMatchObject({ zoom: 1, panX: 0, panY: 0 });
    expect(listener).toHaveBeenCalledTimes(3);
    controller.fit();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("pans by millimetres from the page, notifying only on a real move", () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.panBy(20, -10);
    expect(controller.view()).toMatchObject({ panX: 20, panY: -10 });
    expect(listener).toHaveBeenCalledTimes(1);
    controller.panBy(Number.NaN, 1);
    controller.panBy(1, Number.POSITIVE_INFINITY);
    expect(controller.view()).toMatchObject({ panX: 20, panY: -10 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
