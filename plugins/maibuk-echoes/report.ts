import {
  type Echo,
  type EchoKind,
  type EchoOccurrence,
  type EchoSettings,
  findEchoes,
} from "./find-echoes";
import { breaksBetween, type Token, tokenize } from "./language";

export interface EchoReportRow {
  kind: EchoKind;
  key: string;
  label: string;
  count: number;
  chapterIndexes: number[];
  occurrences: EchoOccurrence[];
}

export type EchoReport = Readonly<Record<EchoKind, readonly EchoReportRow[]>>;

export const ECHO_KINDS: readonly EchoKind[] = ["nearby", "overused", "phrase"];

export const EMPTY_REPORT: EchoReport = { nearby: [], overused: [], phrase: [] };

export interface ReportProgress {
  done: number;
  total: number;
}

export interface ReportChapter {
  id: string;
  text: string;
}

export interface ReportSource {
  count: number;
  load(index: number): Promise<ReportChapter>;
}

export type ReportScope = "chapter" | "book";

export interface ReportOptions {
  scope: ReportScope;
  onProgress?: (progress: ReportProgress) => void;
  yieldControl?: () => Promise<void>;
}

export interface ReportComputation {
  chapters: readonly ReportChapter[];
  report: EchoReport;
}

function defaultYield(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export async function computeReport(
  source: ReportSource,
  language: string,
  settings: EchoSettings,
  options: ReportOptions
): Promise<ReportComputation> {
  const total = Math.max(0, source.count);
  const yieldControl = options.yieldControl ?? defaultYield;
  options.onProgress?.({ done: 0, total });
  const chapters: ReportChapter[] = [];
  for (let index = 0; index < total; index++) {
    chapters.push(await source.load(index));
    options.onProgress?.({ done: index + 1, total });
    if (index + 1 < total) await yieldControl();
  }
  const texts = chapters.map((chapter) => chapter.text);
  const input = options.scope === "chapter" ? (texts[0] ?? "") : texts;
  const echoes = findEchoes(input, language, settings);
  return { chapters, report: buildReport(echoes, texts) };
}

export function buildReport(echoes: readonly Echo[], texts: readonly string[]): EchoReport {
  const report: Record<EchoKind, EchoReportRow[]> = { nearby: [], overused: [], phrase: [] };
  const grouped = new Map<EchoKind, Map<string, Echo[]>>();
  for (const echo of echoes) {
    let byKey = grouped.get(echo.kind);
    if (byKey === undefined) {
      byKey = new Map();
      grouped.set(echo.kind, byKey);
    }
    const group = byKey.get(echo.normalized);
    if (group === undefined) byKey.set(echo.normalized, [echo]);
    else group.push(echo);
  }
  for (const kind of ECHO_KINDS) {
    const byKey = grouped.get(kind);
    if (byKey === undefined) continue;
    for (const [key, group] of byKey) report[kind].push(toRow(kind, key, group, texts));
    report[kind].sort(compareRows);
  }
  return report;
}

function toRow(
  kind: EchoKind,
  key: string,
  group: readonly Echo[],
  texts: readonly string[]
): EchoReportRow {
  const occurrences = group.flatMap((echo) => echo.occurrences).sort(compareOccurrences);
  const first = occurrences[0];
  const chapterText = texts[first.chapter] ?? "";
  return {
    kind,
    key,
    label: chapterText.slice(first.from, first.to),
    count: occurrences.length,
    chapterIndexes: distinctChapters(occurrences),
    occurrences,
  };
}

function compareOccurrences(a: EchoOccurrence, b: EchoOccurrence): number {
  if (a.chapter !== b.chapter) return a.chapter - b.chapter;
  return a.from - b.from;
}

function distinctChapters(occurrences: readonly EchoOccurrence[]): number[] {
  const chapters = new Set<number>();
  for (const occurrence of occurrences) chapters.add(occurrence.chapter);
  return [...chapters].sort((a, b) => a - b);
}

function compareRows(a: EchoReportRow, b: EchoReportRow): number {
  if (a.count !== b.count) return b.count - a.count;
  if (a.label !== b.label) return a.label < b.label ? -1 : 1;
  if (a.key !== b.key) return a.key < b.key ? -1 : 1;
  return 0;
}

export const CONTEXT_WORDS = 6;

const ELLIPSIS = "…";

export function occurrenceContext(
  chapterText: string,
  occurrence: EchoOccurrence,
  words: number = CONTEXT_WORDS
): string {
  const tokens = tokenize(chapterText);
  const range = tokenRange(tokens, occurrence);
  if (range === null) return chapterText;
  const first = Math.max(0, range.start - words);
  const last = Math.min(tokens.length - 1, range.end + words);
  const snippet = chapterText.slice(tokens[first].from, tokens[last].to);
  const lead =
    first > 0 && !breaksBetween(chapterText, tokens[first - 1], tokens[first]) ? ELLIPSIS : "";
  const tail =
    last < tokens.length - 1 && !breaksBetween(chapterText, tokens[last], tokens[last + 1])
      ? ELLIPSIS
      : "";
  return `${lead}${snippet}${tail}`;
}

function tokenRange(
  tokens: readonly Token[],
  occurrence: EchoOccurrence
): { start: number; end: number } | null {
  const start = tokens.findIndex((token) => token.from === occurrence.from);
  if (start < 0) return null;
  let end = start;
  while (end + 1 < tokens.length && tokens[end + 1].from < occurrence.to) end++;
  return { start, end };
}

export const ROW_LABEL_MAX = 512;
export const ROW_DESCRIPTION_MAX = 1024;

export function clampText(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max - ELLIPSIS.length;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return `${text.slice(0, end)}${ELLIPSIS}`;
}

export function fitChapterTitles(
  titles: readonly string[],
  render: (chapters: string) => string,
  more: (hidden: number) => string,
  max: number
): string {
  const full = render(titles.join(", "));
  if (full.length <= max) return full;
  const withFirst = (shown: number): string => {
    const hidden = more(titles.length - shown);
    return render(shown === 0 ? hidden : `${titles.slice(0, shown).join(", ")}, ${hidden}`);
  };
  let best = clampText(withFirst(0), max);
  let low = 1;
  let high = titles.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = withFirst(mid);
    if (candidate.length <= max) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

export function fitOptions<T extends { value: string }>(
  options: readonly T[],
  selected: string,
  max: number
): T[] {
  if (options.length <= max) return [...options];
  const kept = options.slice(0, max);
  if (kept.some((option) => option.value === selected)) return kept;
  const chosen = options.find((option) => option.value === selected);
  if (chosen !== undefined) kept[max - 1] = chosen;
  return kept;
}
