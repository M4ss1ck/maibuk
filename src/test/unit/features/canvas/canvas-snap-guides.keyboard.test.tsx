import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CanvasSnapGuides } from "@/features/canvas/CanvasSnapGuides";
import { clearSnapGuides, useCanvasSnap, useSnapGuides } from "@/features/canvas/canvasSnap";
import type { CanvasPosition } from "@/features/canvas/types";
import type { SnapBox } from "@/lib/snap";

const { flowState } = vi.hoisted(() => ({
  flowState: {
    transform: [0, 0, 1] as [number, number, number],
    width: 1000,
    height: 800,
    nodeLookup: new Map([
      [
        "a",
        {
          id: "a",
          type: "text",
          measured: { width: 100, height: 50 },
          internals: { positionAbsolute: { x: 0, y: 0 } },
        },
      ],
      [
        "b",
        {
          id: "b",
          type: "text",
          measured: { width: 100, height: 50 },
          internals: { positionAbsolute: { x: 200, y: 0 } },
        },
      ],
    ]),
  },
}));

vi.mock("@xyflow/react", () => ({
  useReactFlowStoreApi: () => {
    const store = { getState: () => flowState };
    return { viewportStore: store, nodesStore: store };
  },
  useViewportStore: (selector: (state: typeof flowState) => unknown) => selector(flowState),
}));

const MOVE_TO: CanvasPosition = { x: 97, y: 300 };
const NUDGE_FROM: CanvasPosition = { x: 93, y: 300 };
const RESIZE_FROM: SnapBox = { x: 100, y: 100, width: 97, height: 50 };

function Probe() {
  const { snapMove, snapResize } = useCanvasSnap();
  const [result, setResult] = useState("none");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const actions: Record<string, () => unknown> = {
        m: () => snapMove("a", MOVE_TO),
        n: () => snapMove("a", MOVE_TO, NUDGE_FROM),
        r: () => snapResize("a", RESIZE_FROM, { edgesX: ["end"] }),
      };
      const action = actions[event.key];
      if (action) setResult(JSON.stringify(action()));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [snapMove, snapResize]);

  return (
    <>
      <output data-testid="result">{result}</output>
      <CanvasSnapGuides />
    </>
  );
}

function result(): unknown {
  return JSON.parse(screen.getByTestId("result").textContent ?? "none");
}

const guides = () => screen.queryAllByTestId("canvas-snap-guide");

describe("Canvas snap guides", () => {
  beforeEach(() => {
    useSnapGuides.setState({ guideX: null, guideY: null, altHeld: false });
  });

  it("draws one guide when a pointer move snaps", async () => {
    const user = userEvent.setup();
    render(<Probe />);

    await user.keyboard("m");

    expect(result()).toEqual({ x: 100, y: 300 });
    expect(guides()).toHaveLength(1);
  });

  it("suspends snapping and guides while Alt is held, then resumes", async () => {
    const user = userEvent.setup();
    render(<Probe />);

    await user.keyboard("m");
    expect(guides()).toHaveLength(1);

    await user.keyboard("{Alt>}");
    await user.keyboard("m");
    expect(result()).toEqual(MOVE_TO);
    expect(guides()).toHaveLength(0);

    await user.keyboard("{/Alt}");
    await user.keyboard("m");
    expect(result()).toEqual({ x: 100, y: 300 });
    expect(guides()).toHaveLength(1);
  });

  it("removes the lines when the guides are cleared", async () => {
    const user = userEvent.setup();
    render(<Probe />);

    await user.keyboard("m");
    expect(guides()).toHaveLength(1);

    act(() => clearSnapGuides());
    expect(guides()).toHaveLength(0);
  });

  it("snaps a keyboard nudge without leaving a guide behind", async () => {
    const user = userEvent.setup();
    render(<Probe />);

    await user.keyboard("n");

    expect(result()).toEqual({ x: 100, y: 300 });
    expect(guides()).toHaveLength(0);
  });

  it("snaps a resize and draws its guide", async () => {
    const user = userEvent.setup();
    render(<Probe />);

    await user.keyboard("r");

    expect(result()).toEqual({ x: 100, y: 100, width: 100, height: 50 });
    expect(guides()).toHaveLength(1);
  });
});
