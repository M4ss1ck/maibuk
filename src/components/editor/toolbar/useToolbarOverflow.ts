import { useCallback, useEffect, useState } from "react";
import { useDebouncedCallback } from "@/hooks/useAutoSave";

export interface OverflowResult {
  visibleCount: number;
}

interface UseToolbarOverflowParams {
  rootRef: React.RefObject<HTMLElement>;
  endRef: React.RefObject<HTMLElement>;
  measureRef: React.RefObject<HTMLElement>;
  entryCount: number;
  deps: unknown[];
}

const EPSILON = 0.01;

const RESIZE_SETTLE_MS = 120;

function px(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function contentWidth(element: HTMLElement): number {
  const style = getComputedStyle(element);
  return (
    element.getBoundingClientRect().width -
    px(style.borderLeftWidth) -
    px(style.borderRightWidth) -
    px(style.paddingLeft) -
    px(style.paddingRight)
  );
}

function prefixWidths(lane: HTMLElement, entryCount: number): number[] {
  const laneLeft = lane.getBoundingClientRect().left + px(getComputedStyle(lane).paddingLeft);
  const widths: number[] = [];
  for (let i = 0; i < entryCount; i++) {
    const child = lane.children[i] as HTMLElement | undefined;
    if (!child) break;
    const right = child.getBoundingClientRect().right + px(getComputedStyle(child).marginRight);
    widths.push(right - laneLeft);
  }
  return widths;
}

export function useToolbarOverflow({
  rootRef,
  endRef,
  measureRef,
  entryCount,
  deps,
}: UseToolbarOverflowParams): OverflowResult {
  const [visibleCount, setVisibleCount] = useState(0);

  const measure = useCallback(() => {
    const root = rootRef.current;
    const lane = measureRef.current;
    if (!root || !lane || root.getBoundingClientRect().width <= 0) {
      setVisibleCount(0);
      return;
    }

    const endWidth = endRef.current?.getBoundingClientRect().width ?? 0;
    const laneGap = px(getComputedStyle(root).columnGap);
    const available = contentWidth(root) - endWidth - laneGap;

    let count = 0;
    for (const width of prefixWidths(lane, entryCount)) {
      if (width > available + EPSILON) break;
      count++;
    }
    setVisibleCount(count);
  }, [rootRef, endRef, measureRef, entryCount]);

  const scheduleMeasure = useDebouncedCallback(measure, RESIZE_SETTLE_MS);

  useEffect(() => {
    let frame = 0;
    const measureNow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measureNow();

    const observer = new ResizeObserver(scheduleMeasure);
    for (const element of [rootRef.current, endRef.current, measureRef.current]) {
      if (element) observer.observe(element);
    }

    return () => {
      cancelAnimationFrame(frame);
      scheduleMeasure.cancel();
      observer.disconnect();
    };
  }, [measure, scheduleMeasure, ...deps]);

  return { visibleCount };
}
