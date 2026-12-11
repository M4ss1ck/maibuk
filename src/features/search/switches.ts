import { create } from "zustand";
import { persist } from "zustand/middleware";

export const SEARCH_SWITCHES_STORAGE_KEY = "maibuk-search-switches";

export interface SearchSwitches {
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}

interface SearchSwitchesState extends SearchSwitches {
  toggleMatchCase: () => void;
  toggleWholeWord: () => void;
  toggleRegex: () => void;
}

function normalizeSwitches(raw: unknown): SearchSwitches {
  const record = (raw ?? {}) as Partial<Record<keyof SearchSwitches, unknown>>;
  return {
    matchCase: record.matchCase === true,
    wholeWord: record.wholeWord === true,
    regex: record.regex === true,
  };
}

export const useSearchSwitchesStore = create<SearchSwitchesState>()(
  persist(
    (set) => ({
      matchCase: false,
      wholeWord: false,
      regex: false,
      toggleMatchCase: () => set((state) => ({ matchCase: !state.matchCase })),
      toggleWholeWord: () => set((state) => ({ wholeWord: !state.wholeWord })),
      toggleRegex: () => set((state) => ({ regex: !state.regex })),
    }),
    {
      name: SEARCH_SWITCHES_STORAGE_KEY,
      version: 1,
      partialize: (state) => normalizeSwitches(state),
      merge: (persisted, current) => ({ ...current, ...normalizeSwitches(persisted) }),
    }
  )
);
