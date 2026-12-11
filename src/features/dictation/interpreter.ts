import { normalizePhrase, tokenWords, tokenize, type Token } from "@/features/dictation/normalize";
import { MAX_NUMBER_WORDS, parseNumberWords } from "@/features/dictation/number-words";
import type { DictationEdit } from "@/features/dictation/router";
import {
  defaultTriggers,
  entriesFor,
  isEntryEnabled,
  type PhraseAction,
  type SpokenPunctuationEntry,
  type SpokenPunctuationLanguageSettings,
} from "@/features/dictation/spoken-punctuation";
import type { DictationLanguage, ModelSpec } from "@/features/dictation/types";
import {
  buildVoiceCommandTable,
  matchVoiceCommand,
  type CustomVoiceCommands,
  type VoiceCommandRun,
  type VoiceCommandTable,
} from "@/features/dictation/voice-commands";
import type { VocabularyEntry } from "@/features/dictation/vocabulary";

export interface TokenTrieNode<Match = SpokenPunctuationEntry> {
  children: Map<string, TokenTrieNode<Match>>;
  match?: Match;
}

export interface PhraseTable {
  language: DictationLanguage;
  trie: TokenTrieNode;
  vocabularyTrie: TokenTrieNode<VocabularyEntry>;
  scratch: ReadonlySet<string>;
  voice: VoiceCommandTable;
}

export interface PhraseTableOptions {
  settings?: SpokenPunctuationLanguageSettings;
  capabilities?: ModelSpec["capabilities"];
  vocabulary?: readonly VocabularyEntry[];
  voice?: CustomVoiceCommands;
}

export interface InterpreterState {
  capitalizeNext: boolean;
  noSpaceNext: boolean;
  allCaps: boolean;
}

export const INITIAL_INTERPRETER_STATE: InterpreterState = {
  capitalizeNext: false,
  noSpaceNext: false,
  allCaps: false,
};

export interface InterpretInput {
  line: string;
  before: string;
  capabilities: ModelSpec["capabilities"];
  table: PhraseTable;
  state: InterpreterState;
  verbatim?: boolean;
}

export interface InterpretResult {
  result:
    | { kind: "edits"; edits: DictationEdit[] }
    | ({ kind: "voice_command" } & VoiceCommandRun)
    | { kind: "click"; name: string }
    | { kind: "click_number"; n: number }
    | { kind: "scratch" };
  state: InterpreterState;
  spokenPunctuationCount: number;
  capsLock?: boolean;
}

function isScratchTokens(tokens: Token[], table: PhraseTable): boolean {
  if (tokens.some((token) => token.protected)) return false;
  const norm = tokenWords(tokens).join(" ");
  return norm !== "" && table.scratch.has(norm);
}

interface Match {
  start: number;
  end: number;
  entry: SpokenPunctuationEntry;
}

function addPhrase<MatchType>(root: TokenTrieNode<MatchType>, phrase: string, entry: MatchType) {
  const words = tokenize(phrase)
    .filter((token) => !token.mark)
    .map((token) => token.norm ?? "");
  if (words.length === 0) return;
  let node = root;
  for (const word of words) {
    let child = node.children.get(word);
    if (!child) {
      child = { children: new Map() };
      node.children.set(word, child);
    }
    node = child;
  }
  node.match = entry;
}

const OPENING_MARKS = new Set(["¿", "¡", "«", "“", "‘", "(", "[", "{"]);
const SENTENCE_END_MARKS = new Set([".", "?", "!"]);

function lastSentenceEndIndex(text: string): number {
  for (let idx = text.length - 1; idx >= 0; idx -= 1) {
    const ch = text[idx];
    if (ch === "\n" || SENTENCE_END_MARKS.has(ch)) return idx;
  }
  return -1;
}

const SENTENCE_START_SKIP_MARKS = new Set(["«", "“", "‘", "(", "[", "{"]);

function stepPastOpeningMarks(text: string, offset: number): number {
  let i = offset;
  while (i < text.length) {
    const ch = text[i];
    if (ch === " " || ch === "\t" || SENTENCE_START_SKIP_MARKS.has(ch)) i += 1;
    else break;
  }
  return i;
}

export function findSentenceStartOffset(text: string): number {
  return stepPastOpeningMarks(text, lastSentenceEndIndex(text) + 1);
}

function findTrieMatches<MatchType>(
  tokens: Token[],
  trie: TokenTrieNode<MatchType>
): { start: number; end: number; entry: MatchType }[] {
  const matches: { start: number; end: number; entry: MatchType }[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].mark || tokens[i].protected) {
      i += 1;
      continue;
    }
    let node: TokenTrieNode<MatchType> | undefined = trie;
    let best: { start: number; end: number; entry: MatchType } | null = null;
    let j = i;
    while (j < tokens.length && node) {
      const token = tokens[j];
      if (token.mark) {
        j += 1;
        continue;
      }
      if (token.protected) break;
      const child = node.children.get(token.norm ?? "");
      if (!child) break;
      node = child;
      if (node.match) best = { start: i, end: j, entry: node.match };
      j += 1;
    }
    if (best) {
      matches.push(best);
      i = best.end + 1;
    } else {
      i += 1;
    }
  }
  return matches;
}

export function applyVocabulary(tokens: Token[], trie: TokenTrieNode<VocabularyEntry>): Token[] {
  if (trie.children.size === 0) return tokens;
  const matches = findTrieMatches(tokens, trie);
  if (matches.length === 0) return tokens;
  const out: Token[] = [];
  let copyUntil = 0;
  for (const match of matches) {
    for (let index = copyUntil; index < match.start; index += 1) out.push(tokens[index]);
    out.push({ surface: match.entry.written, norm: null, mark: false, protected: true });
    copyUntil = match.end + 1;
  }
  for (let index = copyUntil; index < tokens.length; index += 1) out.push(tokens[index]);
  return out;
}

export function buildPhraseTable(
  language: DictationLanguage,
  options: PhraseTableOptions = {}
): PhraseTable {
  const { settings, capabilities, vocabulary, voice } = options;
  const trie: TokenTrieNode = { children: new Map() };
  const vocabularyTrie: TokenTrieNode<VocabularyEntry> = { children: new Map() };
  const scratch = new Set<string>();

  for (const entry of entriesFor(language)) {
    if (!isEntryEnabled(entry, settings, capabilities)) continue;
    const aliases = settings?.aliases[entry.id] ?? [];
    const phrases = [...defaultTriggers(entry), ...aliases];
    if (entry.actions.some((action) => action.kind === "scratch")) {
      for (const phrase of phrases) {
        const norm = normalizePhrase(phrase);
        if (norm !== "") scratch.add(norm);
      }
      continue;
    }
    for (const phrase of phrases) addPhrase(trie, phrase, entry);
  }

  for (const entry of vocabulary ?? []) {
    addPhrase(vocabularyTrie, entry.heard, entry);
  }

  return {
    language,
    trie,
    vocabularyTrie,
    scratch,
    voice: buildVoiceCommandTable(language, voice),
  };
}

function isSentenceStart(before: string): boolean {
  if (before === "") return true;
  if (before[before.length - 1] === "\n") return true;
  const trimmed = before.replace(/[ \t]+$/u, "");
  if (trimmed === "") return true;
  return SENTENCE_END_MARKS.has(trimmed[trimmed.length - 1]);
}

function openerInSentence(before: string, mark: "¿" | "¡"): boolean {
  const lastEnd = lastSentenceEndIndex(before);
  return before.indexOf(mark, lastEnd + 1) !== -1;
}

function uppercaseFirst(word: string): string {
  return word.replace(
    /^(\P{L}*)(\p{L})/u,
    (_all, prefix: string, letter: string) => prefix + letter.toUpperCase()
  );
}

function lowercaseFirst(word: string): string {
  return word.replace(
    /^(\P{L}*)(\p{L})/u,
    (_all, prefix: string, letter: string) => prefix + letter.toLowerCase()
  );
}

function endsWithOpening(text: string): boolean {
  return OPENING_MARKS.has(text[text.length - 1]);
}

export function interpret(input: InterpretInput): InterpretResult {
  const { line, before, capabilities, table, state, verbatim } = input;
  const rawTokens = tokenize(line);
  if (rawTokens.length === 0) {
    return { result: { kind: "edits", edits: [] }, state, spokenPunctuationCount: 0 };
  }

  const tokens = verbatim ? rawTokens : applyVocabulary(rawTokens, table.vocabularyTrie);

  if (tokens.every((token) => !token.protected)) {
    const command = matchVoiceCommand(table.voice, tokenWords(tokens));
    if (command) {
      return {
        result: {
          kind: "voice_command",
          id: command.id,
          polarity: command.polarity,
          ...(command.that ? { that: true as const } : {}),
        },
        state,
        spokenPunctuationCount: 0,
      };
    }
    const words = tokenWords(tokens);
    if (words.length >= 2 && table.voice.clickWords.has(words[0])) {
      const rest = words.slice(1);
      const parsed = parseNumberWords(rest, table.language);
      if (parsed && parsed.length === rest.length && parsed.value >= 1) {
        return {
          result: { kind: "click_number", n: parsed.value },
          state,
          spokenPunctuationCount: 0,
        };
      }
      if (rest.length === 1 && /^\p{Nd}+$/u.test(rest[0])) {
        const n = Number.parseInt(rest[0], 10);
        if (Number.isSafeInteger(n) && n >= 1) {
          return { result: { kind: "click_number", n }, state, spokenPunctuationCount: 0 };
        }
      }
      return { result: { kind: "click", name: rest.join(" ") }, state, spokenPunctuationCount: 0 };
    }
  }

  if (isScratchTokens(tokens, table)) {
    return {
      result: { kind: "scratch" },
      state: { ...state, capitalizeNext: false, noSpaceNext: false },
      spokenPunctuationCount: 0,
    };
  }

  if (verbatim) {
    const trimmed = line.trim();
    return {
      result: { kind: "edits", edits: trimmed === "" ? [] : [{ kind: "text", text: trimmed }] },
      state,
      spokenPunctuationCount: 0,
    };
  }

  const modelInsertsMarks = capabilities.punctuation;
  const spanish = table.language === "es";
  const edits: DictationEdit[] = [];
  let spokenPunctuationCount = 0;
  let current = "";
  let capitalize = state.capitalizeNext || isSentenceStart(before);
  let firstWord = true;
  let hasQuestionOpener = openerInSentence(before, "¿");
  let hasExclamationOpener = openerInSentence(before, "¡");
  let capNext = false;
  let literalNext = false;
  let allCaps = state.allCaps;
  let capsSeen = false;

  const flush = () => {
    if (current !== "") {
      edits.push({ kind: "text", text: current });
      current = "";
    }
  };

  const resetSentence = () => {
    hasQuestionOpener = false;
    hasExclamationOpener = false;
  };

  const ensureOpener = (mark: "¿" | "¡") => {
    const has = mark === "¿" ? hasQuestionOpener : hasExclamationOpener;
    if (!spanish || has) return;
    flush();
    edits.push({ kind: "opener", mark });
    if (mark === "¿") hasQuestionOpener = true;
    else hasExclamationOpener = true;
  };

  const appendWord = (surface: string, forceCap = false) => {
    let word = surface;
    if (forceCap || capitalize) {
      word = uppercaseFirst(word);
      capitalize = false;
    } else if (firstWord) {
      word = lowercaseFirst(word);
    }
    if (allCaps) word = word.toLocaleUpperCase(table.language);
    firstWord = false;
    if (current !== "" && !endsWithOpening(current) && !/\s$/u.test(current)) current += " ";
    current += word;
  };

  const appendProtected = (surface: string) => {
    if (current !== "" && !endsWithOpening(current) && !/\s$/u.test(current)) current += " ";
    current += surface;
    firstWord = false;
    capitalize = false;
    capNext = false;
    literalNext = false;
  };

  const appendMark = (mark: string) => {
    if (mark === "¿") hasQuestionOpener = true;
    else if (mark === "¡") hasExclamationOpener = true;
    else if (mark === "?" && spanish && !modelInsertsMarks) ensureOpener("¿");
    else if (mark === "!" && spanish && !modelInsertsMarks) ensureOpener("¡");
    if (OPENING_MARKS.has(mark) && current !== "" && !/\s$/u.test(current)) current += " ";
    current += mark;
    if (SENTENCE_END_MARKS.has(mark)) {
      capitalize = true;
      resetSentence();
    }
  };

  const emitActions = (actions: readonly PhraseAction[]) => {
    for (const action of actions) {
      if (action.kind === "mark") {
        appendMark(action.mark);
      } else if (action.kind === "paragraph") {
        flush();
        edits.push({ kind: "paragraph" });
        capitalize = true;
        resetSentence();
      } else if (action.kind === "line_break") {
        flush();
        edits.push({ kind: "line_break" });
        capitalize = true;
      } else if (action.kind === "list_item") {
        flush();
        edits.push({ kind: "list_item" });
        capitalize = true;
        resetSentence();
      } else if (action.kind === "cap") {
        capNext = true;
      } else if (action.kind === "caps_on") {
        allCaps = true;
        capsSeen = true;
      } else if (action.kind === "caps_off") {
        allCaps = false;
        capsSeen = true;
      } else if (action.kind === "literal") {
        literalNext = true;
      }
    }
  };

  const allMatches = findTrieMatches(tokens, table.trie);
  const allByStart = new Map<number, Match>();
  for (const match of allMatches) allByStart.set(match.start, match);

  const immediateNextWord = (from: number): number | null => {
    let j = from;
    while (j < tokens.length) {
      if (tokens[j].mark) {
        j += 1;
        continue;
      }
      return j;
    }
    return null;
  };

  const numberRunAt = (from: number): { text: string; end: number } | null => {
    const first = tokens[from];
    if (first.protected) return null;
    if (/^\p{Nd}+$/u.test(first.surface)) return { text: first.surface, end: from };
    const words: string[] = [];
    const at: number[] = [];
    let j = from;
    while (j < tokens.length && words.length < MAX_NUMBER_WORDS) {
      const token = tokens[j];
      if (token.protected || token.mark) break;
      words.push(token.norm ?? "");
      at.push(j);
      const next = tokens[j + 1];
      const after = tokens[j + 2];
      j += next?.surface === "-" && after && !after.mark ? 2 : 1;
    }
    const parsed = parseNumberWords(words, table.language);
    return parsed ? { text: String(parsed.value), end: at[parsed.length - 1] } : null;
  };
  const numerals = new Map<number, { text: string; end: number }>();

  const matches: Match[] = [];
  for (const match of allMatches) {
    const isCap = match.entry.actions.some((action) => action.kind === "cap");
    const isLiteral = match.entry.actions.some((action) => action.kind === "literal");
    const isNumeral = match.entry.actions.some((action) => action.kind === "numeral");
    if (isNumeral) {
      const target = immediateNextWord(match.end + 1);
      const run = target === null ? null : numberRunAt(target);
      if (run) {
        numerals.set(match.start, run);
        matches.push(match);
      }
      continue;
    }
    if (!isCap && !isLiteral) {
      matches.push(match);
      continue;
    }
    const target = immediateNextWord(match.end + 1);
    if (target === null) continue;
    if (isCap) {
      matches.push(match);
      continue;
    }
    if (allByStart.has(target)) matches.push(match);
  }

  const byStart = new Map<number, Match>();
  const skip = new Set<number>();
  const drop = new Set<number>();
  for (const match of matches) {
    byStart.set(match.start, match);
    for (let k = match.start; k <= match.end; k += 1) skip.add(k);
    if (match.entry.actions.some((action) => action.kind === "mark")) {
      let beforeMark = match.start - 1;
      while (
        beforeMark >= 0 &&
        tokens[beforeMark].mark &&
        !OPENING_MARKS.has(tokens[beforeMark].surface)
      ) {
        drop.add(beforeMark);
        beforeMark -= 1;
      }
    }
    let afterMark = match.end + 1;
    while (
      afterMark < tokens.length &&
      tokens[afterMark].mark &&
      !OPENING_MARKS.has(tokens[afterMark].surface)
    ) {
      drop.add(afterMark);
      afterMark += 1;
    }
  }

  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].protected) {
      appendProtected(tokens[i].surface);
      i += 1;
      continue;
    }
    if ((capNext || literalNext) && !tokens[i].mark) {
      const overriding = byStart.get(i);
      if (overriding) {
        for (let k = overriding.start + 1; k <= overriding.end; k += 1) skip.delete(k);
        byStart.delete(i);
      }
      const forceCap = capNext;
      capNext = false;
      literalNext = false;
      appendWord(tokens[i].surface, forceCap);
      i += 1;
      continue;
    }
    if ((capNext || literalNext) && (tokens[i].mark || skip.has(i) || drop.has(i))) {
      i += 1;
      continue;
    }
    const match = byStart.get(i);
    if (match) {
      emitActions(match.entry.actions);
      spokenPunctuationCount += 1;
      i = match.end + 1;
      const numeral = numerals.get(match.start);
      if (numeral) {
        for (let k = i; k <= numeral.end; k += 1) {
          const inside = byStart.get(k);
          if (!inside) continue;
          byStart.delete(k);
          for (let t = numeral.end + 1; t <= inside.end; t += 1) skip.delete(t);
        }
        appendWord(numeral.text);
        i = numeral.end + 1;
      }
      continue;
    }
    if (skip.has(i) || drop.has(i)) {
      i += 1;
      continue;
    }
    const token = tokens[i];
    if (token.mark) appendMark(token.surface);
    else appendWord(token.surface);
    i += 1;
  }
  flush();

  return {
    result: { kind: "edits", edits },
    state: { capitalizeNext: capitalize, noSpaceNext: state.noSpaceNext, allCaps },
    spokenPunctuationCount,
    ...(capsSeen ? { capsLock: allCaps } : {}),
  };
}
