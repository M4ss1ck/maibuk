import { create } from "zustand";

import type { WritingLanguage } from "@/lib/writing-language";

interface EphemeralState {
  content: string;
  wordCount: number;
  language: WritingLanguage | undefined;
  setContent: (html: string) => void;
  setWordCount: (n: number) => void;
  setLanguage: (language: WritingLanguage) => void;
  reset: () => void;
}

export const useEphemeralStore = create<EphemeralState>((set) => ({
  content: "",
  wordCount: 0,
  language: undefined,
  setContent: (content) => set({ content }),
  setWordCount: (wordCount) => set({ wordCount }),
  setLanguage: (language) => set({ language }),
  reset: () => set({ content: "", wordCount: 0 }),
}));
