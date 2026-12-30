import { isRecommendedFor, MODEL_CATALOG } from "@/features/dictation/catalog";
import { normalizePhrase } from "@/features/dictation/normalize";
import { EN_ENTRIES } from "@/features/dictation/phrases-en";
import { ES_ENTRIES } from "@/features/dictation/phrases-es";
import type { DictationLanguage, ModelSpec } from "@/features/dictation/types";

export type PhraseAction =
  | { kind: "mark"; mark: string }
  | { kind: "paragraph" }
  | { kind: "line_break" }
  | { kind: "list_item" }
  | { kind: "cap" }
  | { kind: "caps_on" }
  | { kind: "caps_off" }
  | { kind: "numeral" }
  | { kind: "literal" }
  | { kind: "scratch" };

export interface SpokenPunctuationEntry {
  id: string;
  phrases: readonly string[];
  heard?: Readonly<Record<string, string>>;
  actions: readonly PhraseAction[];
  punctuation: boolean;
}

export interface SpokenPunctuationLanguageSettings {
  enabled: boolean;
  entries: Record<string, boolean>;
  aliases: Record<string, string[]>;
}

export type SpokenPunctuationSettings = Record<
  DictationLanguage,
  SpokenPunctuationLanguageSettings
>;

export const DICTATION_LANGUAGES: readonly DictationLanguage[] = ["en", "es"];

const NO_PUNCTUATION_CAPABILITIES: ModelSpec["capabilities"] = {
  casing: false,
  punctuation: false,
  streaming: true,
};

const ENTRIES: Record<DictationLanguage, readonly SpokenPunctuationEntry[]> = {
  en: EN_ENTRIES,
  es: ES_ENTRIES,
};

export function entriesFor(language: DictationLanguage): readonly SpokenPunctuationEntry[] {
  return ENTRIES[language];
}

export function defaultSpokenPunctuationLanguageSettings(): SpokenPunctuationLanguageSettings {
  return { enabled: true, entries: {}, aliases: {} };
}

export function defaultSpokenPunctuationSettings(): SpokenPunctuationSettings {
  return {
    en: defaultSpokenPunctuationLanguageSettings(),
    es: defaultSpokenPunctuationLanguageSettings(),
  };
}

export function defaultEntryEnabled(
  entry: SpokenPunctuationEntry,
  capabilities?: ModelSpec["capabilities"]
): boolean {
  return !entry.punctuation || !(capabilities ?? NO_PUNCTUATION_CAPABILITIES).punctuation;
}

export function recommendedCapabilities(language: DictationLanguage): ModelSpec["capabilities"] {
  return (
    MODEL_CATALOG.find((spec) => isRecommendedFor(spec, language))?.capabilities ??
    NO_PUNCTUATION_CAPABILITIES
  );
}

export function isEntryEnabled(
  entry: SpokenPunctuationEntry,
  settings?: SpokenPunctuationLanguageSettings,
  capabilities?: ModelSpec["capabilities"]
): boolean {
  if (settings && !settings.enabled) return false;
  return settings?.entries[entry.id] ?? defaultEntryEnabled(entry, capabilities);
}

export function defaultTriggers(entry: SpokenPunctuationEntry): readonly string[] {
  return entry.heard ? [...entry.phrases, ...Object.keys(entry.heard)] : entry.phrases;
}

export type AliasRefusal =
  | { kind: "empty" }
  | { kind: "duplicate"; entryId: string }
  | { kind: "escape"; entryId: string; word: string }
  | { kind: "shadow"; entryId: string; conflict: string };

function isLiteralEntry(entry: SpokenPunctuationEntry): boolean {
  return entry.actions.some((action) => action.kind === "literal");
}

function entryPhrases(
  entry: SpokenPunctuationEntry,
  settings: SpokenPunctuationLanguageSettings
): string[] {
  return [...defaultTriggers(entry), ...(settings.aliases[entry.id] ?? [])];
}

export function findAliasRefusal(options: {
  language: DictationLanguage;
  entryId: string;
  alias: string;
  settings: SpokenPunctuationLanguageSettings;
}): AliasRefusal | null {
  const { language, entryId, alias, settings } = options;
  const normalized = normalizePhrase(alias);
  if (normalized === "") return { kind: "empty" };

  for (const entry of entriesFor(language)) {
    if (!isLiteralEntry(entry)) continue;
    const word = entryPhrases(entry, settings)
      .map(normalizePhrase)
      .find(
        (candidate) =>
          candidate !== "" && (normalized === candidate || normalized.startsWith(`${candidate} `))
      );
    if (word) return { kind: "escape", entryId: entry.id, word };
  }

  for (const entry of entriesFor(language)) {
    for (const phrase of entryPhrases(entry, settings)) {
      if (normalizePhrase(phrase) === normalized) {
        return { kind: "duplicate", entryId: entry.id };
      }
    }
  }

  const target = entriesFor(language).find((entry) => entry.id === entryId);
  if (target && isLiteralEntry(target)) {
    for (const entry of entriesFor(language)) {
      const conflict = entryPhrases(entry, settings).find((phrase) =>
        normalizePhrase(phrase).startsWith(`${normalized} `)
      );
      if (conflict) return { kind: "shadow", entryId: entry.id, conflict };
    }
  }
  return null;
}

function normalizeEntrySwitches(
  language: DictationLanguage,
  raw: unknown
): Record<string, boolean> {
  if (typeof raw !== "object" || raw === null) return {};
  const switches: Record<string, boolean> = {};
  for (const entry of entriesFor(language)) {
    const value = (raw as Record<string, unknown>)[entry.id];
    if (typeof value === "boolean") switches[entry.id] = value;
  }
  return switches;
}

function normalizeAliases(
  language: DictationLanguage,
  raw: unknown,
  settings: SpokenPunctuationLanguageSettings
): Record<string, string[]> {
  if (typeof raw !== "object" || raw === null) return {};
  const entries = entriesFor(language);
  const ordered = [
    ...entries.filter(isLiteralEntry),
    ...entries.filter((entry) => !isLiteralEntry(entry)),
  ];
  const aliases: Record<string, string[]> = {};
  for (const entry of ordered) {
    const value = (raw as Record<string, unknown>)[entry.id];
    if (!Array.isArray(value)) continue;
    for (const phrase of value) {
      if (typeof phrase !== "string") continue;
      const trimmed = phrase.trim();
      if (trimmed === "") continue;
      const kept = aliases[entry.id] ?? [];
      if (kept.includes(trimmed)) continue;
      const refusal = findAliasRefusal({
        language,
        entryId: entry.id,
        alias: trimmed,
        settings: { ...settings, aliases },
      });
      if (refusal) continue;
      aliases[entry.id] = [...kept, trimmed];
    }
  }
  return aliases;
}

export function normalizeSpokenPunctuationSettings(raw: unknown): SpokenPunctuationSettings {
  const settings = defaultSpokenPunctuationSettings();
  if (typeof raw !== "object" || raw === null) return settings;
  const source = raw as Record<string, unknown>;
  for (const language of DICTATION_LANGUAGES) {
    const value = source[language];
    if (typeof value !== "object" || value === null) continue;
    const languageValue = value as Record<string, unknown>;
    if (typeof languageValue.enabled === "boolean")
      settings[language].enabled = languageValue.enabled;
    settings[language].entries = normalizeEntrySwitches(language, languageValue.entries);
    settings[language].aliases = normalizeAliases(
      language,
      languageValue.aliases,
      settings[language]
    );
  }
  return settings;
}
