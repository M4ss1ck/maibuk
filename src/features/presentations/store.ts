import { clearLinkPreviewCache } from "@/features/links/link-preview";
import { create } from "zustand";
import {
  deletePresentationRow,
  duplicatePresentationRow,
  insertPresentation,
  listPresentationRows,
  presentationWriteQueue,
  updatePresentationRow,
  type PresentationSummary,
} from "@/features/presentations/write";
import type { PresentationDoc } from "@/features/presentations/types";

export interface CreatePresentationInput {
  title: string;
  bookId: string | null;
  doc: PresentationDoc;
}

interface PresentationState {
  presentations: PresentationSummary[];
  isLoading: boolean;
  loaded: boolean;
  error: string | null;
  loadPresentations: () => Promise<void>;
  refreshPresentations: () => Promise<void>;
  createPresentation: (input: CreatePresentationInput) => Promise<string>;
  renamePresentation: (id: string, title: string) => Promise<void>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
  attachBook: (id: string, bookId: string | null) => Promise<void>;
  duplicatePresentation: (id: string, title: string) => Promise<void>;
  deletePresentation: (id: string) => Promise<void>;
}

export const usePresentationStore = create<PresentationState>((set, get) => {
  async function write<T>(task: () => Promise<T>): Promise<T> {
    const result = await presentationWriteQueue.enqueue(task);
    clearLinkPreviewCache();
    await get().loadPresentations();
    return result;
  }

  return {
    presentations: [],
    isLoading: false,
    loaded: false,
    error: null,
    loadPresentations: async () => {
      set({ isLoading: true, error: null });
      try {
        set({
          presentations: await presentationWriteQueue.enqueue(listPresentationRows),
          isLoading: false,
          loaded: true,
        });
      } catch (error) {
        set({ isLoading: false, error: error instanceof Error ? error.message : String(error) });
      }
    },
    refreshPresentations: async () => {
      clearLinkPreviewCache();
      if (get().loaded) await get().loadPresentations();
    },
    createPresentation: (input) => write(() => insertPresentation(input)),
    renamePresentation: (id, title) => write(() => updatePresentationRow(id, { title })),
    setPinned: (id, pinned) => write(() => updatePresentationRow(id, { pinned })),
    attachBook: (id, bookId) => write(() => updatePresentationRow(id, { bookId })),
    duplicatePresentation: (id, title) => write(() => duplicatePresentationRow(id, title)),
    deletePresentation: (id) => write(() => deletePresentationRow(id)),
  };
});
