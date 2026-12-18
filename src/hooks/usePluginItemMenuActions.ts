import { useCallback, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { ItemAction } from "@/components/ui";
import {
  runPluginCommand,
  runPluginCommandWarm,
  type PluginItemTarget,
} from "@/features/plugins/commands";
import {
  currentUILanguage,
  getPluginItemMenuEntries,
  onPluginContributionsChange,
  type PluginItemMenuEntryDef,
  type PluginTarget,
} from "@/features/plugins/contributions-registry";
import { isPluginItemRendered } from "@/features/plugins/plugin-items";
import { useBookStore } from "@/features/books/store";
import { useCanvasStore } from "@/features/canvas/store";
import { useChapterStore } from "@/features/chapters/store";
import { useNoteStore } from "@/features/notes/store";
import { useInstalledPluginLifecycle, usePluginLifecycleRevision } from "@/hooks/usePluginSurface";
import { commandLabel } from "@/lib/shortcut-registry";

export function pluginTargetIsLive(target: PluginItemTarget): boolean {
  switch (target.kind) {
    case "chapter":
      return useChapterStore.getState().chapters.some((chapter) => chapter.id === target.id);
    case "note":
      return useNoteStore.getState().notes.some((note) => note.id === target.id);
    case "canvasNode":
      return useCanvasStore.getState().doc.nodes.some((node) => node.id === target.id);
    case "book":
      return useBookStore.getState().books.some((book) => book.id === target.id);
    case "canvas":
      return useCanvasStore.getState().canvases.some((canvas) => canvas.id === target.id);
    case "selection":
      return true;
    default:
      return isPluginItemRendered(target.kind, target.id);
  }
}

const NO_ENTRIES: PluginItemMenuEntryDef[] = [];

export function usePluginItemMenuActions(
  kind: PluginTarget | null
): (target: PluginItemTarget) => ItemAction[] {
  const { t } = useTranslation();
  const lifecycle = useInstalledPluginLifecycle();
  const lifecycleRevision = usePluginLifecycleRevision(lifecycle);
  const getSnapshot = useCallback(
    () => (kind === null ? NO_ENTRIES : getPluginItemMenuEntries(kind)),
    [kind]
  );
  const entries = useSyncExternalStore(onPluginContributionsChange, getSnapshot, getSnapshot);
  const language = currentUILanguage();

  return useCallback(
    (target: PluginItemTarget): ItemAction[] =>
      entries.map((entry) => {
        const onIntent =
          lifecycle?.installed().find((plugin) => plugin.pluginId === entry.pluginId)?.manifest
            .warmStart === "intent";
        return {
          id: entry.commandId,
          label: commandLabel(entry.commandId, t, language),
          commandId: entry.commandId,
          isDisabled: lifecycle?.state(entry.pluginId)?.status !== "ready" && !onIntent,
          onAction: () => {
            if (lifecycle) {
              const run = onIntent ? runPluginCommandWarm : runPluginCommand;
              void run(lifecycle, entry.pluginId, entry.localId, {
                readTarget: () => (pluginTargetIsLive(target) ? target : null),
              });
            }
          },
        };
      }),
    [entries, lifecycle, lifecycleRevision, language, t]
  );
}
