interface SignalMatchers {
  strong: RegExp[];
  weak: RegExp[];
}

const SIGNALS: SignalMatchers = {
  strong: [/^```/m, /^~~~/m, /^\|.*\|.*\n\|?[\s:|-]+\|/m],
  weak: [
    /^#{1,6}\s+\S/m,
    /^\s*[-*+]\s+\S/m,
    /^\s*\d+\.\s+\S/m,
    /^\s*>\s+\S/m,
    /^(?:-{3,}|\*{3,}|_{3,})\s*$/m,
    /\[[^\]]+\]\([^)]+\)/,
    /(\*\*|__)(?=\S)[\s\S]+?\S\1/,
    /(?<![*\w])\*(?=\S)[^*\n]+?\S\*(?!\*)/,
    /~~(?=\S)[\s\S]+?\S~~/,
    /`[^`\n]+`/,
  ],
};

export function looksLikeMarkdown(text: string): boolean {
  if (!text || !text.trim()) return false;

  for (const matcher of SIGNALS.strong) {
    if (matcher.test(text)) return true;
  }

  let distinctTypes = 0;
  for (const matcher of SIGNALS.weak) {
    if (matcher.test(text)) {
      distinctTypes++;
      if (distinctTypes >= 2) return true;
    }
  }

  return false;
}
