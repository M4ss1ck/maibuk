const TOKEN_RE = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu;

export interface Token {
  surface: string;
  norm: string | null;
  mark: boolean;
  protected?: boolean;
}

export function normalizeWord(word: string): string {
  return word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.normalize("NFC").matchAll(TOKEN_RE)) {
    const surface = match[0];
    if (/[\p{L}\p{N}]/u.test(surface)) {
      tokens.push({ surface, norm: normalizeWord(surface), mark: false });
    } else {
      tokens.push({ surface, norm: null, mark: true });
    }
  }
  return tokens;
}

export function tokenWords(tokens: readonly Token[]): string[] {
  return tokens.filter((token) => !token.mark).map((token) => token.norm ?? "");
}

export function phraseWords(text: string): string[] {
  return tokenWords(tokenize(text));
}

export function normalizePhrase(text: string): string {
  return phraseWords(text).join(" ");
}

export function heardPhrase(line: string, language: string): string {
  return tokenize(line)
    .filter((token) => !token.mark)
    .map((token) => token.surface.toLocaleLowerCase(language))
    .join(" ");
}
