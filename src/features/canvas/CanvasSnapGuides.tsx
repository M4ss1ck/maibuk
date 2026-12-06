import { useEffect } from "react";
import { useStore } from "@xyflow/react";
import { useSnapGuides } from "./canvasSnap";

/** Screen-space overlay for the live snap guides. Render as a child of ReactFlow. */
export function CanvasSnapGuides() {
  const guideX = useSnapGuides((state) => state.guideX);
  const guideY = useSnapGuides((state) => state.guideY);
  const [tx, ty, zoom] = useStore((state) => state.transform);

  useEffect(() => {
    const setAlt = (altHeld: boolean) => {
      if (useSnapGuides.getState().altHeld !== altHeld) {
        useSnapGuides.setState({ altHeld });
      }
    };
    const onKey = (event: KeyboardEvent) => setAlt(event.altKey);
    const onPointer = (event: PointerEvent) => setAlt(event.altKey);
    const onBlur = () => setAlt(false);
    const capture = { capture: true };
    window.addEventListener("keydown", onKey, capture);
    window.addEventListener("keyup", onKey, capture);
    window.addEventListener("pointerdown", onPointer, capture);
    window.addEventListener("pointermove", onPointer, capture);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, capture);
      window.removeEventListener("keyup", onKey, capture);
      window.removeEventListener("pointerdown", onPointer, capture);
      window.removeEventListener("pointermove", onPointer, capture);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  if (guideX === null && guideY === null) return null;

  return (
    <>
      {guideX !== null && (
        <div
          aria-hidden="true"
          data-testid="canvas-snap-guide"
          className="pointer-events-none absolute z-10 w-px inset-y-0 bg-primary"
          style={{ left: guideX * zoom + tx }}
        />
      )}
      {guideY !== null && (
        <div
          aria-hidden="true"
          data-testid="canvas-snap-guide"
          className="pointer-events-none absolute z-10 h-px inset-x-0 bg-primary"
          style={{ top: guideY * zoom + ty }}
        />
      )}
    </>
  );
}
