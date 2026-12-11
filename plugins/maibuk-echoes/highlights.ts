import { type Echo, type EchoKind, type EchoOccurrence } from "./find-echoes";
import { type EchoKey, format, translate } from "./i18n";
import { type EchoPaletteId, echoColor } from "./colors";
import { type Token, tokenize } from "./language";

export type PluginEchoHighlightKind = "repetition" | "info" | "warning";

export const ECHO_HIGHLIGHT_KINDS: readonly PluginEchoHighlightKind[] = [
  "repetition",
  "info",
  "warning",
];

export const ECHO_HIGHLIGHT_KIND: Readonly<Record<EchoKind, PluginEchoHighlightKind>> = {
  nearby: "repetition",
  overused: "info",
  phrase: "warning",
};

export const ECHO_PAINT_LIMIT = 2000;

export interface EchoHighlightRange {
  from: number;
  to: number;
  label: string;
  color?: string;
}

export interface EchoHighlightOptions {
  colors?: boolean;
  palette?: EchoPaletteId;
}

export type EchoHighlightSets = Readonly<
  Record<PluginEchoHighlightKind, readonly EchoHighlightRange[]>
>;

export interface EchoLabelSpec {
  key: EchoKey;
  word: string;
  count: number;
}

export interface EchoNavigationEntry {
  from: number;
  to: number;
  kind: PluginEchoHighlightKind;
  match: string;
  label: EchoLabelSpec;
}

export type EchoTranslate = (
  key: EchoKey,
  values?: Readonly<Record<string, string | number>>
) => string;

export function createEchoTranslator(language: string): EchoTranslate {
  return (key, values) => {
    const count = typeof values?.count === "number" ? values.count : undefined;
    const template = translate(language, key, count);
    return values === undefined ? template : format(template, values);
  };
}

export function echoLabel(spec: EchoLabelSpec, t: EchoTranslate): string {
  return t(spec.key, { word: spec.word, count: spec.count });
}

const NEARBY_EARLIER: EchoKey = "echo.label.nearbyEarlier";
const NEARBY_LATER: EchoKey = "echo.label.nearbyLater";
const OVERUSED: EchoKey = "echo.label.overused";
const PHRASE: EchoKey = "echo.label.phrase";

export const ECHO_HIGHLIGHTS_OFF_KEY: EchoKey = "echo.highlightsOff";
export const ECHO_NO_ECHOES_KEY: EchoKey = "echo.none";

const ANNOUNCEMENT: EchoKey = "echo.announcement";

export function echoHighlightsOff(t: EchoTranslate): string {
  return t(ECHO_HIGHLIGHTS_OFF_KEY);
}

export function echoNoEchoes(t: EchoTranslate): string {
  return t(ECHO_NO_ECHOES_KEY);
}

function chapterTextOf(text: string | readonly string[], chapter: number): string {
  return typeof text === "string" ? (chapter === 0 ? text : "") : (text[chapter] ?? "");
}

function tokenIndexByFrom(tokens: readonly Token[]): Map<number, number> {
  const indexes = new Map<number, number>();
  for (let index = 0; index < tokens.length; index++) indexes.set(tokens[index].from, index);
  return indexes;
}

function surface(text: string | readonly string[], occurrence: EchoOccurrence): string {
  const chapterText = chapterTextOf(text, occurrence.chapter);
  return chapterText.slice(occurrence.from, occurrence.to);
}

export function buildEchoList(
  echoes: readonly Echo[],
  enabledKinds: readonly EchoKind[],
  text: string | readonly string[],
  tokens?: readonly (readonly Token[])[]
): EchoNavigationEntry[] {
  const enabled = new Set<EchoKind>(enabledKinds);
  const list: EchoNavigationEntry[] = [];
  const seen = new Set<string>();
  const indexesByChapter = new Map<number, Map<number, number>>();
  const indexesFor = (chapter: number): Map<number, number> => {
    let indexes = indexesByChapter.get(chapter);
    if (indexes === undefined) {
      const chapterTokens = tokens?.[chapter] ?? tokenize(chapterTextOf(text, chapter));
      indexes = tokenIndexByFrom(chapterTokens);
      indexesByChapter.set(chapter, indexes);
    }
    return indexes;
  };
  const push = (
    kind: PluginEchoHighlightKind,
    from: number,
    to: number,
    label: EchoLabelSpec,
    match: string
  ): void => {
    const id = `${kind}|${from}|${to}|${label.key}|${label.word}|${label.count}|${match}`;
    if (seen.has(id)) return;
    seen.add(id);
    list.push({ from, to, kind, match, label });
  };

  for (const echo of echoes) {
    if (!enabled.has(echo.kind)) continue;
    const hostKind = ECHO_HIGHLIGHT_KIND[echo.kind];
    const occurrences = echo.occurrences;
    if (echo.kind === "nearby") {
      const tokenIndexes = indexesFor(occurrences[0].chapter);
      const indexes = occurrences.map((occurrence) => tokenIndexes.get(occurrence.from) ?? -1);
      occurrences.forEach((occurrence, index) => {
        const word = surface(text, occurrence);
        const distance =
          index === 0 ? indexes[1] - indexes[0] : indexes[index] - indexes[index - 1];
        const key = index === 0 ? NEARBY_LATER : NEARBY_EARLIER;
        push(
          hostKind,
          occurrence.from,
          occurrence.to,
          { key, word, count: distance },
          echo.normalized
        );
      });
      continue;
    }
    const count = occurrences.length;
    const firstWord = surface(text, occurrences[0]);
    for (const occurrence of occurrences) {
      const word = echo.kind === "phrase" ? firstWord : surface(text, occurrence);
      const key = echo.kind === "overused" ? OVERUSED : PHRASE;
      push(hostKind, occurrence.from, occurrence.to, { key, word, count }, echo.normalized);
    }
  }
  return list.sort((a, b) => a.from - b.from || a.to - b.to);
}

export function echoHighlightSets(
  entries: readonly EchoNavigationEntry[],
  t: EchoTranslate,
  options: EchoHighlightOptions = {}
): EchoHighlightSets {
  const sets: Record<PluginEchoHighlightKind, EchoHighlightRange[]> = {
    repetition: [],
    info: [],
    warning: [],
  };
  for (const entry of entries) {
    const range: EchoHighlightRange = {
      from: entry.from,
      to: entry.to,
      label: echoLabel(entry.label, t),
    };
    if (options.colors) range.color = echoColor(entry.match, options.palette);
    sets[entry.kind].push(range);
  }
  return sets;
}

export function paintWindow(
  list: readonly { from: number }[],
  caret: number,
  limit: number
): { start: number; end: number } {
  const total = list.length;
  const size = Math.max(0, Math.min(Math.floor(limit), total));
  if (size === 0) return { start: 0, end: 0 };
  const half = Math.floor(size / 2);
  const start = Math.min(Math.max(lowerBoundFrom(list, caret) - half, 0), total - size);
  return { start, end: start + size };
}

function lowerBoundFrom(list: readonly { from: number }[], caret: number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid].from < caret) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function stepFrom(
  list: readonly { from: number }[],
  caret: number | null,
  direction: "next" | "previous",
  index: number | null = null
): number | null {
  const total = list.length;
  if (total === 0) return null;
  const step = direction === "next" ? 1 : -1;
  const fromIndex =
    index === null ? (direction === "next" ? 0 : total - 1) : (index + step + total) % total;
  if (caret === null || (index !== null && list[index]?.from === caret)) return fromIndex;
  if (direction === "next") {
    const found = list.findIndex((entry) => entry.from > caret);
    return found === -1 ? 0 : found;
  }
  for (let current = total - 1; current >= 0; current--) {
    if (list[current].from < caret) return current;
  }
  return total - 1;
}

export function echoAnnouncement(
  list: readonly EchoNavigationEntry[],
  index: number,
  t: EchoTranslate
): string {
  const entry = list[index];
  if (entry === undefined) return echoNoEchoes(t);
  return t(ANNOUNCEMENT, {
    index: index + 1,
    count: list.length,
    label: echoLabel(entry.label, t),
  });
}
