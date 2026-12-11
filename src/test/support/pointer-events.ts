import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

class PointerEventPolyfill extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly width: number;
  readonly height: number;
  readonly pressure: number;
  readonly isPrimary: boolean;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
    this.width = init.width ?? 1;
    this.height = init.height ?? 1;
    this.pressure = init.pressure ?? 0.5;
    this.isPrimary = init.isPrimary ?? true;
  }
}

export function installPointerEvent() {
  if (typeof globalThis.PointerEvent === "undefined") {
    globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
  }
}

const LONG_PRESS_MS = 500;

export function touchLongPress(element: Element, holdMs = LONG_PRESS_MS + 50) {
  const init = { pointerType: "touch", pointerId: 7, button: 0, buttons: 1, bubbles: true };
  act(() => {
    fireEvent.pointerDown(element, init);
  });
  act(() => {
    vi.advanceTimersByTime(holdMs);
  });
  act(() => {
    fireEvent.contextMenu(element);
    fireEvent.pointerUp(element, { ...init, buttons: 0 });
    fireEvent.click(element);
  });
}

export function touchTap(element: Element) {
  const init = { pointerType: "touch", pointerId: 8, button: 0, buttons: 1, bubbles: true };
  act(() => {
    fireEvent.pointerDown(element, init);
    fireEvent.pointerUp(element, { ...init, buttons: 0 });
    fireEvent.click(element);
  });
}

export function pointerHitTarget(element: Element): Element {
  let target = element;
  let blocked = target.closest('[style*="pointer-events: none"]');
  while (blocked?.parentElement) {
    target = blocked.parentElement;
    blocked = target.closest('[style*="pointer-events: none"]');
  }
  return target;
}
