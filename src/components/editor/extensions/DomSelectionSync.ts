import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

const PASSIVE_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
]);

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

export const DomSelectionSync = Extension.create({
  name: "domSelectionSync",
  priority: 10000,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("domSelectionSync"),
        props: {
          handleDOMEvents: {
            keydown(view, event) {
              if (!PASSIVE_KEYS.has(event.key)) readDomSelection(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});
