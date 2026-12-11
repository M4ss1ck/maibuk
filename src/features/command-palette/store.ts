import { create } from "zustand";
import { commandStates } from "@/lib/command-runner";
import type { CommandId } from "@/lib/shortcut-registry";
import { isTutorialRunInProgress } from "@/features/tutorial/library-switch";
import { PALETTE_COMMAND_PREFIX, type PaletteMode } from "@/features/command-palette/palette-index";

export type PaletteCommandState = "runnable" | "disabled";

export interface CommandPaletteOpenOptions {
  mode?: PaletteMode;
}

interface CommandPaletteState {
  isOpen: boolean;
  opener: HTMLElement | null;
  snapshot: Map<CommandId, PaletteCommandState>;
  initialQuery: string;
  open: (options?: CommandPaletteOpenOptions) => void;
  close: () => void;
}

export const useCommandPaletteStore = create<CommandPaletteState>((set) => ({
  isOpen: false,
  opener: null,
  snapshot: new Map(),
  initialQuery: PALETTE_COMMAND_PREFIX,
  open: (options) => {
    if (isTutorialRunInProgress()) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    set({
      isOpen: true,
      opener,
      snapshot: commandStates(),
      initialQuery: options?.mode === "library" ? "" : PALETTE_COMMAND_PREFIX,
    });
  },
  close: () => set({ isOpen: false }),
}));
