import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoverStage } from "@/components/cover-designer/CoverStage";
import {
  createCoverEditor,
  type CoverEditor,
  type CoverTool,
} from "@/features/covers/editor/cover-editor";
import type { StageView } from "@/features/covers/editor/stage-view";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type {
  CoverLabel,
  CoverLayer,
  CoverLine,
  CoverSceneV2,
  CoverShape,
} from "@/features/covers/scene/v2";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

const DOC: CoverDoc = { width: 400, height: 600, dpi: 300, bleed: 0, safeMargin: 40 };
const VIEW: StageView = { zoom: 1, panX: 0, panY: 0 };

class CapturingResizeObserver {
  static instances: CapturingResizeObserver[] = [];
  callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    CapturingResizeObserver.instances.push(this);
  }

  observe() {}
  unobserve() {}
  disconnect() {}
}

function setSize(stage: HTMLElement, width: number, height: number) {
  Object.defineProperty(stage, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(stage, "clientHeight", { value: height, configurable: true });
  const observer = CapturingResizeObserver.instances[0];
  act(() => {
    observer.callback(
      [{ contentRect: { width, height } } as ResizeObserverEntry],
      observer as unknown as ResizeObserver
    );
  });
}

function shape(over: Partial<CoverShape> = {}): CoverShape {
  return {
    id: "a",
    name: "A",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "shape",
    x: 100,
    y: 100,
    width: 100,
    height: 60,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 0,
    fill: { type: "solid", color: "#000000" },
    ...over,
  };
}

function label(over: Partial<CoverLabel> = {}): CoverLabel {
  return {
    id: "label",
    name: "Label",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: 100,
    y: 95,
    width: 200,
    height: 50,
    rotation: 0,
    text: "Existing",
    font: "Georgia",
    size: 40,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "auto",
    bend: 0,
    fill: { type: "solid", color: "#ffffff" },
    ...over,
  };
}

function line(over: Partial<CoverLine> = {}): CoverLine {
  return {
    id: "line",
    name: "Line",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "line",
    points: [
      [100, 300],
      [200, 300],
    ],
    closed: false,
    curves: [false],
    stroke: { color: "#000000", width: 2 },
    ...over,
  };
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

function Harness({
  editor,
  view = VIEW,
  tool = "select",
  readOnly = false,
  bucketColor = "#4a6fa5",
  onViewChange = vi.fn(),
}: {
  editor: CoverEditor;
  view?: StageView;
  tool?: CoverTool;
  readOnly?: boolean;
  bucketColor?: string;
  onViewChange?: (next: StageView) => void;
}) {
  const snapshot = useSyncExternalStore(editor.subscribe, () => editor.getSnapshot());
  return (
    <CoverStage
      editor={editor}
      snapshot={snapshot}
      view={view}
      onViewChange={onViewChange}
      tool={tool}
      readOnly={readOnly}
      bucketColor={bucketColor}
    />
  );
}

function mount(editor: CoverEditor, props: Partial<Parameters<typeof Harness>[0]> = {}) {
  render(<Harness editor={editor} {...props} />);
  const stage = screen.getByTestId("cover-stage");
  setSize(stage, 800, 600);
  return stage;
}

function layerOf(editor: CoverEditor, id = "a"): CoverShape {
  return editor.getSnapshot().scene.layers.find((layer) => layer.id === id) as CoverShape;
}

function labelOf(editor: CoverEditor, id = "label"): CoverLabel {
  return editor.getSnapshot().scene.layers.find((layer) => layer.id === id) as CoverLabel;
}

function selectLayer(stage: HTMLElement, id: string) {
  const layer = stage.querySelector(`[data-layer-id='${id}']`) as Element;
  fireEvent.pointerDown(layer, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
  fireEvent.pointerUp(stage, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
}

function drag(stage: HTMLElement, target: Element, fromX: number, toX: number, altKey = false) {
  fireEvent.pointerDown(target, {
    clientX: fromX,
    clientY: 120,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    altKey,
  });
  fireEvent.pointerMove(stage, {
    clientX: toX,
    clientY: 120,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    altKey,
  });
  fireEvent.pointerUp(stage, {
    clientX: toX,
    clientY: 120,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    altKey,
  });
}

function drawDrag(stage: HTMLElement, points: [number, number][], shiftKey = false) {
  const [first] = points;
  const last = points[points.length - 1];
  fireEvent.pointerDown(stage, {
    clientX: first[0],
    clientY: first[1],
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    shiftKey,
  });
  for (const [x, y] of points.slice(1)) {
    fireEvent.pointerMove(stage, {
      clientX: x,
      clientY: y,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      shiftKey,
    });
  }
  fireEvent.pointerUp(stage, {
    clientX: last[0],
    clientY: last[1],
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    shiftKey,
  });
}

function linesOf(editor: CoverEditor): CoverLine[] {
  return editor
    .getSnapshot()
    .scene.layers.filter((layer): layer is CoverLine => layer.kind === "line");
}

beforeEach(() => {
  CapturingResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", CapturingResizeObserver);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CoverStage", () => {
  it("draws the background and one layer group per visible Layer", () => {
    const editor = createCoverEditor(
      sceneOf(shape(), shape({ id: "hidden", hidden: true }), line())
    );
    const stage = mount(editor);
    expect(stage.querySelector("rect[fill='#ffffff']")).not.toBeNull();
    expect(
      [...stage.querySelectorAll("[data-layer-id]")].map((element) =>
        element.getAttribute("data-layer-id")
      )
    ).toEqual(["a", "line"]);
  });

  it("clips the page content to the page rectangle", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor);
    const layers = screen.getByTestId("cover-layers");
    expect(layers).toHaveAttribute("clip-path", "url(#cover-page-clip)");
    expect(layers.querySelector("[data-layer-id='a']")).not.toBeNull();
    const clip = stage.querySelector("clipPath") as SVGClipPathElement;
    expect(clip.querySelector("rect")).toHaveAttribute("width", "400");
    expect(clip.querySelector("rect")).toHaveAttribute("height", "600");
    expect(screen.getByTestId("cover-page-border")).not.toBeNull();
    expect(screen.getByTestId("cover-page-shadow")).not.toBeNull();
  });

  it("fits the view on the first measured size", () => {
    const onViewChange = vi.fn();
    const editor = createCoverEditor(sceneOf(shape()));
    render(<Harness editor={editor} onViewChange={onViewChange} />);
    const stage = screen.getByTestId("cover-stage");
    setSize(stage, 800, 600);
    // (800 - 64) / 400 = 1.84; (600 - 64) / 600 = 0.893333...
    expect(onViewChange.mock.calls[0][0]).toEqual({
      zoom: (600 - 64) / 600,
      panX: (800 - 400 * ((600 - 64) / 600)) / 2,
      panY: 32,
    });
  });

  it("selects a Layer on pointerdown and clears on empty page pointerdown", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor);
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    fireEvent.pointerDown(layer, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
    expect(editor.getSnapshot().selectedId).toBe("a");
    fireEvent.pointerDown(stage.querySelector("rect[fill='#ffffff']") as Element, {
      clientX: 10,
      clientY: 10,
      button: 0,
      pointerId: 2,
    });
    expect(editor.getSnapshot().selectedId).toBeNull();
  });

  it("commits one history step for a drag, moving by delta / zoom", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor, { view: { zoom: 2, panX: 0, panY: 0 } });
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    // 40 screen px at zoom 2 is 20 doc px.
    drag(stage, layer, 120, 160);
    expect(layerOf(editor).x).toBeCloseTo(120);
    expect(editor.getSnapshot().canUndo).toBe(true);
    act(() => editor.dispatch({ type: "undo" }));
    expect(layerOf(editor).x).toBe(100);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it("does not move a locked Layer but still selects it", () => {
    const editor = createCoverEditor(sceneOf(shape({ locked: true })));
    const stage = mount(editor);
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    drag(stage, layer, 120, 160);
    expect(editor.getSnapshot().selectedId).toBe("a");
    expect(layerOf(editor).x).toBe(100);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it("snaps a plain drag near the page margin and shows a guide during it", () => {
    const editor = createCoverEditor(sceneOf(shape({ x: 44 })));
    const stage = mount(editor);
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    fireEvent.pointerDown(layer, { clientX: 50, clientY: 120, button: 0, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 48, clientY: 120, button: 0, pointerId: 1 });
    expect(stage.querySelectorAll("[data-testid='cover-snap-guide']")).toHaveLength(1);
    fireEvent.pointerUp(stage, { clientX: 48, clientY: 120, button: 0, pointerId: 1 });
    expect(layerOf(editor).x).toBe(40);
  });

  it("skips snapping and the guide when Alt is held", () => {
    const editor = createCoverEditor(sceneOf(shape({ x: 44 })));
    const stage = mount(editor);
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    drag(stage, layer, 50, 48, true);
    expect(layerOf(editor).x).toBe(42);
    expect(stage.querySelectorAll("[data-testid='cover-snap-guide']")).toHaveLength(0);
  });

  it("resizes a selected Layer by dragging a handle", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor);
    fireEvent.pointerDown(stage.querySelector("[data-layer-id='a']") as Element, {
      clientX: 120,
      clientY: 120,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerUp(stage, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
    const handle = screen.getByTestId("cover-handle-e");
    fireEvent.pointerDown(handle, { clientX: 200, clientY: 130, button: 0, pointerId: 2 });
    fireEvent.pointerMove(stage, { clientX: 220, clientY: 130, button: 0, pointerId: 2 });
    fireEvent.pointerUp(stage, { clientX: 220, clientY: 130, button: 0, pointerId: 2 });
    expect(layerOf(editor).width).toBeCloseTo(120);
    expect(editor.getSnapshot().canUndo).toBe(true);
  });

  it("zooms at the pointer with Ctrl+wheel and pans with a plain wheel", () => {
    const onViewChange = vi.fn();
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor, { onViewChange });
    const ctrlWheel = createEvent.wheel(stage, {
      deltaY: -100,
      deltaX: 0,
      ctrlKey: true,
      clientX: 100,
      clientY: 100,
    });
    fireEvent(stage, ctrlWheel);
    expect(ctrlWheel.defaultPrevented).toBe(true);
    const zoomed = onViewChange.mock.lastCall?.[0] as StageView;
    expect(zoomed.zoom).toBeGreaterThan(VIEW.zoom);
    fireEvent.wheel(stage, { deltaY: 50, deltaX: 0, clientX: 100, clientY: 100 });
    expect(onViewChange).toHaveBeenLastCalledWith({ zoom: 1, panX: 0, panY: -50 });
  });

  it("clears the selection on Escape when the stage has focus", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor);
    fireEvent.pointerDown(stage.querySelector("[data-layer-id='a']") as Element, {
      clientX: 120,
      clientY: 120,
      button: 0,
      pointerId: 1,
    });
    expect(editor.getSnapshot().selectedId).toBe("a");
    stage.focus();
    fireEvent.keyDown(stage, { key: "Escape" });
    expect(editor.getSnapshot().selectedId).toBeNull();
  });

  it("allows selection but no edits in readOnly", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    const stage = mount(editor, { readOnly: true });
    const layer = stage.querySelector("[data-layer-id='a']") as Element;
    drag(stage, layer, 120, 160);
    expect(editor.getSnapshot().selectedId).toBe("a");
    expect(layerOf(editor).x).toBe(100);
    expect(editor.getSnapshot().canUndo).toBe(false);
    expect(screen.queryByTestId("cover-handle-e")).toBeNull();
  });

  it("places a Label at the view centre on Enter with the Text tool and focuses its editor", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "text" });
    stage.focus();
    await user.keyboard("{Enter}");
    expect(editor.scene.layers).toHaveLength(1);
    const placed = editor.scene.layers[0] as CoverLabel;
    expect(placed.kind).toBe("label");
    expect(placed.x + placed.width / 2).toBeCloseTo(400);
    expect(placed.y + placed.height / 2).toBeCloseTo(300);
    expect(document.activeElement).toBe(screen.getByLabelText("cover.svg.labelText"));
  });

  it("places a Label at the pointer with the Text tool and keeps the tool", () => {
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "text" });
    fireEvent.pointerDown(stage, {
      clientX: 200,
      clientY: 100,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    const placed = editor.scene.layers[0] as CoverLabel;
    expect(placed.x + placed.width / 2).toBeCloseTo(200);
    expect(placed.y + placed.height / 2).toBeCloseTo(100);
    expect(editor.selectedId).toBe(placed.id);
    expect(screen.getByLabelText("cover.svg.labelText")).not.toBeNull();
  });

  it("commits typed text on Escape", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "text" });
    stage.focus();
    await user.keyboard("{Enter}");
    await user.type(screen.getByLabelText("cover.svg.labelText"), "Title");
    await user.keyboard("{Escape}");
    expect((editor.scene.layers[0] as CoverLabel).text).toBe("Title");
    expect(screen.queryByLabelText("cover.svg.labelText")).toBeNull();
  });

  it("removes a new Label left empty on Escape", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "text" });
    stage.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    expect(editor.scene.layers).toHaveLength(0);
    expect(screen.queryByLabelText("cover.svg.labelText")).toBeNull();
  });

  it("doubles a Label's font size on a corner drag without fixing its width", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    selectLayer(stage, "label");
    drag(stage, screen.getByTestId("cover-handle-se"), 300, 500);
    expect(labelOf(editor).size).toBe(80);
    expect(labelOf(editor).sizing).toBe("auto");
    expect(editor.getSnapshot().canUndo).toBe(true);
  });

  it("fixes a Label's width on a side drag", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    selectLayer(stage, "label");
    drag(stage, screen.getByTestId("cover-handle-e"), 300, 400);
    expect(labelOf(editor).width).toBeCloseTo(300);
    expect(labelOf(editor).sizing).toBe("fixed");
  });

  it("bends a one-line Label with its bend handle", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    selectLayer(stage, "label");
    const handle = screen.getByTestId("cover-handle-bend");
    fireEvent.pointerDown(handle, {
      clientX: 200,
      clientY: 109,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.pointerMove(stage, {
      clientX: 200,
      clientY: 99,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.pointerUp(stage, {
      clientX: 200,
      clientY: 99,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    expect(labelOf(editor).bend).toBe(10);
  });

  it("edits a Label in place on double-click with the Select tool", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    fireEvent.doubleClick(stage.querySelector("[data-layer-id='label']") as Element);
    const textarea = screen.getByLabelText("cover.svg.labelText");
    expect(textarea).toHaveValue("Existing");
    expect(document.activeElement).toBe(textarea);
  });

  // Two fingers turned 30 degrees clockwise about (200, 120); `second` is the
  // element the second finger lands on.
  function twist(stage: HTMLElement, first: Element, second: Element) {
    const touch = { pointerType: "touch", button: 0 };
    fireEvent.pointerDown(first, { ...touch, pointerId: 11, clientX: 150, clientY: 120 });
    fireEvent.pointerDown(second, { ...touch, pointerId: 12, clientX: 250, clientY: 120 });
    const [dx, dy] = [50 * Math.cos(Math.PI / 6), 50 * Math.sin(Math.PI / 6)];
    fireEvent.pointerMove(stage, { ...touch, pointerId: 11, clientX: 200 - dx, clientY: 120 - dy });
    fireEvent.pointerMove(stage, { ...touch, pointerId: 12, clientX: 200 + dx, clientY: 120 + dy });
    fireEvent.pointerUp(stage, { ...touch, pointerId: 11, clientX: 200 - dx, clientY: 120 - dy });
    fireEvent.pointerUp(stage, { ...touch, pointerId: 12, clientX: 200 + dx, clientY: 120 + dy });
  }

  it("turns the selected Label with two fingers on it", () => {
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    selectLayer(stage, "label");
    const body = stage.querySelector("[data-layer-id='label']") as Element;
    twist(stage, body, body);
    expect(labelOf(editor).rotation).toBeCloseTo(30, 0);
  });

  it("turns the selected Label when a finger lands on one of its handles", () => {
    // A phone's 24 px coarse bend target sits mid-Label and covers most of a
    // small one at fit zoom; a finger there is still on the selected Label.
    const editor = createCoverEditor(sceneOf(label()));
    const stage = mount(editor);
    selectLayer(stage, "label");
    const body = stage.querySelector("[data-layer-id='label']") as Element;
    const bend = stage.querySelector("[data-cover-handle='bend']") as Element;
    expect(bend).not.toBeNull();
    twist(stage, body, bend);
    expect(labelOf(editor).rotation).toBeCloseTo(30, 0);
  });

  it("types in the same fallback family the Label is measured and drawn in", () => {
    const editor = createCoverEditor(sceneOf(label({ font: "Impact" })));
    const stage = mount(editor);
    fireEvent.doubleClick(stage.querySelector("[data-layer-id='label']") as Element);
    const textarea = screen.getByLabelText("cover.svg.labelText") as HTMLTextAreaElement;
    expect(textarea.style.fontFamily).toBe("Impact, sans-serif");
  });
});

describe("CoverStage drawing gestures", () => {
  it("previews and commits one smoothed, curved pencil Line per drag, and none for a click", () => {
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "pencil" });

    fireEvent.pointerDown(stage, {
      clientX: 50,
      clientY: 50,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.pointerMove(stage, {
      clientX: 150,
      clientY: 50,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    expect(editor.getSnapshot().scene.layers).toHaveLength(1);
    expect(editor.getSnapshot().canUndo).toBe(false);
    fireEvent.pointerMove(stage, {
      clientX: 250,
      clientY: 50,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.pointerUp(stage, {
      clientX: 250,
      clientY: 50,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
    });

    const drawn = linesOf(editor);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].name).toBe("Line");
    expect(drawn[0].points).toEqual([
      [50, 50],
      [250, 50],
    ]);
    expect(drawn[0].curves).toEqual([true]);
    expect(drawn[0].closed).toBe(false);
    expect(drawn[0].stroke).toEqual({ color: "#000000", width: Math.round((300 / 72) * 2) });
    expect(editor.getSnapshot().canUndo).toBe(true);

    act(() => editor.dispatch({ type: "undo" }));
    expect(linesOf(editor)).toHaveLength(0);

    drawDrag(stage, [
      [120, 120],
      [120, 120],
    ]);
    expect(linesOf(editor)).toHaveLength(0);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it("adds a closed rectangle Shape from a drag and squares it with Shift", () => {
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "rectangle" });

    drawDrag(stage, [
      [100, 200],
      [170, 230],
      [240, 260],
    ]);
    const drawn = linesOf(editor);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].closed).toBe(true);
    expect(drawn[0].shape?.kind).toBe("rectangle");
    expect(drawn[0].shape?.width).toBeCloseTo(140);
    expect(drawn[0].shape?.height).toBeCloseTo(60);
    expect(drawn[0].points.length).toBeGreaterThan(2);
    expect(drawn[0].curves).toEqual(drawn[0].points.map(() => false));
    expect(drawn[0].stroke).toEqual({ color: "#000000", width: Math.round((300 / 72) * 2) });

    act(() => editor.dispatch({ type: "undo" }));
    expect(linesOf(editor)).toHaveLength(0);

    drawDrag(
      stage,
      [
        [100, 200],
        [240, 260],
      ],
      true
    );
    const squared = linesOf(editor)[0];
    expect(squared.shape?.width).toBeCloseTo(140);
    expect(squared.shape?.height).toBeCloseTo(140);

    act(() => editor.dispatch({ type: "undo" }));
    expect(linesOf(editor)).toHaveLength(0);
  });

  for (const kind of ["ellipse", "polygon"] as const) {
    it(`adds a closed ${kind} Shape from a drag`, () => {
      const editor = createCoverEditor(sceneOf());
      const stage = mount(editor, { tool: kind });

      drawDrag(stage, [
        [100, 200],
        [240, 260],
      ]);

      const drawn = linesOf(editor);
      expect(drawn).toHaveLength(1);
      expect(drawn[0].shape?.kind).toBe(kind);
      expect(drawn[0].closed).toBe(true);

      act(() => editor.dispatch({ type: "undo" }));
      expect(linesOf(editor)).toHaveLength(0);
    });
  }

  it("cuts a Line in two with an eraser drag, and undo restores it", () => {
    const before = line();
    const editor = createCoverEditor(sceneOf(before));
    const stage = mount(editor, { tool: "eraser" });

    drawDrag(stage, [
      [150, 270],
      [150, 300],
      [150, 330],
    ]);

    const pieces = linesOf(editor);
    expect(pieces).toHaveLength(2);
    expect(pieces.every((piece) => piece.points.length >= 2 && !piece.closed)).toBe(true);
    expect(pieces[0].id).toBe("line");
    expect(editor.getSnapshot().canUndo).toBe(true);

    act(() => editor.dispatch({ type: "undo" }));
    expect(linesOf(editor)).toEqual([before]);
  });
});

function clickAt(stage: HTMLElement, x: number, y: number, shiftKey = false) {
  fireEvent.pointerDown(stage, {
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    shiftKey,
  });
  fireEvent.pointerUp(stage, {
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    shiftKey,
  });
}

function crosshairOf(stage: HTMLElement): [number, number] | null {
  const element = stage.querySelector("[data-testid='cover-crosshair']");
  if (element === null) return null;
  const match = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(element.getAttribute("transform") ?? "");
  if (match === null) throw new Error(`crosshair has no translation: ${element.outerHTML}`);
  return [Number(match[1]), Number(match[2])];
}

function ring(): CoverLine {
  return line({
    id: "ring",
    points: [
      [100, 100],
      [300, 100],
      [300, 300],
      [100, 300],
    ],
    closed: true,
    curves: [false, false, false, false],
  });
}

describe("CoverStage Pen and Bucket", () => {
  const MM_PX = DOC.dpi / 25.4;

  it("closes a three-click Pen line on the first point with the Pencil's stroke", () => {
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "pen" });

    clickAt(stage, 100, 100);
    clickAt(stage, 200, 100, true);
    expect(editor.getSnapshot().scene.layers).toHaveLength(1); // the draft preview
    clickAt(stage, 200, 200);
    clickAt(stage, 100, 100);

    const drawn = linesOf(editor);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].points).toEqual([
      [100, 100],
      [200, 100],
      [200, 200],
    ]);
    expect(drawn[0].curves).toEqual([true, false, false]);
    expect(drawn[0].closed).toBe(true);
    expect(drawn[0].stroke).toEqual({ color: "#000000", width: Math.round((300 / 72) * 2) });
    expect(editor.getSnapshot().scene.layers).toHaveLength(1);
  });

  it("aims the Pen with the keyboard crosshair and closes it on the first point", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "pen" });
    stage.focus();

    expect(crosshairOf(stage)).toEqual([200, 300]);
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    expect(crosshairOf(stage)?.[0]).toBeCloseTo(200 + 2 * MM_PX);
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(crosshairOf(stage)?.[1]).toBeCloseTo(300 + 2 * MM_PX);
    await user.keyboard("{ArrowLeft}{ArrowLeft}{ArrowUp}{ArrowUp}");
    expect(crosshairOf(stage)?.[0]).toBeCloseTo(200);
    expect(crosshairOf(stage)?.[1]).toBeCloseTo(300);
    await user.keyboard("{Enter}");

    const drawn = linesOf(editor);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].points).toHaveLength(3);
    expect(drawn[0].closed).toBe(true);
    expect(drawn[0].curves).toEqual([false, false, false]);
  });

  it("moves the crosshair ten millimetres with Shift and resets it on tool change", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness editor={createCoverEditor(sceneOf())} tool="pen" />);
    const stage = screen.getByTestId("cover-stage");
    setSize(stage, 800, 600);
    stage.focus();
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(crosshairOf(stage)?.[0]).toBeCloseTo(200 + 10 * MM_PX);

    rerender(<Harness editor={createCoverEditor(sceneOf())} tool="bucket" />);
    expect(crosshairOf(stage)).toEqual([200, 300]);
    rerender(<Harness editor={createCoverEditor(sceneOf())} tool="select" />);
    expect(crosshairOf(stage)).toBeNull();
  });

  it("keeps an open Pen line on Escape, as the Map Pen does", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "pen" });
    stage.focus();

    clickAt(stage, 100, 100);
    clickAt(stage, 200, 100);
    await user.keyboard("{Escape}");

    const [line] = linesOf(editor);
    expect(linesOf(editor)).toHaveLength(1);
    expect(line?.closed).toBe(false);
    expect(line?.points).toHaveLength(2);
  });

  it("drops a one-point Pen draft on Escape and removes the last point on Backspace", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const stage = mount(editor, { tool: "pen" });
    stage.focus();

    clickAt(stage, 100, 100);
    clickAt(stage, 200, 100);
    await user.keyboard("{Backspace}{Escape}");

    expect(editor.getSnapshot().scene.layers).toHaveLength(0);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it("pours the Bucket colour into a closed Line on click", () => {
    const editor = createCoverEditor(sceneOf(ring()));
    const stage = mount(editor, { tool: "bucket", bucketColor: "#123456" });

    clickAt(stage, 200, 200);

    const fills = editor.scene.layers.filter((layer) => layer.kind === "fill");
    expect(fills).toHaveLength(1);
    expect(fills[0].color).toBe("#123456");
    expect(fills[0].anchor[0]).toBeCloseTo(200, 1);
    expect(fills[0].anchor[1]).toBeCloseTo(200, 1);
  });

  it("pours at the crosshair when the Bucket has keyboard focus", async () => {
    const user = userEvent.setup();
    const nearRing = ring();
    nearRing.points = [
      [210, 200],
      [400, 200],
      [400, 400],
      [210, 400],
    ];
    // The crosshair starts just outside the ring; the arrows aim it into the face.
    const editor = createCoverEditor(sceneOf(nearRing));
    const stage = mount(editor, { tool: "bucket", bucketColor: "#abcdef" });
    stage.focus();

    await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");

    const fills = editor.scene.layers.filter((layer) => layer.kind === "fill");
    expect(fills).toHaveLength(1);
    expect(fills[0].color).toBe("#abcdef");
    expect(fills[0].anchor[1]).toBeCloseTo(300, 1);
  });

  it("does not nudge a selected Layer when arrows aim the Pen", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    const { rerender } = render(<Harness editor={editor} tool="select" />);
    const stage = screen.getByTestId("cover-stage");
    setSize(stage, 800, 600);
    selectLayer(stage, "a");
    expect(editor.selectedId).toBe("a");

    rerender(<Harness editor={editor} tool="pen" />);
    stage.focus();
    await user.keyboard("{ArrowRight}{ArrowDown}{Shift>}{ArrowRight}{/Shift}");

    expect(layerOf(editor).x).toBe(100);
    expect(layerOf(editor).y).toBe(100);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });
});
