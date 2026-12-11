import { normalizePhrase, normalizeWord, phraseWords } from "@/features/dictation/normalize";
import {
  defaultSpokenPunctuationLanguageSettings,
  defaultTriggers,
  entriesFor,
  findAliasRefusal,
  type AliasRefusal,
  type SpokenPunctuationLanguageSettings,
} from "@/features/dictation/spoken-punctuation";
import type { DictationLanguage } from "@/features/dictation/types";
import {
  MIN_VOICE_PHRASE_WORDS,
  VOICE_VOCABULARY,
  buildVoiceCommandTable,
  defaultVoicePhrases,
  voiceCommandMatches,
  voiceEligibleCommands,
  voicePhrases,
  type CustomVoiceCommands,
} from "@/features/dictation/voice-commands";
import { getCommand, type CommandId } from "@/lib/shortcut-registry";
import { contextsOverlap } from "@/lib/shortcut-resolve";

export type PhraseConflict =
  | AliasRefusal
  | { kind: "tooShort" }
  | { kind: "voiceDuplicate"; phrase: string }
  | { kind: "voiceCommand"; commandId: CommandId; phrase: string }
  | { kind: "clickWord"; word: string };

export type PhraseCandidate =
  | {
      kind: "voice";
      id: CommandId;
      replacing?: string;
    }
  | { kind: "alias"; entryId: string };

export interface PhraseConflictOptions {
  language: DictationLanguage;
  phrase: string;
  candidate: PhraseCandidate;
  voice: CustomVoiceCommands;
  spokenPunctuation?: SpokenPunctuationLanguageSettings;
}

function contextsOf(id: CommandId) {
  return getCommand(id).contexts;
}

function isLiteralEntryId(language: DictationLanguage, entryId: string): boolean {
  return (
    entriesFor(language)
      .find((entry) => entry.id === entryId)
      ?.actions.some((action) => action.kind === "literal") ?? false
  );
}

function voiceConflict(
  options: PhraseConflictOptions & { candidate: { kind: "voice" } }
): PhraseConflict | null {
  const { language, phrase, candidate, voice } = options;
  const settings = options.spokenPunctuation ?? defaultSpokenPunctuationLanguageSettings();
  const normalized = normalizePhrase(phrase);
  if (normalized === "") return { kind: "empty" };
  const words = normalized.split(" ");
  if (words.length < MIN_VOICE_PHRASE_WORDS) return { kind: "tooShort" };

  for (const entry of entriesFor(language)) {
    const phrases = [...defaultTriggers(entry), ...(settings.aliases[entry.id] ?? [])].map(
      normalizePhrase
    );
    const literal = entry.actions.some((action) => action.kind === "literal");
    if (literal) {
      const word = phrases.find(
        (candidateWord) =>
          candidateWord !== "" &&
          (normalized === candidateWord || normalized.startsWith(`${candidateWord} `))
      );
      if (word) return { kind: "escape", entryId: entry.id, word };
    }
    if (phrases.includes(normalized)) return { kind: "duplicate", entryId: entry.id };
  }

  const { id, replacing } = candidate;
  const own = voicePhrases(id, language, voice).filter(
    (existing) =>
      replacing === undefined || normalizePhrase(existing) !== normalizePhrase(replacing)
  );
  const current = buildVoiceCommandTable(language, {
    ...voice,
    [id]: { ...voice[id], [language]: own },
  });
  for (const run of voiceCommandMatches(current, words)) {
    if (run.id === id) return { kind: "voiceDuplicate", phrase };
    if (contextsOverlap(contextsOf(id), contextsOf(run.id))) {
      return { kind: "voiceCommand", commandId: run.id, phrase };
    }
  }

  const alone = buildVoiceCommandTable(
    language,
    Object.fromEntries(
      voiceEligibleCommands().map((other) => [other, { [language]: other === id ? [phrase] : [] }])
    )
  );
  for (const other of voiceEligibleCommands()) {
    if (other === id || !contextsOverlap(contextsOf(id), contextsOf(other))) continue;
    for (const existing of voicePhrases(other, language, voice)) {
      const matched = voiceCommandMatches(alone, phraseWords(existing)).next();
      if (!matched.done) return { kind: "voiceCommand", commandId: other, phrase: existing };
    }
  }
  const clickWords = new Set(VOICE_VOCABULARY[language].click.map((word) => normalizeWord(word)));
  if (words.length >= 2 && clickWords.has(words[0])) {
    const ownDefaults = new Set(
      defaultVoicePhrases(id, language).map((existing) => normalizePhrase(existing))
    );
    if (!ownDefaults.has(normalized)) return { kind: "clickWord", word: words[0] };
  }
  return null;
}

function aliasConflict(
  options: PhraseConflictOptions & { candidate: { kind: "alias" } }
): PhraseConflict | null {
  const { language, phrase, candidate, voice } = options;
  const settings = options.spokenPunctuation ?? defaultSpokenPunctuationLanguageSettings();
  const refusal = findAliasRefusal({
    language,
    entryId: candidate.entryId,
    alias: phrase,
    settings,
  });
  if (refusal) return refusal;

  const words = phraseWords(phrase);
  const table = buildVoiceCommandTable(language, voice);
  for (const run of voiceCommandMatches(table, words)) {
    return { kind: "voiceCommand", commandId: run.id, phrase: phrase.trim() };
  }

  if (isLiteralEntryId(language, candidate.entryId)) {
    const normalized = normalizePhrase(phrase);
    for (const id of voiceEligibleCommands()) {
      const shadowed = voicePhrases(id, language, voice).find((existing) =>
        normalizePhrase(existing).startsWith(`${normalized} `)
      );
      if (shadowed) return { kind: "voiceCommand", commandId: id, phrase: shadowed };
    }
  }
  return null;
}

export function findPhraseConflict(options: PhraseConflictOptions): PhraseConflict | null {
  return options.candidate.kind === "voice"
    ? voiceConflict(options as PhraseConflictOptions & { candidate: { kind: "voice" } })
    : aliasConflict(options as PhraseConflictOptions & { candidate: { kind: "alias" } });
}
