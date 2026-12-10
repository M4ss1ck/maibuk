import { useEffect, useRef } from "react";
import { dragStartedByKeyboard, inertEditorOutside } from "@/lib/drag-inert";
import { parkInertSelection } from "@/lib/park-selection";

interface DragHandlers<Start, End> {
  onDragStart?: (event: Start) => void;
  onDragEnd?: (event: End) => void;
  shieldEditorFrom?: () => Element | null;
}

export function useParkSelectionWhileDragging<Start, End>(
  handlers: DragHandlers<Start, End> = {}
): Required<Pick<DragHandlers<Start, End>, "onDragStart" | "onDragEnd">> {
  const latest = useRef(handlers);
  latest.current = handlers;
  const drag = useRef({
    active: false,
    frame: 0,
    restore: null as (() => void) | null,
    release: null as (() => void) | null,
  });
  const wrapped = useRef<Required<
    Pick<DragHandlers<Start, End>, "onDragStart" | "onDragEnd">
  > | null>(null);
  const finish = useRef(() => {
    const current = drag.current;
    current.active = false;
    cancelAnimationFrame(current.frame);
    current.restore?.();
    current.restore = null;
    current.release?.();
    current.release = null;
  }).current;

  useEffect(() => finish, [finish]);

  if (!wrapped.current) {
    wrapped.current = {
      onDragStart: (event) => {
        finish();
        drag.current.active = true;
        const list = latest.current.shieldEditorFrom?.();
        if (list && dragStartedByKeyboard()) {
          drag.current.release = inertEditorOutside(list);
        }
        queueMicrotask(() => {
          if (!drag.current.active) return;
          drag.current.frame = requestAnimationFrame(() => {
            if (drag.current.active) drag.current.restore = parkInertSelection();
          });
        });
        latest.current.onDragStart?.(event);
      },
      onDragEnd: (event) => {
        finish();
        latest.current.onDragEnd?.(event);
      },
    };
  }

  return wrapped.current;
}
