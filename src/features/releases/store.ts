import { create } from "zustand";
import type { ReleaseNotes } from "@/features/releases/release-notes";

interface ReleaseState {
  newerReleases: ReleaseNotes[];
  localizedNewerReleases: Map<string, Map<string, ReleaseNotes>>;
  isNotesOpen: boolean;
  setNewerReleases: (releases: ReleaseNotes[]) => void;
  setLocalizedNewerReleases: (locale: string, notes: Map<string, ReleaseNotes>) => void;
  openNotes: () => void;
  closeNotes: () => void;
}

export const useReleaseStore = create<ReleaseState>()((set) => ({
  newerReleases: [],
  localizedNewerReleases: new Map(),
  isNotesOpen: false,
  setNewerReleases: (newerReleases) => set({ newerReleases, localizedNewerReleases: new Map() }),
  setLocalizedNewerReleases: (locale, notes) =>
    set((state) => {
      const localizedNewerReleases = new Map(state.localizedNewerReleases);
      localizedNewerReleases.set(locale, notes);
      return { localizedNewerReleases };
    }),
  openNotes: () => set({ isNotesOpen: true }),
  closeNotes: () => set({ isNotesOpen: false }),
}));

export function newerReleasesIn(
  releases: readonly ReleaseNotes[],
  localized: ReadonlyMap<string, ReleaseNotes> | undefined
): ReleaseNotes[] {
  if (!localized || localized.size === 0) return [...releases];
  return releases.map((release) => {
    const translated = localized.get(release.number);
    return translated ? { ...release, sections: translated.sections } : release;
  });
}
