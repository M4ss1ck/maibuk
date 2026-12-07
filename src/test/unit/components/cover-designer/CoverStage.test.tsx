import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoverStage } from "@/components/cover-designer/CoverStage";
import { createCoverEditor, type CoverEditor } from "@/features/covers/editor/cover-editor";
import type { StageView } from "@/features/covers/editor/stage-view";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { CoverLayer, CoverLine, CoverSceneV2, CoverShape } from "@/features/covers/scene/v2";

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
  tool?: "select" | "hand";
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
});
