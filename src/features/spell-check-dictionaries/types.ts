import type { PinnedFile } from "@/lib/verified-download";

export type DictionaryScript = "Latin" | "Cyrillic" | "Greek";

export interface SpellCheckDictionary {
  language: string;
  script: DictionaryScript;
  aff: PinnedFile;
  dic: PinnedFile;
  license: string;
  source: string;
}
