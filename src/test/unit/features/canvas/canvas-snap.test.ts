// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SNAP_THRESHOLD_PX,
  canvasSnapTargets,
  snapMovePosition,
  snapResizeBox,
  useCanvasSnap,
  useSnapGuides,
  type SnapNode,
} from "@/features/canvas/canvasSnap";
import type { SnapBox } from "@/lib/snap";

const { flowState } = vi.hoisted(() => ({
  flowState: {
    transform: [0, 0, 1] as [number, number, number],
    width: 1000,
    height: 800,
    nodeLookup: new Map<
      string,
      {
        id: string;
        type?: string;
        data?: Record<string, unknown>;
        measured: { width?: number; height?: number };
        internals: { positionAbsolute: { x: number; y: number } };
      }
    >(),
  },
}));

vi.mock("@xyflow/react", () => ({
  useReactFlowStoreApi: () => {
    const store = { getState: () => flowState };
    return { viewportStore: store, nodesStore: store };
  },
}));

const box = (x: number, y: number, width: number, height: number): SnapBox => ({
  x,
  y,
  width,
  height,
});

const view = box(0, 0, 500, 400);

const node = (
  id: string,
  type: string | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
  rotation?: number
): SnapNode => ({ id, type, x, y, width, height, ...(rotation === undefined ? {} : { rotation }) });

describe("canvasSnapTargets()", () => {
  it("keeps measured nodes of the snappable types with their boxes", () => {
    const nodes = [
      node("text", "text", 10, 10, 50, 30),
      node("reference", "reference", 70, 10, 40, 40),
      node("image", "image", 130, 10, 40, 40),
      node("widget", "widget", 10, 70, 40, 40),
      node("label", "label", 70, 70, 40, 40),
    ];
    expect(canvasSnapTargets(nodes, "moving", view)).toEqual(
      nodes.map(({ x, y, width, height }) => box(x, y, width, height))
    );
  });

  it("excludes the moving node", () => {
    const moving = node("moving", "text", 10, 10, 50, 30);
    expect(
      canvasSnapTargets([moving, node("other", "text", 70, 10, 50, 30)], "moving", view)
    ).toEqual([box(70, 10, 50, 30)]);
  });

  it("excludes drawings, connections, and nodes with no type", () => {
    const nodes = [
      node("drawing", "drawing", 10, 10, 50, 30),
      node("connection", "connection", 70, 10, 50, 30),
      node("untyped", undefined, 130, 10, 50, 30),
    ];
    expect(canvasSnapTargets(nodes, "moving", view)).toEqual([]);
  });

  it("excludes unmeasured nodes", () => {
    const nodes = [
      node("zero-width", "text", 10, 10, 0, 30),
      node("negative-width", "text", 70, 10, -1, 30),
      node("zero-height", "image", 130, 10, 50, 0),
      node("negative-height", "image", 190, 10, 50, -2),
    ];
    expect(canvasSnapTargets(nodes, "moving", view)).toEqual([]);
  });

  it("turns a Canvas Label into its axis-aligned bounds", () => {
    expect(canvasSnapTargets([node("label", "label", 0, 0, 100, 20, 90)], "moving", view)).toEqual([
      box(40, -40, 20, 100),
    ]);
  });

  it("excludes off-screen nodes but keeps one that only touches the view edge", () => {
    const nodes = [
      node("left", "text", -60, 10, 50, 30),
      node("right", "text", 510, 10, 50, 30),
      node("top", "text", 10, -40, 50, 30),
      node("bottom", "text", 10, 410, 50, 30),
      node("touching-right", "text", 500, 10, 50, 30),
      node("touching-left", "text", -50, 10, 50, 30),
      node("touching-bottom", "text", 10, 400, 50, 30),
      node("touching-top", "text", 10, -30, 50, 30),
    ];
    expect(canvasSnapTargets(nodes, "moving", view)).toEqual([
      box(500, 10, 50, 30),
      box(-50, 10, 50, 30),
      box(10, 400, 50, 30),
      box(10, -30, 50, 30),
    ]);
  });
});

describe("snapMovePosition()", () => {
  it("snaps a left edge to a target edge and reports the guide", () => {
    expect(snapMovePosition(box(104, 200, 100, 50), [box(100, 100, 200, 500)], 1)).toEqual({
      position: { x: 100, y: 200 },
      guideX: 100,
      guideY: null,
    });
  });

  it("snaps center to center and reports both guides", () => {
    expect(snapMovePosition(box(4, 4, 100, 100), [box(40, 40, 20, 20)], 1)).toEqual({
      position: { x: 0, y: 0 },
      guideX: 50,
      guideY: 50,
    });
  });

  it("scales the threshold with zoom", () => {
    const moving = box(6, 100, 100, 50);
    const targets = [box(0, 0, 200, 500)];
    expect(snapMovePosition(moving, targets, 1)).toEqual({
      position: { x: 0, y: 100 },
      guideX: 0,
      guideY: null,
    });
    expect(snapMovePosition(moving, targets, 2)).toEqual({
      position: { x: 6, y: 100 },
      guideX: null,
      guideY: null,
    });
  });

  it("does not snap an axis that did not move", () => {
    expect(
      snapMovePosition(box(104, 310, 100, 50), [box(100, 100, 200, 500)], 1, { x: 104, y: 306 })
    ).toEqual({
      position: { x: 104, y: 310 },
      guideX: null,
      guideY: null,
    });
  });

  it("does not snap back against the direction of a keyboard move", () => {
    expect(
      snapMovePosition(box(100, 0, 100, 50), [box(104, 0, 100, 100)], 1, { x: 104, y: 0 })
    ).toEqual({
      position: { x: 100, y: 0 },
      guideX: null,
      guideY: null,
    });
  });

  it("snaps forward onto a line ahead of a keyboard move", () => {
    expect(
      snapMovePosition(box(96, 0, 100, 50), [box(100, 0, 100, 100)], 1, { x: 92, y: 0 })
    ).toEqual({
      position: { x: 100, y: 0 },
      guideX: 100,
      guideY: null,
    });
  });

  it("snaps a turned Canvas Label by its turned bounds, returning its unturned position", () => {
    expect(
      snapMovePosition({ ...box(66, 0, 100, 20), rotation: 90 }, [box(100, 100, 100, 100)], 1)
    ).toEqual({ position: { x: 60, y: 0 }, guideX: 100, guideY: null });
  });

  it("keeps the keyboard-nudge direction rule for a turned Canvas Label", () => {
    const moving = { ...box(66, 0, 100, 20), rotation: 90 };
    const targets = [box(100, 100, 100, 100)];
    expect(snapMovePosition(moving, targets, 1, { x: 70, y: 0 })).toEqual({
      position: { x: 60, y: 0 },
      guideX: 100,
      guideY: null,
    });
    expect(snapMovePosition(moving, targets, 1, { x: 62, y: 0 })).toEqual({
      position: { x: 66, y: 0 },
      guideX: null,
      guideY: null,
    });
  });

  it("keeps zero rotation identical to an unturned box", () => {
    const targets = [box(100, 100, 200, 500)];
    expect(snapMovePosition({ ...box(104, 200, 100, 50), rotation: 0 }, targets, 1)).toEqual(
      snapMovePosition(box(104, 200, 100, 50), targets, 1)
    );
    expect(canvasSnapTargets([node("label", "label", 70, 70, 40, 40, 0)], "moving", view)).toEqual([
      box(70, 70, 40, 40),
    ]);
  });

  it("uses the exported threshold constant", () => {
    expect(SNAP_THRESHOLD_PX).toBe(8);
  });
});

describe("useCanvasSnap()", () => {
  beforeEach(() => {
    useSnapGuides.setState({ guideX: null, guideY: null, altHeld: false });
  });

  it("turns a target Canvas Label using the node in its React Flow data", () => {
    flowState.nodeLookup = new Map([
      [
        "moving",
        {
          id: "moving",
          type: "text",
          data: { node: { kind: "text" } },
          measured: { width: 100, height: 50 },
          internals: { positionAbsolute: { x: 64, y: 100 } },
        },
      ],
      [
        "label",
        {
          id: "label",
          type: "label",
          data: { node: { kind: "label", rotation: 90 } },
          measured: { width: 100, height: 20 },
          internals: { positionAbsolute: { x: 0, y: 0 } },
        },
      ],
    ]);
    const { result } = renderHook(() => useCanvasSnap());
    expect(result.current.snapMove("moving", { x: 64, y: 100 })).toEqual({ x: 60, y: 100 });
  });

  it("turns the moving Canvas Label using the node in its React Flow data", () => {
    flowState.nodeLookup = new Map([
      [
        "moving",
        {
          id: "moving",
          type: "label",
          data: { node: { kind: "label", rotation: 90 } },
          measured: { width: 100, height: 20 },
          internals: { positionAbsolute: { x: 66, y: 0 } },
        },
      ],
      [
        "target",
        {
          id: "target",
          type: "text",
          data: { node: { kind: "text" } },
          measured: { width: 100, height: 100 },
          internals: { positionAbsolute: { x: 100, y: 100 } },
        },
      ],
    ]);
    const { result } = renderHook(() => useCanvasSnap());
    expect(result.current.snapMove("moving", { x: 66, y: 0 })).toEqual({ x: 60, y: 0 });
  });
});

describe("snapResizeBox()", () => {
  it("grows width to a target line when the right edge moves", () => {
    expect(
      snapResizeBox(box(100, 100, 100, 50), [box(205, 0, 100, 100)], 1, { edgesX: ["end"] })
    ).toEqual({
      box: box(100, 100, 105, 50),
      guideX: 205,
      guideY: null,
    });
  });

  it("moves x and shrinks width when the left edge moves", () => {
    expect(
      snapResizeBox(box(100, 100, 100, 50), [box(105, 0, 200, 100)], 1, { edgesX: ["start"] })
    ).toEqual({
      box: box(105, 100, 95, 50),
      guideX: 105,
      guideY: null,
    });
  });

  it("never snaps an axis without a moving edge", () => {
    const original = box(100, 100, 100, 100);
    expect(snapResizeBox(original, [box(100, 100, 50, 50)], 1, {})).toEqual({
      box: original,
      guideX: null,
      guideY: null,
    });
    expect(snapResizeBox(original, [box(100, 100, 50, 50)], 1, { edgesX: ["start"] })).toEqual({
      box: original,
      guideX: 100,
      guideY: null,
    });
  });

  it("keeps the aspect ratio when snapping a bottom-right corner", () => {
    expect(
      snapResizeBox(box(100, 100, 100, 50), [box(205, 107, 100, 100)], 1, {
        edgesX: ["end"],
        edgesY: ["end"],
        keepAspectRatio: true,
      })
    ).toEqual({
      box: box(100, 100, 105, 52.5),
      guideX: 205,
      guideY: null,
    });
  });

  it("keeps the bottom-right corner fixed when snapping a top-left corner", () => {
    expect(
      snapResizeBox(box(100, 100, 100, 50), [box(94, 96, 100, 100)], 1, {
        edgesX: ["start"],
        edgesY: ["start"],
        keepAspectRatio: true,
      })
    ).toEqual({
      box: box(92, 96, 108, 54),
      guideX: null,
      guideY: 96,
    });
  });

  it("keeps only the smaller delta when both axes snap", () => {
    expect(
      snapResizeBox(box(100, 100, 100, 50), [box(95, 97, 100, 100)], 1, {
        edgesX: ["start"],
        edgesY: ["start"],
        keepAspectRatio: true,
      })
    ).toEqual({
      box: box(94, 97, 106, 53),
      guideX: null,
      guideY: 97,
    });
  });
});
