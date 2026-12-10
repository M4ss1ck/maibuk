import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { useCommandRegistryRevision } from "@/hooks/useCommandRegistryRevision";
import { commandIds, type CommandId } from "@/lib/shortcut-registry";

interface BoundShortcutState {
  counts: Partial<Record<CommandId, number>>;
  bind: (ids: readonly CommandId[]) => () => void;
}

export const useBoundShortcutStore = create<BoundShortcutState>((set) => ({
  counts: {},
  bind: (ids) => {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return () => {};
    set((state) => {
      const counts = { ...state.counts };
      for (const id of unique) counts[id] = (counts[id] ?? 0) + 1;
      return { counts };
    });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      set((state) => {
        const counts = { ...state.counts };
        for (const id of unique) {
          const remaining = (counts[id] ?? 0) - 1;
          if (remaining > 0) counts[id] = remaining;
          else delete counts[id];
        }
        return { counts };
      });
    };
  },
}));

export function useBoundShortcutIds(ids: readonly CommandId[], enabled = true): void {
  const bind = useBoundShortcutStore((state) => state.bind);
  const key = enabled ? ids.join("|") : "";
  useEffect(() => {
    if (!key) return;
    return bind(key.split("|") as CommandId[]);
  }, [bind, key]);
}

export function useBoundShortcuts(): CommandId[] {
  const counts = useBoundShortcutStore((state) => state.counts);
  const revision = useCommandRegistryRevision();
  return useMemo(() => commandIds().filter((id) => (counts[id] ?? 0) > 0), [counts, revision]);
}
