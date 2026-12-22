import type { EditorView } from "@tiptap/pm/view";

interface DomObserverView extends EditorView {
  domObserver?: { flush?: () => void };
  input?: { lastFocus: number };
}

export function readDomSelection(view: EditorView): void {
  if (view.hasFocus()) (view as DomObserverView).domObserver?.flush?.();
}

export function keepCaretAfterFocus(view: EditorView): void {
  const input = (view as DomObserverView).input;
  if (input) input.lastFocus = 0;
}
