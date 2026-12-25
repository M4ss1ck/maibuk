import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { useLayoutEffect } from "react";
import { useReadingPositionStore } from "@/features/reading-position/store";

const CAPTURE_DEBOUNCE_MS = 400;
const PROBE_INSET_X = 8;
const SETTLE_MS = 10_000;
const AUTHOR_INPUT_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export interface UseReadingPositionOptions {
  editor: Editor | null;
  scrollEl: HTMLElement | null;
  storageKey: string | null;
  suppressRestore?: boolean;
  isSuperseded?: () => boolean;
}

const neverSuperseded = () => false;

function clamp(pos: number, docSize: number): number {
  return Math.max(0, Math.min(pos, docSize - 1));
}

function scrollToPos(editor: Editor, scrollEl: HTMLElement, pos: number): void {
  if (editor.isDestroyed) return;
  try {
    const coords = editor.view.coordsAtPos(pos);
    const containerTop = scrollEl.getBoundingClientRect().top;
    scrollEl.scrollTop += coords.top - containerTop;
  } catch {}
}

function restore(editor: Editor, scrollEl: HTMLElement, key: string): number | null {
  const saved = useReadingPositionStore.getState().getPosition(key);
  if (!saved) return null;

  const docSize = editor.state.doc.content.size;

  try {
    const selection = TextSelection.create(editor.state.doc, clamp(saved.caret, docSize));
    editor.view.dispatch(editor.state.tr.setSelection(selection));
  } catch {}

  const top = clamp(saved.top, docSize);
  if (top <= 0) return null;

  scrollToPos(editor, scrollEl, top);
  return top;
}

function holdPosition(
  editor: Editor,
  scrollEl: HTMLElement,
  pos: number,
  isSuperseded: () => boolean
): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};

  const observer = new ResizeObserver(() => {
    if (isSuperseded()) release();
    else scrollToPos(editor, scrollEl, pos);
  });
  const release = () => {
    observer.disconnect();
    clearTimeout(deadline);
    for (const type of AUTHOR_INPUT_EVENTS) {
      document.removeEventListener(type, release, true);
    }
  };
  const deadline = setTimeout(release, SETTLE_MS);
  for (const type of AUTHOR_INPUT_EVENTS) {
    document.addEventListener(type, release, { capture: true, passive: true });
  }
  observer.observe(editor.view.dom);
  return release;
}

export function useReadingPosition({
  editor,
  scrollEl,
  storageKey,
  suppressRestore = false,
  isSuperseded = neverSuperseded,
}: UseReadingPositionOptions): void {
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed || !scrollEl || !storageKey) return;

    let releaseHold = () => {};
    if (!suppressRestore && !isSuperseded()) {
      const top = restore(editor, scrollEl, storageKey);
      if (top !== null) releaseHold = holdPosition(editor, scrollEl, top, isSuperseded);
    }

    let pending: { caret: number; top: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stash = () => {
      if (editor.isDestroyed) return;
      const scrollRect = scrollEl.getBoundingClientRect();
      const editorRect = editor.view.dom.getBoundingClientRect();
      const probe = editor.view.posAtCoords({
        left: editorRect.left + PROBE_INSET_X,
        top: scrollRect.top + 1,
      });
      pending = {
        caret: editor.state.selection.from,
        top: probe ? probe.pos : 0,
      };
    };

    const flush = () => {
      if (pending) {
        useReadingPositionStore.getState().savePosition(storageKey, pending);
      }
    };

    const capture = () => {
      timer = undefined;
      stash();
      flush();
    };

    const scheduleCapture = () => {
      clearTimeout(timer);
      timer = setTimeout(capture, CAPTURE_DEBOUNCE_MS);
    };

    scrollEl.addEventListener("scroll", scheduleCapture, { passive: true });
    editor.on("selectionUpdate", scheduleCapture);

    return () => {
      releaseHold();
      scrollEl.removeEventListener("scroll", scheduleCapture);
      editor.off("selectionUpdate", scheduleCapture);
      const capturePending = timer !== undefined;
      clearTimeout(timer);
      timer = undefined;
      if (capturePending) {
        stash();
        flush();
      }
    };
  }, [editor, scrollEl, storageKey, suppressRestore, isSuperseded]);
}
