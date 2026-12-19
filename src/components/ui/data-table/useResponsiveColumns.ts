import { useLayoutEffect, useMemo, useState } from "react";
import type { RefObject } from "react";

export interface ResponsiveColumn {
  id: string;
  width: number;
  priority?: number;
  pinned: boolean;
}

export interface ResponsiveColumnsResult {
  hidden: ReadonlySet<string>;
  scrollerWidth: number;
}

export function useResponsiveColumns(
  scrollerRef: RefObject<HTMLElement | null>,
  columns: readonly ResponsiveColumn[],
  fixedWidth: number
): ResponsiveColumnsResult {
  const [scrollerWidth, setScrollerWidth] = useState(0);

  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (element === null) return;
    const measure = () => setScrollerWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scrollerRef]);

  const hidden = useMemo(() => {
    const nextHidden = new Set<string>();
    if (scrollerWidth <= 0) return nextHidden;
    let total = fixedWidth + columns.reduce((sum, column) => sum + column.width, 0);
    if (total <= scrollerWidth) return nextHidden;
    const candidates = columns
      .map((column, index) => ({ column, index }))
      .filter(
        ({ column, index }) =>
          index > 0 &&
          !column.pinned &&
          column.priority !== undefined &&
          Number.isFinite(column.priority)
      )
      .sort(
        (left, right) =>
          (right.column.priority ?? 0) - (left.column.priority ?? 0) || right.index - left.index
      );
    for (const { column } of candidates) {
      if (total <= scrollerWidth) break;
      nextHidden.add(column.id);
      total -= column.width;
    }
    return nextHidden;
  }, [columns, fixedWidth, scrollerWidth]);

  return useMemo(() => ({ hidden, scrollerWidth }), [hidden, scrollerWidth]);
}
