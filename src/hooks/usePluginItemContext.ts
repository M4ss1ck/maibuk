import { useMemo, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useBookStore } from "@/features/books/store";
import { useCanvasStore } from "@/features/canvas/store";
import { useChapterStore } from "@/features/chapters/store";
import { useNoteStore } from "@/features/notes/store";
import {
  onPluginSelectionChanged,
  readPluginSelectionTarget,
} from "@/features/plugins/editor-host";
import { onFocusedPluginItemChange, readFocusedPluginItem } from "@/features/plugins/plugin-items";
import {
  pluginItemContextForPath,
  type PluginItemContext,
} from "@/features/plugins/target-context";

export function usePluginItemContext(): PluginItemContext {
  const pathname = useLocation().pathname;
  const chapter = useChapterStore((state) => state.currentChapter?.id ?? null);
  const note = useNoteStore((state) => state.currentNote?.id ?? null);
  const book = useBookStore((state) => state.currentBook?.id ?? null);
  const canvas = useCanvasStore((state) => state.current?.id ?? null);
  const canvasNode = useCanvasStore((state) => state.selectedNodeId);
  const selection = useSyncExternalStore(onPluginSelectionChanged, readPluginSelectionTarget);
  const pluginItem = useSyncExternalStore(onFocusedPluginItemChange, readFocusedPluginItem);
  return useMemo(
    () =>
      pluginItemContextForPath(pathname, {
        book,
        chapter,
        note,
        canvas,
        canvasNode,
        selection,
        pluginItem,
      }),
    [pathname, book, chapter, note, canvas, canvasNode, selection, pluginItem]
  );
}
