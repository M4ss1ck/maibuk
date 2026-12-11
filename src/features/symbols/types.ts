export interface SymbolEntry {
  glyph: string;
  label: string;
  code: string | null;
  category: string;
  search: string;
}

export interface CharactersData {
  blocks: string[];
  chars: [number, string, number][];
  ranges: [number, number, number, string][];
}

export interface EmojiData {
  groups: [string, string][];
  emoji: [string, string, string, string, string, number][];
}
