import { useViewportStore } from "@xyflow/react";
import { useEffect, useState } from "react";

export const WIDGET_CULL_MARGIN = 0.25;

export const WIDGET_UNMOUNT_DELAY_MS = 500;

export const WIDGET_LIVE_MIN_ZOOM = 0.35;

export type WidgetRect = { x: number; y: number; width: number; height: number };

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

export function widgetWantsFrame(
  rect: WidgetRect,
  transform: [number, number, number],
  pane: { width: number; height: number }
): boolean {
  return transform[2] >= WIDGET_LIVE_MIN_ZOOM && widgetRectInView(rect, transform, pane);
}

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

export function useWidgetFrameMounted(rect: WidgetRect, stayMounted = false): boolean {
  const wantsFrame = useViewportStore((s) =>
    widgetWantsFrame(rect, s.transform, { width: s.width, height: s.height })
  );
  return useDelayedFalse(stayMounted || wantsFrame, WIDGET_UNMOUNT_DELAY_MS);
}
