import type { Book } from "@/features/books/types";
import type { Chapter } from "@/features/chapters/types";
import { ENDNOTE_BACKLINK, processChapterHtml } from "@/features/export/html-sanitizer";

const WIN_ANSI_CHARS: ReadonlySet<string> = new Set(
  new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 256 }, (_, byte) => byte))
);

export function builtInFontsCanRender(text: string): boolean {
  for (const char of text) {
    if (!WIN_ANSI_CHARS.has(char)) return false;
  }
  return true;
}

function chapterText(html: string): string {
  const doc = new DOMParser().parseFromString(processChapterHtml(html), "text/html");
  for (const backlink of doc.querySelectorAll(ENDNOTE_BACKLINK)) backlink.remove();
  return doc.body.textContent ?? "";
}

export function documentPdfText(html: string, title: string): string {
  return [title, chapterText(html)].join("\n");
}

export function bookPdfText(book: Book, chapters: Chapter[]): string {
  const parts = book.coverImagePath ? [] : [book.title, book.authorName, book.subtitle ?? ""];
  for (const chapter of chapters) {
    if (!chapter.isIncludedInExport) continue;
    parts.push(chapter.title, chapterText(chapter.content ?? ""));
  }
  return parts.filter((part) => part.length > 0).join("\n");
}

const MAX_WORD_LEN = 28;
const CHUNK_SIZE = 16;
const CJK_WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export function hyphenateWord(word: string): string[] {
  if (CJK_WORD.test(word)) return Array.from(word).flatMap((char) => [char, ""]);
  if (word.length <= MAX_WORD_LEN) return [word];
  const parts: string[] = [];
  for (let i = 0; i < word.length; i += CHUNK_SIZE) {
    parts.push(word.slice(i, i + CHUNK_SIZE));
  }
  return parts;
}
