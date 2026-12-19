import { useCallback, useState } from "react";

export const COLUMN_WIDTH_STEP = 16;
export const MIN_COLUMN_WIDTH = 48;
const SHIFT_MULTIPLIER = 4;
const END_KEYS = new Set(["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

interface ResizeKeyEvent {
  key: string;
  shiftKey: boolean;
  preventDefault: () => void;
}

interface UseColumnResizeOptions {
  widthOf: (columnId: string) => number | undefined;
  onWidthChange: (columnId: string, width: number) => void;
}

export function useColumnResize({ widthOf, onWidthChange }: UseColumnResizeOptions) {
  const [resizingColumnId, setResizingColumnId] = useState<string | null>(null);
  const endResize = useCallback(() => setResizingColumnId(null), []);

  const handleResizeKey = (event: ResizeKeyEvent): boolean => {
    if (resizingColumnId === null) return false;
    const width = widthOf(resizingColumnId);
    if (width === undefined) {
      endResize();
      return false;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = COLUMN_WIDTH_STEP * (event.shiftKey ? SHIFT_MULTIPLIER : 1);
      const nextWidth =
        event.key === "ArrowRight" ? width + step : Math.max(MIN_COLUMN_WIDTH, width - step);
      onWidthChange(resizingColumnId, nextWidth);
      return true;
    }
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      endResize();
      return true;
    }
    if (END_KEYS.has(event.key)) endResize();
    return false;
  };

  return {
    resizingColumnId,
    startResize: setResizingColumnId,
    endResize,
    handleResizeKey,
  };
}
