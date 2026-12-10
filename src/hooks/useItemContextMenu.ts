import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, MouseEvent, PointerEvent, RefObject } from "react";
import { useLongPress } from "react-aria";

export const DRAG_HANDLE_SELECTOR = "[data-drag-handle]";
const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable='true']";

function closestFrom(target: EventTarget | null, selector: string): Element | null {
  return target instanceof Element ? target.closest(selector) : null;
}

type AnyHandler = (event: { nativeEvent?: Event; pointerType?: string }) => void;

export type ItemMenuOpenSource = "pointer" | "keyboard" | "long-press";

function touchOnly(props: object): Record<string, unknown> {
  const gated: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (typeof value !== "function") {
      gated[key] = value;
      continue;
    }
    if (!key.startsWith("onPointer")) continue;
    gated[key] = (event: Parameters<AnyHandler>[0]) => {
      if (event.pointerType === "touch") (value as AnyHandler)(event);
    };
  }
  return gated;
}

interface UseItemContextMenuOptions {
  onOpen: (source: ItemMenuOpenSource, at?: { x: number; y: number }) => void;
  isDisabled?: boolean;
  anchorRef?: RefObject<HTMLElement | null>;
}

export function useItemContextMenu({
  onOpen,
  isDisabled = false,
  anchorRef,
}: UseItemContextMenuOptions) {
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const [owner, setOwner] = useState<HTMLElement | null>(null);
  const suppressClickRef = useRef(false);
  const lastPointerTypeRef = useRef<string | null>(null);
  const pressOriginRef = useRef<EventTarget | null>(null);

  const setOwnerRef = useCallback(
    (node: HTMLElement | null) => {
      if (anchorRef) anchorRef.current = node;
      setOwner(node);
    },
    [anchorRef]
  );

  useEffect(() => {
    const row =
      owner?.closest<HTMLElement>('[role="row"]') ??
      owner?.closest<HTMLElement>(".react-flow__node") ??
      owner ??
      null;
    if (!row) return;

    const openFromKeyboard = (event: Event) => {
      if (isDisabled) return;
      if (event.target instanceof Element && closestFrom(event.target, EDITABLE_SELECTOR)) return;
      if (event.target instanceof Element && closestFrom(event.target, DRAG_HANDLE_SELECTOR))
        return;
      event.preventDefault();
      onOpenRef.current("keyboard");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        openFromKeyboard(event);
      }
    };

    row.addEventListener("contextmenu", openFromKeyboard);
    row.addEventListener("keydown", onKeyDown);
    return () => {
      row.removeEventListener("contextmenu", openFromKeyboard);
      row.removeEventListener("keydown", onKeyDown);
    };
  }, [owner, isDisabled]);

  const { longPressProps } = useLongPress({
    isDisabled,
    onLongPress: () => {
      const origin = pressOriginRef.current;
      if (closestFrom(origin, DRAG_HANDLE_SELECTOR)) return;
      if (closestFrom(origin, EDITABLE_SELECTOR)) return;
      suppressClickRef.current = true;
      onOpenRef.current("long-press");
    },
  });

  const itemProps = useMemo(() => {
    const gated = touchOnly(longPressProps);
    return {
      ...gated,
      onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
        lastPointerTypeRef.current = event.pointerType;
        pressOriginRef.current = event.target;
        suppressClickRef.current = false;
      },
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        if (isDisabled) return;
        if (!event.currentTarget.contains(event.target as Node)) return;
        if (closestFrom(event.target, EDITABLE_SELECTOR)) return;
        if (lastPointerTypeRef.current === "touch") {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        onOpenRef.current("pointer", { x: event.clientX, y: event.clientY });
      },
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    };
  }, [longPressProps, isDisabled]);

  return { itemProps, setOwnerRef };
}

export function useTouchDragFromHandle() {
  const touchOriginRef = useRef<"handle" | "body" | null>(null);

  return useMemo(
    () => ({
      onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
        touchOriginRef.current =
          event.pointerType === "touch"
            ? closestFrom(event.target, DRAG_HANDLE_SELECTOR)
              ? "handle"
              : "body"
            : null;
      },
      onDragStartCapture: (event: DragEvent<HTMLElement>) => {
        if (touchOriginRef.current !== "body") return;
        event.preventDefault();
        event.stopPropagation();
      },
    }),
    []
  );
}
