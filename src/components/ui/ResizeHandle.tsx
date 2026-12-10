import {
  forwardRef,
  useCallback,
  useRef,
  type FocusEventHandler,
  type KeyboardEventHandler,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { useMove } from "react-aria";
import { PANE_SELECTOR, landInPane } from "@/lib/arrow-navigation/panes";

const KEYBOARD_RESIZE_STEP = 16;

export interface ResizeHandleProps {
  side: "left" | "right";
  value: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  label: string;
  className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  onFocus?: FocusEventHandler<HTMLDivElement>;
  [key: `data-${string}`]: string | undefined;
}

function clamp(width: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, width));
}

export const ResizeHandle = forwardRef<HTMLDivElement, ResizeHandleProps>(function ResizeHandle(
  { side, value, min, max, onResize, label, className, onKeyDown, onFocus, ...rest },
  ref
) {
  const { t } = useTranslation();
  const isResizing = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const direction = side === "right" ? 1 : -1;
  const cameFrom = useRef<HTMLElement | null>(null);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      isResizing.current = true;
      const handle = event.currentTarget;
      const panel = handle.parentElement;
      const movesMinWidth = Boolean(panel?.style.minWidth);
      const startX = event.clientX;
      const startWidth = valueRef.current;
      let width: number | null = null;

      const onPointerMove = (moveEvent: PointerEvent) => {
        if (!isResizing.current) return;
        const next = clamp(startWidth + direction * (moveEvent.clientX - startX), min, max);
        if (next === width) return;
        width = next;
        if (panel) {
          panel.style.width = `${next}px`;
          if (movesMinWidth) panel.style.minWidth = `${next}px`;
        }
        handle.setAttribute("aria-valuenow", String(next));
        handle.setAttribute("aria-valuetext", t("nav.sidebarWidthValue", { width: next }));
      };

      const onPointerEnd = () => {
        isResizing.current = false;
        document.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerup", onPointerEnd);
        document.removeEventListener("pointercancel", onPointerEnd);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        delete handle.dataset.resizing;
        if (width !== null) {
          valueRef.current = width;
          onResize(width);
        }
      };

      handle.dataset.resizing = "";
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("pointermove", onPointerMove);
      document.addEventListener("pointerup", onPointerEnd);
      document.addEventListener("pointercancel", onPointerEnd);
    },
    [direction, min, max, onResize, t]
  );

  const { moveProps } = useMove({
    onMove: (event) => {
      if (event.deltaX === 0) return;
      const next = clamp(
        valueRef.current + direction * event.deltaX * KEYBOARD_RESIZE_STEP,
        min,
        max
      );
      valueRef.current = next;
      onResize(next);
    },
  });

  const handleFocus: FocusEventHandler<HTMLDivElement> = (event) => {
    const from = event.relatedTarget;
    const pane = event.currentTarget.closest<HTMLElement>(PANE_SELECTOR);
    cameFrom.current =
      from instanceof HTMLElement && from !== pane && pane?.contains(from) ? from : null;
    onFocus?.(event);
  };

  const leaveToPanel = (handle: HTMLElement) => {
    const from = cameFrom.current;
    if (from?.isConnected) {
      from.focus();
      if (document.activeElement === from) return;
    }
    const pane = handle.closest<HTMLElement>(PANE_SELECTOR);
    if (pane) landInPane(pane, handle);
  };

  const handleKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      leaveToPanel(event.currentTarget);
    } else {
      moveProps.onKeyDown?.(event);
    }
    onKeyDown?.(event);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable window-splitter separator; <hr> cannot take focus or a value.
    <div
      {...rest}
      ref={ref}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={t("nav.sidebarWidthValue", { width: value })}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      className={`absolute top-0 ${
        side === "right" ? "right-0" : "left-0"
      } w-1.5 h-full cursor-col-resize touch-none hover:bg-primary/30 active:bg-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:z-20 data-resizing:z-20 ${
        className ?? ""
      }`}
    />
  );
});
