import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DictationLanguage } from "@/features/dictation/types";
import { phraseItems } from "@/test/support/dictation-phrase-set";
import { bookPassage, formsPassage, formsRepeat, gutenbergBody } from "./passages";

const here = dirname(fileURLToPath(import.meta.url));
const contextDir = resolve(here, "../../vendor/moonshine/context");

export const CHAPTER_WORDS = 5_000;
export const BOOK_WORDS = 100_000;

for (const language of ["en", "es"] as DictationLanguage[]) {
  const forms = phraseItems(language)
    .filter((item) => item.kind === "alone")
    .map((item) => item.say);
  const body = gutenbergBody(readFileSync(join(contextDir, "source", `${language}.txt`), "utf8"));
  const out = join(contextDir, language);
  mkdirSync(out, { recursive: true });
  const write = (name: string, text: string) => {
    writeFileSync(join(out, name), `${text}\n`);
    console.log(`${language}/${name.padEnd(18)} ${text.split(/\s+/).length} words`);
  };
  write("keyterms.txt", forms.join(","));
  write("forms.txt", formsPassage(forms));
  for (const [name, words] of [
    ["chapter", CHAPTER_WORDS],
    ["book", BOOK_WORDS],
  ] as const) {
    const passage = bookPassage(body, words, forms, language);
    const times = formsRepeat(passage);
    write(`${name}.txt`, passage);
    write(`${name}-forms.txt`, `${formsPassage(forms, times)}\n\n${passage}`);
    console.log(`  forms repeated ${times} times`);
  }
}
