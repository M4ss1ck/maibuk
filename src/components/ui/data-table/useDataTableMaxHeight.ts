import { useEffect, useState, type RefObject } from "react";

const MIN_TABLE_HEIGHT_PX = 192;

function scrollableAncestor(start: HTMLElement): HTMLElement | null {
  for (let node = start.parentElement; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

function pixelsOf(value: string | undefined): number {
  return Number.parseFloat(value ?? "") || 0;
}

export function useDataTableMaxHeight(
  tableRef: RefObject<HTMLElement | null>,
  enabled: boolean
): number | null {
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      setMaxHeight(null);
      return;
    }
    const table = tableRef.current;
    if (!table) return;

    const measure = () => {
      const scroller = scrollableAncestor(table);
      const tableRect = table.getBoundingClientRect();
      if (tableRect.height <= 0) return;
      const scrollerRect = scroller?.getBoundingClientRect();
      const scrollerHeight = scrollerRect?.height ?? window.innerHeight;
      if (scrollerHeight <= 0) return;
      const style = scroller ? getComputedStyle(scroller) : null;
      const borderTop = pixelsOf(style?.borderTopWidth);
      const borderBottom = pixelsOf(style?.borderBottomWidth);
      const paddingBottom = pixelsOf(style?.paddingBottom);
      const tableTop =
        tableRect.top - (scrollerRect?.top ?? 0) - borderTop + (scroller?.scrollTop ?? 0);
      const ceiling = scrollerHeight - borderTop - borderBottom - paddingBottom;
      const available = ceiling - tableTop;
      setMaxHeight(
        Math.max(MIN_TABLE_HEIGHT_PX, Math.min(Math.floor(available), Math.floor(ceiling)))
      );
    };

    measure();

    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== "undefined") {
      const scroller = scrollableAncestor(table);
      for (const target of [scroller, table.parentElement]) {
        if (!target) continue;
        const observer = new ResizeObserver(measure);
        observer.observe(target);
        observers.push(observer);
      }
    }
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      for (const observer of observers) observer.disconnect();
    };
  }, [enabled, tableRef]);

  return maxHeight;
}
