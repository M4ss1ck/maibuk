import { htmlToPlainText } from "@/components/editor/html-to-text";
import { fastHtmlBlocks } from "@/features/search/fast-extract";
import type { SearchBlock, SearchField } from "@/features/search/types";

function toBlocks(text: string): string[] {
  return text.split(/\n{2,}/);
}

function htmlBlocks(html: string | null | undefined): string[] {
  if (!html) return [];
  const fast = fastHtmlBlocks(html);
  if (fast) return fast;
  let text: string;
  try {
    text = htmlToPlainText(html);
  } catch {
    text = html.replace(/<[^>]*>/g, " ");
  }
  return toBlocks(text);
}

function toSearchBlocks(blocks: readonly string[], field: SearchField): SearchBlock[] {
  const result: SearchBlock[] = [];
  blocks.forEach((text, blockIndex) => {
    if (text.trim().length === 0) return;
    result.push({ field, blockIndex, text });
  });
  return result;
}

export function chapterContentBlocks(content: string | null | undefined): SearchBlock[] {
  return toSearchBlocks(htmlBlocks(content), "content");
}

export function noteContentBlocks(content: string | null | undefined): SearchBlock[] {
  return toSearchBlocks(htmlBlocks(content), "content");
}

function plainFieldBlocks(value: string | null | undefined, field: SearchField): SearchBlock[] {
  if (!value) return [];
  return toSearchBlocks(value.split(/\r?\n/), field);
}

export function bookFieldBlocks(book: {
  title?: string | null;
  subtitle?: string | null;
  description?: string | null;
}): SearchBlock[] {
  return [
    ...plainFieldBlocks(book.title, "title"),
    ...plainFieldBlocks(book.subtitle, "subtitle"),
    ...plainFieldBlocks(book.description, "description"),
  ];
}

export function canvasBlocks(doc: unknown): SearchBlock[] {
  return toSearchBlocks(
    canvasCardBlocks(doc).map((entry) => entry.text),
    "card"
  );
}

interface CanvasCardBlock {
  cardId: string;
  text: string;
}

function canvasCardBlocks(doc: unknown): CanvasCardBlock[] {
  if (doc === null || typeof doc !== "object") return [];
  const nodes = (doc as { nodes?: unknown }).nodes;
  if (!Array.isArray(nodes)) return [];

  const blocks: CanvasCardBlock[] = [];
  for (const node of nodes) {
    if (node === null || typeof node !== "object") continue;
    const { id, kind, html } = node as { id?: unknown; kind?: unknown; html?: unknown };
    if (kind !== "text" || typeof html !== "string") continue;
    for (const text of htmlBlocks(html)) {
      if (text.trim().length === 0) continue;
      blocks.push({ cardId: typeof id === "string" ? id : "", text });
    }
  }
  return blocks;
}

export function canvasCardIdsByBlock(doc: unknown): string[] {
  return canvasCardBlocks(doc).map((block) => block.cardId);
}
