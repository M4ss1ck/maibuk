import { create } from "zustand";

export type SettingsRowAlign = "row" | "section";

interface SettingsRevealState {
  pendingRowId: string | null;
  pendingAlign: SettingsRowAlign;
  requestRow: (id: string, align?: SettingsRowAlign) => void;
  clearRow: () => void;
  advancedOpen: boolean;
  setAdvancedOpen: (open: boolean) => void;
  pasteCleanupAdvancedOpen: boolean;
  setPasteCleanupAdvancedOpen: (open: boolean) => void;
  pluginOpen: Record<string, boolean>;
  setPluginOpen: (pluginId: string, open: boolean) => void;
  pendingPluginReviewId: string | null;
  requestPluginReview: (pluginId: string) => void;
  clearPluginReview: () => void;
}

export const useSettingsRevealStore = create<SettingsRevealState>()((set) => ({
  pendingRowId: null,
  pendingAlign: "row",
  requestRow: (id, align = "row") => set({ pendingRowId: id, pendingAlign: align }),
  clearRow: () => set({ pendingRowId: null, pendingAlign: "row" }),
  advancedOpen: false,
  setAdvancedOpen: (open) => set({ advancedOpen: open }),
  pasteCleanupAdvancedOpen: false,
  setPasteCleanupAdvancedOpen: (open) => set({ pasteCleanupAdvancedOpen: open }),
  pluginOpen: {},
  setPluginOpen: (pluginId, open) =>
    set((state) => ({ pluginOpen: { ...state.pluginOpen, [pluginId]: open } })),
  pendingPluginReviewId: null,
  requestPluginReview: (pluginId) => set({ pendingPluginReviewId: pluginId }),
  clearPluginReview: () => set({ pendingPluginReviewId: null }),
}));
