import {
  INITIAL_INTERPRETER_STATE,
  buildPhraseTable,
  interpret,
  type InterpretResult,
  type PhraseTable,
  type TokenTrieNode,
} from "@/features/dictation/interpreter";
import { heardPhrase, phraseWords } from "@/features/dictation/normalize";
import { entriesFor, type SpokenPunctuationEntry } from "@/features/dictation/spoken-punctuation";
import type { DictationLanguage, ModelSpec } from "@/features/dictation/types";
import { normalizeVocabularySettings, type VocabularyEntry } from "@/features/dictation/vocabulary";
import {
  VOICE_VOCABULARY,
  heardForms,
  rewriteHeard,
  voiceCommandPhrases,
  voiceThatPhrases,
} from "@/features/dictation/voice-commands";
import { COMMAND_IDS, COMMANDS, type CommandDef, type CommandId } from "@/lib/shortcut-registry";
import { phraseItems, type PhraseItem } from "@/test/support/dictation-phrase-set";

export const SHIP_BAR_HIT_RATE = 0.8;

export const SHIP_BAR_LANGUAGES: readonly DictationLanguage[] = ["es"];

const NUMBER_WORDS: Record<DictationLanguage, Record<string, string>> = {
  en: { "1": "one", "2": "two", "3": "three" },
  es: { "1": "uno", "2": "dos", "3": "tres" },
};

export function spokenWords(text: string, language: DictationLanguage): string[] {
  return phraseWords(text).map((word) => NUMBER_WORDS[language][word] ?? word);
}

function spokenKey(text: string, language: DictationLanguage): string {
  return spokenWords(text, language).join(" ");
}

export interface VoiceUnits {
  id: CommandId;
  verbs: string[];
  targets: string[];
}

export function voiceUnits(language: DictationLanguage): VoiceUnits[] {
  const vocabulary = VOICE_VOCABULARY[language];
  const units: VoiceUnits[] = [];
  for (const id of COMMAND_IDS) {
    const voice = (COMMANDS[id] as CommandDef).voice;
    const verbs = voice?.verbs;
    if (!verbs) continue;
    const verbPhrases = [...new Set(verbs.flatMap((cls) => vocabulary.verbs[cls].phrases))];
    units.push({ id, verbs: verbPhrases, targets: [...(voice?.targets?.[language] ?? [])] });
  }
  return units;
}

export interface VoiceSplit {
  id: CommandId;
  verb: string;
  target: string;
}

export function splitVoicePhrase(
  phrase: string,
  language: DictationLanguage,
  id?: CommandId
): VoiceSplit | null {
  const words = spokenKey(phrase, language);
  for (const unit of voiceUnits(language)) {
    if (id && unit.id !== id) continue;
    for (const verb of unit.verbs) {
      for (const target of unit.targets) {
        const spokenTarget = spokenKey(target, language);
        if (words === `${spokenKey(verb, language)} ${spokenTarget}`) {
          return { id: unit.id, verb, target: spokenTarget };
        }
      }
    }
  }
  return null;
}

export type DefaultPhrase =
  | { kind: "voice"; language: DictationLanguage; phrase: string; split: VoiceSplit }
  | { kind: "voice_that"; language: DictationLanguage; phrase: string; id: CommandId }
  | {
      kind: "punctuation";
      language: DictationLanguage;
      phrase: string;
      entry: SpokenPunctuationEntry;
    };

export function defaultPhrases(language: DictationLanguage): DefaultPhrase[] {
  const rows: DefaultPhrase[] = [];
  const seen = new Set<string>();
  for (const { id, phrase } of voiceCommandPhrases(language)) {
    const split = splitVoicePhrase(phrase, language, id);
    if (!split) continue;
    const key = `${id}|${spokenKey(phrase, language)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ kind: "voice", language, phrase: `${split.verb} ${split.target}`, split });
  }
  for (const { id, phrase } of voiceThatPhrases(language)) {
    const key = `${id}|${spokenKey(phrase, language)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ kind: "voice_that", language, phrase, id });
  }
  for (const entry of entriesFor(language)) {
    for (const phrase of entry.phrases) rows.push({ kind: "punctuation", language, phrase, entry });
  }
  return rows;
}

export function defaultTable(
  language: DictationLanguage,
  capabilities: ModelSpec["capabilities"]
): PhraseTable {
  return buildPhraseTable(language, { capabilities });
}

function addToTrie(root: TokenTrieNode, phrase: string, entry: SpokenPunctuationEntry) {
  let node = root;
  for (const word of phraseWords(phrase)) {
    let child = node.children.get(word);
    if (!child) {
      child = { children: new Map() };
      node.children.set(word, child);
    }
    node = child;
  }
  node.match = entry;
}

export function isolatedTable(
  language: DictationLanguage,
  entry: SpokenPunctuationEntry,
  phrase: string
): PhraseTable {
  const base = buildPhraseTable(language, {
    settings: { enabled: false, entries: {}, aliases: {} },
  });
  const trie: TokenTrieNode = { children: new Map() };
  const scratch = new Set<string>();
  if (entry.actions.some((action) => action.kind === "scratch")) {
    scratch.add(phraseWords(phrase).join(" "));
  } else {
    if (entry.actions.some((action) => action.kind === "literal")) {
      for (const other of entriesFor(language)) {
        if (other.actions.some((action) => action.kind === "scratch")) continue;
        for (const otherPhrase of other.phrases) addToTrie(trie, otherPhrase, other);
      }
    }
    addToTrie(trie, phrase, entry);
    const key = phraseWords(phrase).join(" ");
    for (const [heard, meant] of Object.entries(entry.heard ?? {})) {
      if (phraseWords(meant).join(" ") === key) addToTrie(trie, heard, entry);
    }
  }
  return { ...base, trie, scratch };
}

function interpretLines(
  lines: readonly string[],
  table: PhraseTable,
  capabilities: ModelSpec["capabilities"]
): { results: InterpretResult[]; text: string } {
  const results: InterpretResult[] = [];
  let before = "";
  let state = INITIAL_INTERPRETER_STATE;
  for (const line of lines) {
    const result = interpret({ line, before: before.slice(-256), capabilities, table, state });
    results.push(result);
    state = result.state;
    if (result.result.kind !== "edits") continue;
    for (const edit of result.result.edits) {
      if (edit.kind === "text")
        before += before && !/\s$/u.test(before) ? ` ${edit.text}` : edit.text;
      else if (edit.kind !== "opener") before += "\n";
    }
  }
  return { results, text: before };
}

function runLines(
  lines: readonly string[],
  table: PhraseTable,
  capabilities: ModelSpec["capabilities"]
): InterpretResult[] {
  return interpretLines(lines, table, capabilities).results;
}

export function typedText(
  lines: readonly string[],
  table: PhraseTable,
  capabilities: ModelSpec["capabilities"]
): string {
  return interpretLines(lines, table, capabilities).text;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function namesHeard(text: string, names: readonly string[]): string[] {
  const composed = text.normalize("NFC");
  return names.filter((name) => {
    const words = name.normalize("NFC").split(/\s+/u).map(escapeRegExp).join("\\s+");
    return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words}(?![\\p{L}\\p{M}\\p{N}])`, "u").test(
      composed
    );
  });
}

function acted(result: InterpretResult): boolean {
  return result.result.kind !== "edits" || result.spokenPunctuationCount > 0;
}

export function phraseCount(
  lines: readonly string[],
  language: DictationLanguage,
  entry: SpokenPunctuationEntry,
  phrase: string,
  capabilities: ModelSpec["capabilities"]
): number {
  const table = isolatedTable(language, entry, phrase);
  let count = 0;
  for (const result of runLines(lines, table, capabilities)) {
    if (result.result.kind === "scratch") count += 1;
    else count += result.spokenPunctuationCount;
  }
  return count;
}

export function proseTriggers(
  lines: readonly string[],
  language: DictationLanguage,
  capabilities: ModelSpec["capabilities"]
): boolean {
  return runLines(lines, defaultTable(language, capabilities), capabilities).some(acted);
}

function spokenLines(finals: readonly string[]): string[] {
  return finals.filter((line) => phraseWords(line).length > 0);
}

export function voiceClipHit(
  finals: readonly string[],
  item: PhraseItem,
  capabilities: ModelSpec["capabilities"]
): boolean {
  const table = defaultTable(item.language, capabilities);
  const [expected] = runLines([item.say], table, capabilities);
  const lines = spokenLines(finals);
  if (lines.length !== 1 || expected.result.kind !== "voice_command") return false;
  const [got] = runLines(lines, table, capabilities);
  return (
    got.result.kind === "voice_command" &&
    got.result.id === expected.result.id &&
    got.result.polarity === expected.result.polarity &&
    Boolean(got.result.that) === Boolean(expected.result.that)
  );
}

export function appClipHit(
  finals: readonly string[],
  item: PhraseItem,
  capabilities: ModelSpec["capabilities"]
): boolean {
  const table = defaultTable(item.language, capabilities);
  const [expected] = runLines([item.say], table, capabilities);
  if (
    expected.result.kind !== "voice_command" &&
    expected.result.kind !== "click" &&
    expected.result.kind !== "click_number"
  ) {
    return false;
  }
  const lines = spokenLines(finals);
  if (lines.length !== 1) return false;
  const [got] = runLines(lines, table, capabilities);
  if (got.result.kind !== expected.result.kind) return false;
  if (expected.result.kind === "voice_command" && got.result.kind === "voice_command") {
    return got.result.id === expected.result.id;
  }
  if (expected.result.kind === "click" && got.result.kind === "click") {
    return got.result.name === expected.result.name;
  }
  if (expected.result.kind === "click_number" && got.result.kind === "click_number") {
    return got.result.n === expected.result.n;
  }
  return false;
}

export function appExpectedLabel(
  item: PhraseItem,
  capabilities: ModelSpec["capabilities"]
): string {
  const table = defaultTable(item.language, capabilities);
  const [expected] = runLines([item.say], table, capabilities);
  const result = expected.result;
  if (result.kind === "voice_command") return `voice_command:${result.id}`;
  if (result.kind === "click") return `click:${result.name}`;
  if (result.kind === "click_number") return `click_number:${result.n}`;
  return result.kind;
}

const OPTIONAL_KINDS: ReadonlySet<PhraseItem["kind"]> = new Set(["app", "names", "alone"]);

export interface Clip {
  itemId: string;
  finals: string[];
}

export interface Evidence {
  itemId: string;
  heard: string;
  hit: boolean;
}

export interface PhraseScore {
  row: DefaultPhrase;
  source: "recorded" | "inferred";
  rate: number;
  evidence: Evidence[];
}

export interface ProseScore {
  item: PhraseItem;
  takes: number;
  triggered: number;
  firesOnText: boolean;
  heard: string[];
}

export interface AppScore {
  item: PhraseItem;
  expected: string;
  takes: number;
  hits: number;
  rate: number;
  heard: string[];
}

export interface NameScore {
  item: PhraseItem;
  takes: number;
  names: { name: string; hits: number }[];
  hits: number;
  slots: number;
  triggered: number;
  typed: string[];
}

export interface ModelScore {
  language: DictationLanguage;
  phrases: PhraseScore[];
  prose: ProseScore[];
  app: AppScore[];
  names: NameScore[];
  nameHitRate: number | null;
  hitRate: number;
  voiceRate: number;
  punctuationRate: number;
  proseTriggers: number;
  misheardProseTriggers: number;
  missingItems: string[];
}

class UnitTally {
  heard = 0;
  takes = 0;

  add(heard: boolean) {
    this.takes += 1;
    if (heard) this.heard += 1;
  }

  get rate(): number {
    return this.takes > 0 ? this.heard / this.takes : 0;
  }
}

function tallyOf<Key>(map: Map<Key, UnitTally>, key: Key): UnitTally {
  let tally = map.get(key);
  if (!tally) {
    tally = new UnitTally();
    map.set(key, tally);
  }
  return tally;
}

function startsWithWords(words: readonly string[], prefix: readonly string[]): boolean {
  return prefix.length <= words.length && prefix.every((word, k) => words[k] === word);
}

function endsWithWords(words: readonly string[], suffix: readonly string[]): boolean {
  const offset = words.length - suffix.length;
  return offset >= 0 && suffix.every((word, k) => words[offset + k] === word);
}

function occurrences(words: readonly string[], needle: readonly string[]): number {
  let count = 0;
  for (let i = 0; i + needle.length <= words.length; i += 1) {
    if (startsWithWords(words.slice(i), needle)) count += 1;
  }
  return count;
}

function mean(rates: readonly number[]): number {
  return rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : 0;
}

type ClipsByItem = ReadonlyMap<string, readonly Clip[]>;

interface ScoreContext {
  language: DictationLanguage;
  capabilities: ModelSpec["capabilities"];
  script: readonly PhraseItem[];
  clips: ClipsByItem;
}

function scoreVoice(context: ScoreContext, rows: readonly DefaultPhrase[]): PhraseScore[] {
  const { language, capabilities, script, clips } = context;
  const heard = heardForms(language);
  const thatSpoken = new Set(
    voiceThatPhrases(language).map(({ phrase }) => spokenKey(phrase, language))
  );
  const recorded = new Map<string, Evidence[]>();
  const verbs = new Map<string, UnitTally>();
  const targets = new Map<CommandId, Map<string, UnitTally>>();
  for (const item of script.filter((entry) => entry.kind === "voice")) {
    if (thatSpoken.has(spokenKey(item.say, language))) continue;
    const split = splitVoicePhrase(item.say, language);
    if (!split) throw new Error(`script line "${item.say}" is not a default phrase`);
    const ownTargets = targets.get(split.id) ?? new Map<string, UnitTally>();
    targets.set(split.id, ownTargets);
    for (const clip of clips.get(item.id) ?? []) {
      const hit = voiceClipHit(clip.finals, item, capabilities);
      const lines = spokenLines(clip.finals);
      const words = lines.length === 1 ? rewriteHeard(heard, spokenWords(lines[0], language)) : [];
      tallyOf(verbs, split.verb).add(
        hit || startsWithWords(words, spokenWords(split.verb, language))
      );
      tallyOf(ownTargets, split.target).add(hit || endsWithWords(words, split.target.split(" ")));
      const key = `${split.id} ${split.verb} ${split.target}`;
      recorded.set(key, [
        ...(recorded.get(key) ?? []),
        { itemId: item.id, heard: clip.finals.join(" / "), hit },
      ]);
    }
  }

  return rows.flatMap((row): PhraseScore[] => {
    if (row.kind !== "voice") return [];
    const evidence = recorded.get(`${row.split.id} ${row.phrase}`);
    if (evidence) {
      return [
        { row, source: "recorded", rate: mean(evidence.map((e) => (e.hit ? 1 : 0))), evidence },
      ];
    }
    const verb = verbs.get(row.split.verb)?.rate ?? 0;
    const target = targets.get(row.split.id)?.get(row.split.target)?.rate ?? 0;
    return [{ row, source: "inferred", rate: verb * target, evidence: [] }];
  });
}

function scoreVoiceThat(context: ScoreContext, rows: readonly DefaultPhrase[]): PhraseScore[] {
  const { capabilities, script, clips } = context;
  const out: PhraseScore[] = [];
  for (const row of rows) {
    if (row.kind !== "voice_that") continue;
    const key = spokenKey(row.phrase, row.language);
    const evidence: Evidence[] = [];
    for (const item of script.filter((entry) => entry.kind === "voice")) {
      if (spokenKey(item.say, row.language) !== key) continue;
      for (const clip of clips.get(item.id) ?? []) {
        evidence.push({
          itemId: item.id,
          heard: clip.finals.join(" / "),
          hit: voiceClipHit(clip.finals, item, capabilities),
        });
      }
    }
    if (evidence.length === 0) continue;
    out.push({
      row,
      source: "recorded",
      rate: mean(evidence.map((take) => (take.hit ? 1 : 0))),
      evidence,
    });
  }
  return out;
}

function scorePunctuation(context: ScoreContext, rows: readonly DefaultPhrase[]): PhraseScore[] {
  const { language, capabilities, script, clips } = context;
  const carriers = script.filter((item) => item.kind === "punctuation");
  return rows.flatMap((row): PhraseScore[] => {
    if (row.kind !== "punctuation") return [];
    const needle = phraseWords(row.phrase);
    const evidence: Evidence[] = [];
    for (const item of carriers) {
      if (occurrences(phraseWords(item.say), needle) === 0) continue;
      const expected = phraseCount([item.say], language, row.entry, row.phrase, capabilities);
      if (expected === 0) continue;
      for (const clip of clips.get(item.id) ?? []) {
        const got = phraseCount(clip.finals, language, row.entry, row.phrase, capabilities);
        evidence.push({ itemId: item.id, heard: clip.finals.join(" / "), hit: got === expected });
      }
    }
    return [
      { row, source: "recorded", rate: mean(evidence.map((e) => (e.hit ? 1 : 0))), evidence },
    ];
  });
}

function scoreProse(context: ScoreContext): ProseScore[] {
  const { language, capabilities, script, clips } = context;
  return script
    .filter((item) => item.kind === "prose")
    .map((item) => {
      const own = clips.get(item.id) ?? [];
      return {
        item,
        takes: own.length,
        triggered: own.filter((clip) => proseTriggers(clip.finals, language, capabilities)).length,
        firesOnText: proseTriggers([item.say], language, capabilities),
        heard: own.map((clip) => clip.finals.join(" / ")),
      };
    });
}

function scoreApp(context: ScoreContext): AppScore[] {
  const { capabilities, script, clips } = context;
  return script
    .filter((item) => item.kind === "app")
    .map((item) => {
      const own = clips.get(item.id) ?? [];
      const hits = own.filter((clip) => appClipHit(clip.finals, item, capabilities)).length;
      return {
        item,
        expected: appExpectedLabel(item, capabilities),
        takes: own.length,
        hits,
        rate: own.length > 0 ? hits / own.length : 0,
        heard: own.map((clip) => clip.finals.join(" / ")),
      };
    });
}

export function phraseRecordingVocabulary(
  language: DictationLanguage,
  clips: readonly Clip[]
): VocabularyEntry[] {
  const firstTake = new Map<string, Clip>();
  for (const clip of clips) if (!firstTake.has(clip.itemId)) firstTake.set(clip.itemId, clip);
  const entries: VocabularyEntry[] = [];
  for (const item of phraseItems(language).filter((entry) => entry.kind === "alone")) {
    const clip = firstTake.get(item.id);
    const heard = clip?.finals
      .map((line) => heardPhrase(line, language))
      .find((line) => line !== "");
    if (heard) entries.push({ heard, written: item.say });
  }
  return normalizeVocabularySettings({ [language]: entries })[language];
}

function scoreNames(context: ScoreContext, vocabulary: readonly VocabularyEntry[]): NameScore[] {
  const { language, capabilities, script, clips } = context;
  const table = buildPhraseTable(language, { capabilities, vocabulary });
  return script
    .filter((item) => item.kind === "names")
    .map((item) => {
      const own = clips.get(item.id) ?? [];
      const takes = own.map((clip) =>
        interpretLines(spokenLines(clip.finals), table, capabilities)
      );
      const names = item.names ?? [];
      const heard = takes.map((take) => namesHeard(take.text, names));
      return {
        item,
        takes: own.length,
        names: names.map((name) => ({
          name,
          hits: heard.filter((found) => found.includes(name)).length,
        })),
        hits: heard.reduce((sum, found) => sum + found.length, 0),
        slots: own.length * names.length,
        triggered: takes.filter((take) => take.results.some(acted)).length,
        typed: takes.map((take) => take.text),
      };
    });
}

export function scoreModel(input: {
  language: DictationLanguage;
  capabilities: ModelSpec["capabilities"];
  clips: readonly Clip[];
  vocabulary?: readonly VocabularyEntry[];
}): ModelScore {
  const { language, capabilities } = input;
  const script = phraseItems(language);
  const clips = new Map<string, Clip[]>();
  for (const clip of input.clips) clips.set(clip.itemId, [...(clips.get(clip.itemId) ?? []), clip]);
  const context: ScoreContext = { language, capabilities, script, clips };

  const rows = defaultPhrases(language);
  const scored = [
    ...scoreVoice(context, rows),
    ...scoreVoiceThat(context, rows),
    ...scorePunctuation(context, rows),
  ];
  const byRow = new Map(scored.map((score) => [score.row, score]));
  const phrases = rows.flatMap((row) => {
    const score = byRow.get(row);
    return score ? [score] : [];
  });
  const prose = scoreProse(context);
  const app = scoreApp(context);
  const names = scoreNames(context, input.vocabulary ?? []);
  const nameSlots = names.reduce((sum, row) => sum + row.slots, 0);
  const nameHits = names.reduce((sum, row) => sum + row.hits, 0);
  const rateOf = (...kinds: readonly DefaultPhrase["kind"][]) =>
    mean(phrases.filter((score) => kinds.includes(score.row.kind)).map((score) => score.rate));

  return {
    language,
    phrases,
    prose,
    app,
    names,
    nameHitRate: nameSlots > 0 ? nameHits / nameSlots : null,
    hitRate: mean(phrases.map((score) => score.rate)),
    voiceRate: rateOf("voice", "voice_that"),
    punctuationRate: rateOf("punctuation"),
    proseTriggers: prose.reduce((sum, score) => sum + score.triggered, 0),
    misheardProseTriggers: prose
      .filter((score) => !score.firesOnText)
      .reduce((sum, score) => sum + score.triggered, 0),
    missingItems: script
      .filter((item) => !OPTIONAL_KINDS.has(item.kind) && !clips.has(item.id))
      .map((item) => item.id),
  };
}
