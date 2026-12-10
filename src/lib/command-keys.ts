import { useMemo } from "react";
import { isMac } from "@/lib/platform/detect";
import { IS_WEB } from "@/lib/platform/target";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { type CommandId, type Shortcut } from "@/lib/shortcut-registry";
import {
  formatShortcut,
  isIgnoredKeyEvent,
  isSingleKey,
  normalizeStep,
  shortcutKey,
  stepsFromEvent,
  type FormattedShortcut,
} from "@/lib/shortcut-keys";
import { effectiveShortcuts, isFixedShortcut, type ShortcutSettings } from "@/lib/shortcut-resolve";

export function liveShortcuts(
  id: CommandId,
  settings: ShortcutSettings,
  web: boolean = IS_WEB
): Shortcut[] {
  const shortcuts = effectiveShortcuts(id, settings.custom, web);
  if (settings.singleKeyEnabled) return shortcuts;
  return shortcuts.filter((shortcut) => isFixedShortcut(id, shortcut) || !isSingleKey(shortcut));
}

export function getLiveShortcuts(id: CommandId): Shortcut[] {
  return liveShortcuts(id, useShortcutSettingsStore.getState().shortcuts);
}

export function pressRunsCommand(event: KeyboardEvent, id: CommandId): boolean {
  if (isIgnoredKeyEvent(event)) return false;
  const steps = stepsFromEvent(event, isMac());
  return getLiveShortcuts(id).some((shortcut) => {
    if (shortcut.length !== 1) return false;
    const step = normalizeStep(shortcut[0]);
    return step !== null && steps.includes(step);
  });
}

export function useCommandKeys(id: CommandId): Shortcut[] {
  const settings = useShortcutSettingsStore((state) => state.shortcuts);
  return useMemo(() => liveShortcuts(id, settings), [id, settings]);
}

export function useCommandHint(id: CommandId | undefined): {
  formatted: FormattedShortcut;
  shortcut: Shortcut;
} | null {
  const settings = useShortcutSettingsStore((state) => state.shortcuts);
  return useMemo(() => {
    if (!id) return null;
    const [first] = liveShortcuts(id, settings);
    return first ? { formatted: formatShortcut(first, isMac()), shortcut: first } : null;
  }, [id, settings]);
}

export function sameShortcut(a: Shortcut, b: Shortcut): boolean {
  return shortcutKey(a) === shortcutKey(b);
}
