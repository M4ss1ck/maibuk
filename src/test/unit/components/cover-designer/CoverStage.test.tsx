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
  onViewChange = vi.fn(),
}: {
  editor: CoverEditor;
  view?: StageView;
  tool?: CoverTool;
  readOnly?: boolean;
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
