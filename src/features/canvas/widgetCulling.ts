import { useStore } from "@xyflow/react";
import { useEffect, useState } from "react";

/** Canvas-space padding added around the pane before a Widget is culled. */
export const WIDGET_CULL_MARGIN = 0.25;

/** How long a Widget keeps its frame after it stops wanting one. */
export const WIDGET_UNMOUNT_DELAY_MS = 500;

/** Zoom at or above which a Widget's frame stays mounted. */
export const WIDGET_LIVE_MIN_ZOOM = 0.35;

/** A Widget's position and size in Canvas units. */
export type WidgetRect = { x: number; y: number; width: number; height: number };

/** Whether a Widget rect overlaps the view expanded by the cull margin. */
export function widgetRectInView(
  rect: WidgetRect,
  transform: [number, number, number],
  pane: { width: number; height: number }
): boolean {
  if (pane.width === 0 || pane.height === 0) return false;

  const [tx, ty, zoom] = transform;
  const x0 = -tx / zoom;
  const y0 = -ty / zoom;
  const width = pane.width / zoom;
  const height = pane.height / zoom;
  const marginX = WIDGET_CULL_MARGIN * width;
  const marginY = WIDGET_CULL_MARGIN * height;

  const left = x0 - marginX;
  const right = x0 + width + marginX;
  const top = y0 - marginY;
  const bottom = y0 + height + marginY;

  return (
    rect.x <= right &&
    rect.x + rect.width >= left &&
    rect.y <= bottom &&
    rect.y + rect.height >= top
  );
}

/** Whether a Widget's frame should be live at the current zoom and view. */
export function widgetWantsFrame(
  rect: WidgetRect,
  transform: [number, number, number],
  pane: { width: number; height: number }
): boolean {
  return transform[2] >= WIDGET_LIVE_MIN_ZOOM && widgetRectInView(rect, transform, pane);
}

/** Returns value immediately, but holds a true result for delayMs after it turns false. */
export function useDelayedFalse(value: boolean, delayMs: number): boolean {
  const [delayed, setDelayed] = useState(value);

  useEffect(() => {
    if (value) {
      setDelayed(true);
      return;
    }
    const timer = setTimeout(() => setDelayed(false), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return value || delayed;
}

/** Keeps a Widget's frame mounted briefly after it leaves the live area. */
export function useWidgetFrameMounted(rect: WidgetRect): boolean {
  const wantsFrame = useStore((s) =>
    widgetWantsFrame(rect, s.transform, { width: s.width, height: s.height })
  );
  return useDelayedFalse(wantsFrame, WIDGET_UNMOUNT_DELAY_MS);
}
