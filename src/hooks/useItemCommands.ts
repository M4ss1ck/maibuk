import { useSyncExternalStore, type RefObject } from "react";
import { useShortcuts } from "@/lib/shortcuts";
import type { CommandId } from "@/lib/shortcut-registry";

export interface ItemCommand {
  commandId?: CommandId;
  isDisabled?: boolean;
  onAction?: () => void;
  children?: ItemCommand[];
}

const focusListeners = new Set<() => void>();

function notifyFocusListeners() {
  for (const listener of focusListeners) listener();
}

function onFocusOut() {
  queueMicrotask(notifyFocusListeners);
}

function subscribeToFocus(listener: () => void): () => void {
  if (focusListeners.size === 0) {
    document.addEventListener("focusin", notifyFocusListeners);
    document.addEventListener("focusout", onFocusOut);
  }
  focusListeners.add(listener);
  return () => {
    focusListeners.delete(listener);
    if (focusListeners.size === 0) {
      document.removeEventListener("focusin", notifyFocusListeners);
      document.removeEventListener("focusout", onFocusOut);
    }
  };
}

function useFocusInside(ref: RefObject<HTMLElement | null>): boolean {
  return useSyncExternalStore(
    subscribeToFocus,
    () => {
      const element = ref.current;
      return element !== null && element.contains(document.activeElement);
    },
    () => false
  );
}

export function useItemCommands(
  ref: RefObject<HTMLElement | null>,
  actions: readonly ItemCommand[],
  { enabled = true }: { enabled?: boolean } = {}
): void {
  const focused = useFocusInside(ref);
  const bindings = actions.flatMap((action) => collectBindings(action));
  useShortcuts(bindings, { enabled: enabled && focused });
}

function collectBindings(action: ItemCommand): {
  id: CommandId;
  enabled: boolean;
  onTrigger: () => void;
}[] {
  if (action.children && action.children.length > 0) {
    return action.children.flatMap((child) => collectBindings(child));
  }
  if (action.commandId && action.onAction && !action.children) {
    return [
      {
        id: action.commandId,
        enabled: !action.isDisabled,
        onTrigger: () => action.onAction?.(),
      },
    ];
  }
  return [];
}
