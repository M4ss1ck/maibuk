import { matchPath } from "react-router-dom";
import type { PluginItemTarget, PluginSelectionTarget } from "@/features/plugins/commands";
import type { BuiltInPluginTarget, PluginTarget } from "@/features/plugins/contributions-registry";
import { isPluginItemRendered, type PluginItemRef } from "@/features/plugins/plugin-items";

export interface PluginItemContext {
  book: string | null;
  chapter: string | null;
  note: string | null;
  canvas: string | null;
  canvasNode: string | null;
  selection: PluginSelectionTarget | null;
  pluginItem: PluginItemRef | null;
}

export const EMPTY_PLUGIN_ITEM_CONTEXT: PluginItemContext = {
  book: null,
  chapter: null,
  note: null,
  canvas: null,
  canvasNode: null,
  selection: null,
  pluginItem: null,
};

const TARGET_PRIORITY: readonly BuiltInPluginTarget[] = [
  "selection",
  "canvasNode",
  "chapter",
  "note",
  "canvas",
  "book",
];

export function resolvePluginTarget(
  targets: readonly PluginTarget[] | undefined,
  context: PluginItemContext
): PluginItemTarget | null {
  if (targets === undefined || targets.length === 0) return null;
  const pluginItem = context.pluginItem;
  if (
    pluginItem !== null &&
    targets.includes(pluginItem.kind) &&
    isPluginItemRendered(pluginItem.kind, pluginItem.id)
  ) {
    return { kind: pluginItem.kind, id: pluginItem.id };
  }
  for (const kind of TARGET_PRIORITY) {
    if (!targets.includes(kind)) continue;
    if (kind === "selection") {
      if (context.selection !== null) return context.selection;
      continue;
    }
    const id = context[kind];
    if (id !== null) return { kind, id };
  }
  return null;
}

export function pluginItemContextForPath(
  pathname: string,
  items: PluginItemContext
): PluginItemContext {
  const bookEditor = matchPath({ path: "/book/:bookId", end: true }, pathname);
  const cover = matchPath({ path: "/book/:bookId/cover", end: true }, pathname);
  const note = matchPath({ path: "/notes/:noteId", end: true }, pathname);
  const canvas = matchPath({ path: "/canvas/:canvasId", end: true }, pathname);
  const selection = items.selection;
  const selectionInRoute =
    selection !== null &&
    ((bookEditor !== null && selection.entity.kind === "chapter") ||
      (note !== null &&
        selection.entity.kind === "note" &&
        selection.entity.id === note.params.noteId));
  return {
    book: bookEditor?.params.bookId ?? cover?.params.bookId ?? null,
    chapter: bookEditor !== null ? items.chapter : null,
    note: note?.params.noteId ?? null,
    canvas: canvas?.params.canvasId ?? null,
    canvasNode: canvas !== null ? items.canvasNode : null,
    selection: selectionInRoute ? selection : null,
    pluginItem: items.pluginItem,
  };
}
