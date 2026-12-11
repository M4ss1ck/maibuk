import type { CanvasPosition } from "@/features/canvas/types";

function isOwnedElement(element: EventTarget | null): boolean {
  if (!(element instanceof Element)) return false;
  return element.closest('input, textarea, select, [contenteditable], [role="dialog"]') !== null;
}

function isCanvasFocus(focused: Element | null, surface: Element | null): boolean {
  if (focused === null || focused === focused.ownerDocument.body) return true;
  return surface !== null && surface.contains(focused);
}

export function routeCanvasPaste({
  target,
  focused,
  surface,
  editingNodeId,
  readOnly,
  pointer,
  center,
}: {
  target: EventTarget | null;
  focused: Element | null;
  surface: Element | null;
  editingNodeId: string | null;
  readOnly: boolean;
  pointer: CanvasPosition | null;
  center: CanvasPosition;
}): CanvasPosition | null {
  if (editingNodeId || readOnly) return null;
  if (isOwnedElement(target) || isOwnedElement(focused)) return null;
  if (!isCanvasFocus(focused, surface)) return null;
  return pointer ?? center;
}

export function isHtmlDocument(text: string): boolean {
  const start = text.trimStart().slice(0, 9).toLowerCase();
  return start.startsWith("<!doctype") || start.startsWith("<html");
}
