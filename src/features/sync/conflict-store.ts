import { create } from "zustand";
import { useSyncStore } from "@/features/sync/store";
import type { SyncConflict } from "@/features/sync/types";

export type ConflictChoice = "push" | "pull" | "cancel";

interface ConflictState {
  activeConflict: SyncConflict | null;
  resolver: ((choice: ConflictChoice) => void) | null;
  requestConflict: (conflict: SyncConflict) => Promise<ConflictChoice>;
  resolveConflict: (choice: ConflictChoice) => void;
}

export const useConflictStore = create<ConflictState>()((set, get) => ({
  activeConflict: null,
  resolver: null,
  requestConflict: (conflict) =>
    new Promise<ConflictChoice>((resolve) => {
      set({ activeConflict: conflict, resolver: resolve });
      useSyncStore.setState({ syncStatus: "awaiting-confirmation" });
    }),
  resolveConflict: (choice) => {
    get().resolver?.(choice);
    set({ activeConflict: null, resolver: null });
    if (choice !== "cancel") {
      useSyncStore.setState({ syncStatus: "syncing" });
    }
  },
}));
