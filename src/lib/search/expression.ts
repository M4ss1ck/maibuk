export interface SearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface MatchRange {
  start: number;
  end: number;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const COMBINING_MARKS = /[\u0300-\u036f]/g;

const WORD_CHAR = "[\\p{L}\\p{M}\\p{N}_]";

export const HAN_KANA_LETTER = "(?=\\p{L})[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}]";

const HAN_KANA_TERM = new RegExp(`^(?:${HAN_KANA_LETTER}\\p{M}*)+$`, "u");

function buildWholeWordRegExp(pattern: string, term: string, flags: string): RegExp {
  if (HAN_KANA_TERM.test(term)) return new RegExp(pattern, flags);
  try {
    new RegExp(pattern, `${flags}u`);
    return new RegExp(`(?<!${WORD_CHAR})(?:${pattern})(?!${WORD_CHAR})`, `${flags}u`);
  } catch {
    return new RegExp(`\\b${pattern}\\b`, flags);
  }
}

export function foldAccents(text: string): string {
  if (isAscii(text)) return text;
  return text.normalize("NFD").replace(COMBINING_MARKS, "");
}

function isAscii(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) >= 128) return false;
  }
  return true;
}

export function foldAccentsWithMap(text: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  let offset = 0;
  while (offset < text.length) {
    if (text.charCodeAt(offset) < 128) {
      let end = offset + 1;
      while (end < text.length && text.charCodeAt(end) < 128) end += 1;
      folded += text.slice(offset, end);
      for (let index = offset; index < end; index += 1) map.push(index);
      offset = end;
    } else {
      const char = String.fromCodePoint(text.codePointAt(offset) ?? 0);
      const base = char.normalize("NFD").replace(COMBINING_MARKS, "");
      for (let index = 0; index < base.length; index += 1) {
        folded += base[index];
        map.push(offset);
      }
      offset += char.length;
    }
  }
  return { folded, map };
}

export function buildFoldedLiteralRegExp(
  term: string,
  options: Pick<SearchOptions, "caseSensitive" | "wholeWord">
): RegExp | null {
  const foldedTerm = foldAccents(term);
  if (!foldedTerm) return null;
  const pattern = escapeRegExp(foldedTerm);
  const flags = options.caseSensitive ? "g" : "gi";
  if (options.wholeWord) return buildWholeWordRegExp(pattern, foldedTerm, flags);
  return new RegExp(pattern, flags);
}

export function matchFoldedRanges(regex: RegExp, text: string): MatchRange[] {
  if (isAscii(text)) return matchRanges(regex, text);
  const { folded, map } = foldAccentsWithMap(text);
  return matchRanges(regex, folded)
    .map((range) => ({
      start: map[range.start],
      end: range.end < map.length ? map[range.end] : text.length,
    }))
    .filter((range) => range.end > range.start);
}

export function foldedMatchRanges(
  text: string,
  term: string,
  options: Pick<SearchOptions, "caseSensitive" | "wholeWord">
): MatchRange[] {
  const regex = buildFoldedLiteralRegExp(term, options);
  if (!regex) return matchRanges(buildSearchRegExp(term, { ...options, regex: false }), text);
  return matchFoldedRanges(regex, text);
}

export function buildSearchRegExp(term: string, options: SearchOptions): RegExp {
  const pattern = options.regex ? term : escapeRegExp(term);
  const flags = options.caseSensitive ? "g" : "gi";
  if (options.wholeWord) return buildWholeWordRegExp(pattern, term, flags);
  return new RegExp(pattern, flags);
}

export function matchRanges(regex: RegExp, text: string): MatchRange[] {
  const ranges: MatchRange[] = [];
  regex.lastIndex = 0;

  for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
    if (match[0].length > 0) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
    if (match.index === regex.lastIndex) {
      regex.lastIndex += regex.unicode && (text.codePointAt(regex.lastIndex) ?? 0) > 0xffff ? 2 : 1;
    }
  }

  return ranges;
}

export function findMatchRanges(text: string, term: string, options: SearchOptions): MatchRange[] {
  if (!term) return [];
  if (!options.regex) return foldedMatchRanges(text, term, options);
  return matchRanges(buildSearchRegExp(term, options), text);
}

export function countMatches(text: string, term: string, options: SearchOptions): number {
  return findMatchRanges(text, term, options).length;
}
