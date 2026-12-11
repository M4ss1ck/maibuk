import { labelPhrase, VOICE_LABEL_EXCLUSIONS } from "@/features/dictation/label-phrases";
import { normalizeWord, phraseWords } from "@/features/dictation/normalize";
import type { DictationLanguage } from "@/features/dictation/types";
import {
  commandIds,
  commandRegistryRevision,
  getCommand,
  isPluginCommandId,
  onCommandRegistryChange,
  resolveStoredCommandId,
  type CommandId,
} from "@/lib/shortcut-registry";

export type VoicePolarity = "on" | "off";

export type VoiceVerbClass =
  | "formatOn"
  | "formatOff"
  | "block"
  | "listOn"
  | "listOff"
  | "align"
  | "undo"
  | "redo"
  | "dictation";

export interface VoiceVerbClassSpec {
  phrases: readonly string[];
  polarity: VoicePolarity | null;
}

export interface VoiceVocabulary {
  verbs: Readonly<Record<VoiceVerbClass, VoiceVerbClassSpec>>;
  fillers: readonly string[];
  demonstratives: readonly string[];
  click: readonly string[];
  heard: Readonly<Record<string, string>>;
}

export const VOICE_VOCABULARY: Readonly<Record<DictationLanguage, VoiceVocabulary>> = {
  en: {
    verbs: {
      formatOn: {
        phrases: ["make", "set", "turn on", "use", "apply"],
        polarity: "on",
      },
      formatOff: {
        phrases: ["remove", "turn off"],
        polarity: "off",
      },
      block: {
        phrases: ["make", "turn into", "change to", "apply"],
        polarity: null,
      },
      listOn: {
        phrases: ["start", "begin", "create"],
        polarity: "on",
      },
      listOff: {
        phrases: ["end", "stop"],
        polarity: "off",
      },
      align: {
        phrases: ["align", "center"],
        polarity: null,
      },
      undo: { phrases: ["undo"], polarity: null },
      redo: { phrases: ["redo"], polarity: null },
      dictation: { phrases: ["stop"], polarity: null },
    },
    fillers: ["to", "in"],
    demonstratives: ["that"],
    click: ["click"],
    heard: {
      "a femoral": "ephemeral",
      "enter key": "enter",
      "tab key": "tab",
      "the tab key": "tab",
    },
  },
  es: {
    verbs: {
      formatOn: {
        phrases: ["poner", "activar", "usar", "aplicar"],
        polarity: "on",
      },
      formatOff: {
        phrases: ["quitar", "desactivar"],
        polarity: "off",
      },
      block: {
        phrases: ["convertir en", "cambiar a", "poner"],
        polarity: null,
      },
      listOn: {
        phrases: ["empezar", "iniciar", "crear"],
        polarity: "on",
      },
      listOff: {
        phrases: ["terminar", "salir de"],
        polarity: "off",
      },
      align: {
        phrases: ["alinear", "centrar"],
        polarity: null,
      },
      undo: { phrases: ["deshacer"], polarity: null },
      redo: { phrases: ["rehacer"], polarity: null },
      dictation: { phrases: ["parar", "detener"], polarity: null },
    },
    fillers: ["la", "el", "las", "los", "en", "a", "al"],
    demonstratives: ["eso", "esto"],
    click: ["pulsar", "pulsa"],
    heard: {
      quitad: "quitar",
      desactivad: "desactivar",
      detened: "detener",
      inicial: "iniciar",
      central: "centrar",
      "una grita": "negrita",
      cursivo: "cursiva",
      "su brallado": "subrayado",
      "su rayada": "subrayada",
      tap: "tab",
    },
  },
};

export interface VoiceCommandSpec {
  verbs?: readonly VoiceVerbClass[];
  targets?: Readonly<Record<DictationLanguage, readonly string[]>>;
  phrases?: Readonly<Partial<Record<DictationLanguage, readonly string[]>>>;
}

interface VoiceVerbEntry {
  words: readonly string[];
  classes: readonly VoiceVerbClass[];
}

interface VoiceTargetEntry {
  words: readonly string[];
  id: CommandId;
}

interface VoicePinnedEntry {
  verb: readonly string[];
  target: readonly string[];
  run: VoiceCommandRun;
}

export interface VoiceCommandTable {
  language: DictationLanguage;
  verbs: readonly VoiceVerbEntry[];
  fillers: ReadonlySet<string>;
  targets: ReadonlyMap<VoiceVerbClass, readonly VoiceTargetEntry[]>;
  polarity: ReadonlyMap<VoiceVerbClass, VoicePolarity | null>;
  demonstratives: ReadonlySet<string>;
  clickWords: ReadonlySet<string>;
  exact: ReadonlyMap<string, readonly VoiceCommandRun[]>;
  pinned: readonly VoicePinnedEntry[];
  heard: readonly HeardForm[];
}

export interface HeardForm {
  from: readonly string[];
  to: readonly string[];
}

export function heardForms(language: DictationLanguage): HeardForm[] {
  return Object.entries(VOICE_VOCABULARY[language].heard)
    .map(([from, to]) => ({ from: phraseWords(from), to: phraseWords(to) }))
    .filter((form) => form.from.length > 0 && form.to.length > 0)
    .sort((a, b) => b.from.length - a.from.length);
}

export function rewriteHeard(forms: readonly HeardForm[], words: readonly string[]): string[] {
  if (forms.length === 0) return [...words];
  const out: string[] = [];
  let at = 0;
  while (at < words.length) {
    const form = forms.find(
      (candidate) =>
        at + candidate.from.length <= words.length &&
        candidate.from.every((word, offset) => words[at + offset] === word)
    );
    if (form) {
      out.push(...form.to);
      at += form.from.length;
    } else {
      out.push(words[at]);
      at += 1;
    }
  }
  return out;
}

export type CustomVoiceCommands = Partial<
  Record<CommandId, Partial<Record<DictationLanguage, readonly string[]>>>
>;

export const MIN_VOICE_PHRASE_WORDS = 2;

export const VOICE_LANGUAGES = Object.keys(VOICE_VOCABULARY) as DictationLanguage[];

export interface VoiceCommandRun {
  id: CommandId;
  polarity: VoicePolarity | null;
  that?: true;
}

export type VoiceOutcome = "ran" | "empty" | "ignored" | "refused" | "unavailable";

export function voiceEligibleCommands(): CommandId[] {
  return [...commandIds()];
}

export function isVoiceEligible(id: CommandId): boolean {
  void id;
  return true;
}

const wholeLineCache = new Map<string, string[]>();

const defaultPhrasesCache = new Map<DictationLanguage, Map<CommandId, string[]>>();

onCommandRegistryChange(() => {
  wholeLineCache.clear();
  defaultPhrasesCache.clear();
});

export function defaultWholeLinePhrases(id: CommandId, language: DictationLanguage): string[] {
  const key = `${id}:${language}`;
  const cached = wholeLineCache.get(key);
  if (cached) return [...cached];
  const voice = getCommand(id).voice;
  const explicit = voice?.phrases?.[language];
  let phrases: string[];
  if (explicit !== undefined) {
    phrases = [...explicit];
  } else if (voice?.verbs !== undefined) {
    phrases = [];
  } else if (VOICE_LABEL_EXCLUSIONS[id] !== undefined) {
    phrases = [];
  } else {
    const label = labelPhrase(id, language);
    phrases = label !== null && phraseWords(label).length >= MIN_VOICE_PHRASE_WORDS ? [label] : [];
  }
  wholeLineCache.set(key, phrases);
  return [...phrases];
}

export function isMarkCommand(id: CommandId): boolean {
  return getCommand(id).voice?.verbs?.includes("formatOn") ?? false;
}

function splitDefaultPhrase(
  id: CommandId,
  language: DictationLanguage,
  words: readonly string[]
): { verb: string[]; target: string[]; cls: VoiceVerbClass } | null {
  const voice = getCommand(id).voice;
  const verbs = voice?.verbs;
  if (!verbs) return null;
  const vocabulary = VOICE_VOCABULARY[language];
  const fillers = new Set(vocabulary.fillers.map(normalizeWord));
  for (const cls of verbs) {
    for (const verbPhrase of vocabulary.verbs[cls].phrases) {
      const verb = phraseWords(verbPhrase);
      if (verb.length === 0 || !verb.every((word, at) => words[at] === word)) continue;
      for (const targetPhrase of voice?.targets?.[language] ?? []) {
        const target = phraseWords(targetPhrase);
        const start = words.length - target.length;
        if (target.length === 0 || start < verb.length) continue;
        if (!target.every((word, offset) => words[start + offset] === word)) continue;
        if (words.slice(verb.length, start).every((word) => fillers.has(word))) {
          return { verb, target, cls };
        }
      }
    }
  }
  return null;
}

export function voicePhrasePolarity(
  id: CommandId,
  language: DictationLanguage,
  phrase: string
): VoicePolarity | null {
  const voice = getCommand(id).voice;
  const verbs = voice?.verbs;
  if (!verbs) return null;
  const vocabulary = VOICE_VOCABULARY[language];
  const polar = verbs.filter((cls) => vocabulary.verbs[cls].polarity !== null);
  if (polar.length === 0) return null;
  const words = phraseWords(phrase);
  const split = splitDefaultPhrase(id, language, words);
  if (split) return vocabulary.verbs[split.cls].polarity;
  const startsWithOff = polar.some(
    (cls) =>
      vocabulary.verbs[cls].polarity === "off" &&
      vocabulary.verbs[cls].phrases.some((verbPhrase) => {
        const verb = phraseWords(verbPhrase);
        return verb.length < words.length && verb.every((word, at) => words[at] === word);
      })
  );
  return startsWithOff ? "off" : "on";
}

export function defaultVoicePhrases(id: CommandId, language: DictationLanguage): string[] {
  let byId = defaultPhrasesCache.get(language);
  if (byId === undefined) {
    byId = new Map<CommandId, string[]>();
    const seen = new Set<string>();
    for (const { id: owner, phrase } of voiceCommandPhrases(language)) {
      const key = `${owner}\u0000${phraseWords(phrase).join(" ")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const phrases = byId.get(owner);
      if (phrases === undefined) byId.set(owner, [phrase]);
      else phrases.push(phrase);
    }
    defaultPhrasesCache.set(language, byId);
  }
  return [...(byId.get(id) ?? [])];
}

export function voicePhrases(
  id: CommandId,
  language: DictationLanguage,
  custom: CustomVoiceCommands
): string[] {
  const own = custom[id]?.[language];
  return own !== undefined ? [...own] : defaultVoicePhrases(id, language);
}

export function normalizeVoicePhraseList(raw: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const phrases: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().replace(/\s+/gu, " ");
    const words = phraseWords(trimmed);
    if (words.length < MIN_VOICE_PHRASE_WORDS) continue;
    const key = words.join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    phrases.push(trimmed);
  }
  return phrases;
}

function resolveCommandId(rawId: string): CommandId | null {
  return resolveStoredCommandId(rawId);
}

export function normalizeCustomVoiceCommands(raw: unknown): CustomVoiceCommands {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const custom: CustomVoiceCommands = {};
  for (const [rawId, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = resolveCommandId(rawId);
    if (id === null || !isVoiceEligible(id)) continue;
    if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
    const languages: Partial<Record<DictationLanguage, string[]>> = {};
    for (const language of VOICE_LANGUAGES) {
      const list = (value as Record<string, unknown>)[language];
      if (!Array.isArray(list)) continue;
      const phrases = normalizeVoicePhraseList(list);
      if (list.length === 0 || phrases.length > 0) languages[language] = phrases;
    }
    if (Object.keys(languages).length > 0) custom[id] = languages;
  }
  return custom;
}

export function buildVoiceCommandTable(
  language: DictationLanguage,
  custom: CustomVoiceCommands = {}
): VoiceCommandTable {
  const inactive = inactiveVoicePhrasesOf(language, custom);
  if (inactive.length === 0) return buildTable(language, custom, null);
  const suppression: VoicePhraseSuppression = { exact: new Map(), targets: new Map() };
  for (const binding of inactive) {
    const key = phraseWords(binding.phrase).join(" ");
    for (const candidate of candidateVoicePhrases(binding.id, language, custom)) {
      if (phraseWords(candidate.phrase).join(" ") === key) {
        suppressPhrase(suppression, binding.id, candidate);
      }
    }
  }
  return buildTable(language, custom, suppression);
}

interface VoicePhraseCandidate {
  phrase: string;
  cls?: VoiceVerbClass;
  target?: string;
}

function candidateVoicePhrases(
  id: CommandId,
  language: DictationLanguage,
  custom: CustomVoiceCommands
): VoicePhraseCandidate[] {
  const own = custom[id]?.[language];
  if (own !== undefined) return own.map((phrase) => ({ phrase }));
  const voice = getCommand(id).voice;
  const candidates: VoicePhraseCandidate[] = defaultWholeLinePhrases(id, language).map(
    (phrase) => ({
      phrase,
    })
  );
  for (const cls of voice?.verbs ?? []) {
    for (const target of voice?.targets?.[language] ?? []) {
      const verb = VOICE_VOCABULARY[language].verbs[cls].phrases[0];
      if (verb === undefined) continue;
      candidates.push({ phrase: `${verb} ${target}`, cls, target });
    }
  }
  return candidates;
}

interface VoicePhraseSuppression {
  exact: Map<CommandId, Set<string>>;
  targets: Map<CommandId, Set<string>>;
}

function suppressionSet(map: Map<CommandId, Set<string>>, id: CommandId): Set<string> {
  const existing = map.get(id);
  if (existing !== undefined) return existing;
  const created = new Set<string>();
  map.set(id, created);
  return created;
}

function suppressPhrase(
  suppression: VoicePhraseSuppression,
  id: CommandId,
  candidate: VoicePhraseCandidate
): void {
  if (candidate.cls !== undefined && candidate.target !== undefined) {
    suppressionSet(suppression.targets, id).add(
      `${candidate.cls}:${phraseWords(candidate.target).join(" ")}`
    );
    return;
  }
  suppressionSet(suppression.exact, id).add(phraseWords(candidate.phrase).join(" "));
}

function unsuppressPhrase(
  suppression: VoicePhraseSuppression,
  id: CommandId,
  candidate: VoicePhraseCandidate
): void {
  if (candidate.cls !== undefined && candidate.target !== undefined) {
    suppression.targets
      .get(id)
      ?.delete(`${candidate.cls}:${phraseWords(candidate.target).join(" ")}`);
    return;
  }
  suppression.exact.get(id)?.delete(phraseWords(candidate.phrase).join(" "));
}

export interface InactiveVoicePhrase {
  kind: "phrase";
  id: CommandId;
  language: DictationLanguage;
  phrase: string;
  withId: CommandId;
}

const inactiveVoiceCache = new WeakMap<
  CustomVoiceCommands,
  { revision: number; byLanguage: Map<DictationLanguage, InactiveVoicePhrase[]> }
>();

function inactiveByLanguage(
  custom: CustomVoiceCommands
): Map<DictationLanguage, InactiveVoicePhrase[]> {
  const revision = commandRegistryRevision();
  const cached = inactiveVoiceCache.get(custom);
  if (cached && cached.revision === revision) return cached.byLanguage;
  const byLanguage = new Map<DictationLanguage, InactiveVoicePhrase[]>();
  for (const language of VOICE_LANGUAGES) {
    byLanguage.set(language, computeInactiveVoicePhrases(language, custom));
  }
  inactiveVoiceCache.set(custom, { revision, byLanguage });
  return byLanguage;
}

function computeInactiveVoicePhrases(
  language: DictationLanguage,
  custom: CustomVoiceCommands
): InactiveVoicePhrase[] {
  const pluginIds = commandIds().filter((id) => isPluginCommandId(id));
  if (pluginIds.length === 0) return [];
  const suppression: VoicePhraseSuppression = { exact: new Map(), targets: new Map() };
  for (const id of pluginIds) {
    for (const candidate of candidateVoicePhrases(id, language, custom)) {
      suppressPhrase(suppression, id, candidate);
    }
  }
  const inactive: InactiveVoicePhrase[] = [];
  let table = buildTable(language, custom, suppression);
  for (const id of pluginIds) {
    for (const candidate of candidateVoicePhrases(id, language, custom)) {
      const words = phraseWords(candidate.phrase);
      if (words.length < MIN_VOICE_PHRASE_WORDS) continue;
      const run = matchVoiceCommand(table, words);
      if (run !== null && run.id !== id) {
        inactive.push({ kind: "phrase", id, language, phrase: candidate.phrase, withId: run.id });
        continue;
      }
      unsuppressPhrase(suppression, id, candidate);
      table = buildTable(language, custom, suppression);
    }
  }
  return inactive;
}

export function inactiveVoicePhrasesOf(
  language: DictationLanguage,
  custom: CustomVoiceCommands
): InactiveVoicePhrase[] {
  return [...(inactiveByLanguage(custom).get(language) ?? [])];
}

export function inactiveVoicePhrases(custom: CustomVoiceCommands): InactiveVoicePhrase[] {
  return VOICE_LANGUAGES.flatMap((language) => inactiveByLanguage(custom).get(language) ?? []);
}

export function isVoicePhraseActive(
  id: CommandId,
  language: DictationLanguage,
  phrase: string,
  custom: CustomVoiceCommands
): boolean {
  const key = phraseWords(phrase).join(" ");
  return !(inactiveByLanguage(custom).get(language) ?? []).some(
    (binding) => binding.id === id && phraseWords(binding.phrase).join(" ") === key
  );
}

function buildTable(
  language: DictationLanguage,
  custom: CustomVoiceCommands,
  suppression: VoicePhraseSuppression | null
): VoiceCommandTable {
  const vocabulary = VOICE_VOCABULARY[language];
  const verbsByPhrase = new Map<string, VoiceVerbClass[]>();
  for (const [cls, spec] of Object.entries(vocabulary.verbs) as [
    VoiceVerbClass,
    VoiceVerbClassSpec,
  ][]) {
    for (const phrase of spec.phrases) {
      const words = phraseWords(phrase);
      if (words.length === 0) continue;
      const key = words.join(" ");
      const classes = verbsByPhrase.get(key) ?? [];
      if (!classes.includes(cls)) classes.push(cls);
      verbsByPhrase.set(key, classes);
    }
  }

  const targets = new Map<VoiceVerbClass, VoiceTargetEntry[]>();
  const exact = new Map<string, VoiceCommandRun[]>();
  const pinned: VoicePinnedEntry[] = [];
  for (const id of commandIds()) {
    const voice = getCommand(id).voice;
    const own = custom[id]?.[language];
    if (own !== undefined) {
      for (const phrase of own) {
        const words = phraseWords(phrase);
        if (words.length < MIN_VOICE_PHRASE_WORDS) continue;
        if (suppression?.exact.get(id)?.has(words.join(" "))) continue;
        const split = splitDefaultPhrase(id, language, words);
        if (split) {
          const polarity = vocabulary.verbs[split.cls].polarity;
          pinned.push({ verb: split.verb, target: split.target, run: { id, polarity } });
          continue;
        }
        const key = words.join(" ");
        const runs = exact.get(key) ?? [];
        runs.push({ id, polarity: voicePhrasePolarity(id, language, phrase) });
        exact.set(key, runs);
      }
      continue;
    }
    for (const phrase of defaultWholeLinePhrases(id, language)) {
      const words = phraseWords(phrase);
      if (words.length < MIN_VOICE_PHRASE_WORDS) continue;
      if (suppression?.exact.get(id)?.has(words.join(" "))) continue;
      const key = words.join(" ");
      const runs = exact.get(key) ?? [];
      runs.push({ id, polarity: null });
      exact.set(key, runs);
    }
    const verbs = voice?.verbs;
    if (!verbs) continue;
    for (const phrase of voice?.targets?.[language] ?? []) {
      const words = phraseWords(phrase);
      if (words.length === 0) continue;
      for (const cls of verbs) {
        if (suppression?.targets.get(id)?.has(`${cls}:${words.join(" ")}`)) continue;
        const entries = targets.get(cls) ?? [];
        entries.push({ words, id });
        targets.set(cls, entries);
      }
    }
  }
  for (const entries of targets.values()) {
    entries.sort((a, b) => b.words.length - a.words.length);
  }

  return {
    language,
    verbs: [...verbsByPhrase].map(([key, classes]) => ({ words: key.split(" "), classes })),
    fillers: new Set(vocabulary.fillers.map(normalizeWord)),
    targets,
    polarity: new Map(
      (Object.entries(vocabulary.verbs) as [VoiceVerbClass, VoiceVerbClassSpec][]).map(
        ([cls, spec]) => [cls, spec.polarity]
      )
    ),
    exact,
    pinned,
    heard: heardForms(language),
    demonstratives: new Set(vocabulary.demonstratives.map(normalizeWord)),
    clickWords: new Set(vocabulary.click.map(normalizeWord)),
  };
}

function fillersThenTarget(
  table: VoiceCommandTable,
  words: readonly string[],
  from: number,
  target: readonly string[]
): boolean {
  const start = words.length - target.length;
  if (start < from) return false;
  for (let at = from; at < start; at += 1) if (!table.fillers.has(words[at])) return false;
  return target.every((word, offset) => words[start + offset] === word);
}

export function* voiceCommandMatches(
  table: VoiceCommandTable,
  words: readonly string[]
): Generator<VoiceCommandRun> {
  if (words.length < MIN_VOICE_PHRASE_WORDS) return;
  yield* matchesOfWords(table, words);
  const rewritten = rewriteHeard(table.heard, words);
  const changed = rewritten.join(" ") !== words.join(" ");
  if (changed) yield* matchesOfWords(table, rewritten);
  yield* thatMatches(table, words);
  if (changed) yield* thatMatches(table, rewritten);
}

function* thatMatches(
  table: VoiceCommandTable,
  words: readonly string[]
): Generator<VoiceCommandRun> {
  if (words.length < MIN_VOICE_PHRASE_WORDS) return;
  if (!table.demonstratives.has(words[words.length - 1])) return;
  const rest = words.slice(0, -1);
  for (const run of matchesOfWords(table, rest)) {
    if (isMarkCommand(run.id)) yield { ...run, that: true };
  }
  for (const entry of table.targets.get("formatOn") ?? []) {
    if (entry.words.length === rest.length && entry.words.every((word, at) => rest[at] === word)) {
      yield { id: entry.id, polarity: "on", that: true };
    }
  }
}

function* matchesOfWords(
  table: VoiceCommandTable,
  words: readonly string[]
): Generator<VoiceCommandRun> {
  if (words.length < MIN_VOICE_PHRASE_WORDS) return;

  yield* table.exact.get(words.join(" ")) ?? [];

  for (const entry of table.pinned) {
    if (entry.verb.length > words.length) continue;
    if (!entry.verb.every((word, at) => words[at] === word)) continue;
    if (fillersThenTarget(table, words, entry.verb.length, entry.target)) yield entry.run;
  }

  let verb: VoiceVerbEntry | null = null;
  for (const candidate of table.verbs) {
    if (candidate.words.length > words.length) continue;
    if (!candidate.words.every((word, at) => words[at] === word)) continue;
    if (!verb || candidate.words.length > verb.words.length) verb = candidate;
  }
  if (!verb) return;

  for (const cls of verb.classes) {
    for (const target of table.targets.get(cls) ?? []) {
      if (fillersThenTarget(table, words, verb.words.length, target.words)) {
        yield { id: target.id, polarity: table.polarity.get(cls) ?? null };
      }
    }
  }
}

export function matchVoiceCommand(
  table: VoiceCommandTable,
  words: readonly string[]
): VoiceCommandRun | null {
  for (const run of voiceCommandMatches(table, words)) return run;
  return null;
}

export interface VoiceCommandPhrase {
  id: CommandId;
  phrase: string;
}

export function voiceCommandPhrases(language: DictationLanguage): VoiceCommandPhrase[] {
  const vocabulary = VOICE_VOCABULARY[language];
  const phrases: VoiceCommandPhrase[] = [];
  for (const id of commandIds()) {
    const voice = getCommand(id).voice;
    for (const cls of voice?.verbs ?? []) {
      for (const verb of vocabulary.verbs[cls].phrases) {
        for (const target of voice?.targets?.[language] ?? []) {
          phrases.push({ id, phrase: `${verb} ${target}` });
        }
      }
    }
    for (const phrase of defaultWholeLinePhrases(id, language)) {
      phrases.push({ id, phrase });
    }
  }
  return phrases;
}

export function voiceThatPhrases(language: DictationLanguage): VoiceCommandPhrase[] {
  const vocabulary = VOICE_VOCABULARY[language];
  const phrases: VoiceCommandPhrase[] = [];
  for (const id of commandIds()) {
    if (!isMarkCommand(id)) continue;
    const voice = getCommand(id).voice;
    const verbs = voice?.verbs;
    if (!verbs) continue;
    for (const cls of verbs) {
      for (const verb of vocabulary.verbs[cls].phrases) {
        for (const target of voice?.targets?.[language] ?? []) {
          for (const dem of vocabulary.demonstratives) {
            phrases.push({ id, phrase: `${verb} ${target} ${dem}` });
          }
        }
      }
    }
    for (const target of voice?.targets?.[language] ?? []) {
      for (const dem of vocabulary.demonstratives) {
        phrases.push({ id, phrase: `${target} ${dem}` });
      }
    }
  }
  return phrases;
}
