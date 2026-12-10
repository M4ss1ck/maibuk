import { matchPath } from "react-router-dom";
import type { PluginItemTarget } from "@/features/plugins/commands";
import type { PluginTarget } from "@/features/plugins/contributions-registry";

export interface PluginItemContext {
  book: string | null;
  chapter: string | null;
  note: string | null;
  canvas: string | null;
  canvasNode: string | null;
}

export const EMPTY_PLUGIN_ITEM_CONTEXT: PluginItemContext = {
  book: null,
  chapter: null,
  note: null,
  canvas: null,
  canvasNode: null,
};

const TARGET_PRIORITY: readonly PluginTarget[] = [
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
  for (const kind of TARGET_PRIORITY) {
    if (!targets.includes(kind)) continue;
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
  return {
    book: bookEditor?.params.bookId ?? cover?.params.bookId ?? null,
    chapter: bookEditor !== null ? items.chapter : null,
    note: note?.params.noteId ?? null,
    canvas: canvas?.params.canvasId ?? null,
    canvasNode: canvas !== null ? items.canvasNode : null,
  };
}
