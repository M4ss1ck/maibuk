import { create } from "zustand";
import { persist } from "zustand/middleware";
import { normalizePhrase } from "@/features/dictation/normalize";
import type { SessionSnapshot } from "@/features/dictation/session";
import {
  defaultSpokenPunctuationSettings,
  normalizeSpokenPunctuationSettings,
  type SpokenPunctuationLanguageSettings,
  type SpokenPunctuationSettings,
} from "@/features/dictation/spoken-punctuation";
import {
  DICTATION_BAR_SIZES,
  type DictationBarSize,
  type DictationLanguage,
  type ModelSpec,
  type SupportReport,
} from "@/features/dictation/types";
import {
  defaultVocabularySettings,
  findVocabularyEntryIndex,
  normalizeVocabularySettings,
  type VocabularyEntry,
  type VocabularySettings,
} from "@/features/dictation/vocabulary";

export interface DictationStoreState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  barSize: DictationBarSize;
  setBarSize: (size: DictationBarSize) => void;
  barCollapsed: boolean;
  toggleBarCollapsed: () => void;
  snapshot: SessionSnapshot;
  support: SupportReport | null;
  installed: string[];
  orphans: string[];
  downloads: Record<string, { done: number; total: number }>;
  selectedModel: Partial<Record<DictationLanguage, string>>;
  announcement: string;
  languageOverride: DictationLanguage | null;
  setSelectedModel: (language: DictationLanguage, id: string) => void;
  spokenPunctuation: SpokenPunctuationSettings;
  setSpokenPunctuationEnabled: (language: DictationLanguage, enabled: boolean) => void;
  setSpokenPunctuationEntryEnabled: (
    language: DictationLanguage,
    entryId: string,
    enabled: boolean
  ) => void;
  addSpokenPunctuationAlias: (language: DictationLanguage, entryId: string, phrase: string) => void;
  removeSpokenPunctuationAlias: (
    language: DictationLanguage,
    entryId: string,
    phrase: string
  ) => void;
  resetSpokenPunctuationEntry: (language: DictationLanguage, entryId: string) => void;
  vocabulary: VocabularySettings;
  addVocabularyEntry: (language: DictationLanguage, heard: string, written: string) => void;
  updateVocabularyEntry: (
    language: DictationLanguage,
    index: number,
    heard: string,
    written: string
  ) => void;
  removeVocabularyEntry: (language: DictationLanguage, index: number) => void;
}

function withLanguage(
  settings: SpokenPunctuationSettings,
  language: DictationLanguage,
  next: SpokenPunctuationLanguageSettings
): SpokenPunctuationSettings {
  return { ...settings, [language]: next };
}

function withVocabulary(
  vocabulary: VocabularySettings,
  language: DictationLanguage,
  entries: VocabularyEntry[]
): VocabularySettings {
  return { ...vocabulary, [language]: entries };
}

export const useDictationStore = create<DictationStoreState>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
      barSize: "full",
      setBarSize: (barSize) => set({ barSize }),
      barCollapsed: false,
      toggleBarCollapsed: () => set((state) => ({ barCollapsed: !state.barCollapsed })),
      snapshot: {
        status: "idle",
        language: null,
        modelId: null,
        level: 0,
        hasTarget: false,
        recording: false,
      },
      support: null,
      installed: [],
      orphans: [],
      downloads: {},
      selectedModel: {},
      announcement: "",
      languageOverride: null,
      setSelectedModel: (language, id) =>
        set((state) => ({
          selectedModel: { ...state.selectedModel, [language]: id },
        })),
      spokenPunctuation: defaultSpokenPunctuationSettings(),
      setSpokenPunctuationEnabled: (language, enabled) =>
        set((state) => {
          const current = state.spokenPunctuation[language];
          if (current.enabled === enabled) return state;
          return {
            spokenPunctuation: withLanguage(state.spokenPunctuation, language, {
              ...current,
              enabled,
            }),
          };
        }),
      setSpokenPunctuationEntryEnabled: (language, entryId, enabled) =>
        set((state) => {
          const current = state.spokenPunctuation[language];
          if (current.entries[entryId] === enabled) return state;
          return {
            spokenPunctuation: withLanguage(state.spokenPunctuation, language, {
              ...current,
              entries: { ...current.entries, [entryId]: enabled },
            }),
          };
        }),
      addSpokenPunctuationAlias: (language, entryId, phrase) =>
        set((state) => {
          const trimmed = phrase.trim();
          if (trimmed === "") return state;
          const current = state.spokenPunctuation[language];
          const existing = current.aliases[entryId] ?? [];
          if (existing.includes(trimmed)) return state;
          return {
            spokenPunctuation: withLanguage(state.spokenPunctuation, language, {
              ...current,
              aliases: { ...current.aliases, [entryId]: [...existing, trimmed] },
            }),
          };
        }),
      removeSpokenPunctuationAlias: (language, entryId, phrase) =>
        set((state) => {
          const current = state.spokenPunctuation[language];
          const existing = current.aliases[entryId];
          if (!existing?.includes(phrase)) return state;
          const remaining = existing.filter((alias) => alias !== phrase);
          const aliases = { ...current.aliases };
          if (remaining.length === 0) delete aliases[entryId];
          else aliases[entryId] = remaining;
          return {
            spokenPunctuation: withLanguage(state.spokenPunctuation, language, {
              ...current,
              aliases,
            }),
          };
        }),
      resetSpokenPunctuationEntry: (language, entryId) =>
        set((state) => {
          const current = state.spokenPunctuation[language];
          const { [entryId]: _switch, ...entries } = current.entries;
          const { [entryId]: _aliases, ...aliases } = current.aliases;
          return {
            spokenPunctuation: withLanguage(state.spokenPunctuation, language, {
              ...current,
              entries,
              aliases,
            }),
          };
        }),
      vocabulary: defaultVocabularySettings(),
      addVocabularyEntry: (language, heard, written) =>
        set((state) => {
          const trimmedHeard = heard.trim();
          const trimmedWritten = written.trim();
          const entries = state.vocabulary[language];
          if (trimmedWritten === "" || normalizePhrase(trimmedHeard) === "") return state;
          if (findVocabularyEntryIndex(entries, trimmedHeard) !== -1) return state;
          return {
            vocabulary: withVocabulary(state.vocabulary, language, [
              ...entries,
              { heard: trimmedHeard, written: trimmedWritten },
            ]),
          };
        }),
      updateVocabularyEntry: (language, index, heard, written) =>
        set((state) => {
          const entries = state.vocabulary[language];
          const current = entries[index];
          const trimmedHeard = heard.trim();
          const trimmedWritten = written.trim();
          if (!current || trimmedWritten === "" || normalizePhrase(trimmedHeard) === "")
            return state;
          if (findVocabularyEntryIndex(entries, trimmedHeard, index) !== -1) return state;
          const next = [...entries];
          next[index] = { heard: trimmedHeard, written: trimmedWritten };
          return { vocabulary: withVocabulary(state.vocabulary, language, next) };
        }),
      removeVocabularyEntry: (language, index) =>
        set((state) => {
          const entries = state.vocabulary[language];
          if (!entries[index]) return state;
          return {
            vocabulary: withVocabulary(
              state.vocabulary,
              language,
              entries.filter((_entry, at) => at !== index)
            ),
          };
        }),
    }),
    {
      name: "maibuk-dictation",
      partialize: (state) => ({
        selectedModel: state.selectedModel,
        enabled: state.enabled,
        barSize: state.barSize,
        barCollapsed: state.barCollapsed,
        spokenPunctuation: state.spokenPunctuation,
        vocabulary: state.vocabulary,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<DictationStoreState> | undefined),
        barSize: normalizeBarSize((persisted as { barSize?: unknown } | undefined)?.barSize),
        barCollapsed: (persisted as { barCollapsed?: unknown } | undefined)?.barCollapsed === true,
        spokenPunctuation: normalizeSpokenPunctuationSettings(
          (persisted as { spokenPunctuation?: unknown } | undefined)?.spokenPunctuation
        ),
        vocabulary: normalizeVocabularySettings(
          (persisted as { vocabulary?: unknown } | undefined)?.vocabulary
        ),
      }),
    }
  )
);

function normalizeBarSize(value: unknown): DictationBarSize {
  return DICTATION_BAR_SIZES.includes(value as DictationBarSize)
    ? (value as DictationBarSize)
    : "full";
}

export function dictationLanguageFor(
  override: DictationLanguage | null,
  uiLanguage: string | undefined
): DictationLanguage {
  return override ?? (uiLanguage?.startsWith("es") ? "es" : "en");
}

export function pickModel(
  language: DictationLanguage,
  available: readonly ModelSpec[],
  installed: readonly string[],
  selected: Partial<Record<DictationLanguage, string>>
): ModelSpec | null {
  const candidates = available.filter(
    (spec) => spec.languages.includes(language) && installed.includes(spec.id)
  );
  return candidates.find((spec) => spec.id === selected[language]) ?? candidates[0] ?? null;
}
