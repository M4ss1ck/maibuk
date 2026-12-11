import type { AtomicStatement } from "@/lib/platform/types";
import {
  bookFieldBlocks,
  canvasBlocks,
  chapterContentBlocks,
  noteContentBlocks,
} from "@/features/search/extract";
import type { SearchBlock, SearchItemKind } from "@/features/search/types";

export interface SearchItemText {
  itemKind: SearchItemKind;
  itemId: string;
  bookId: string | null;
  blocks: readonly SearchBlock[];
  updatedAt: number;
}

const BLOCKS_PER_INSERT = 200;

export function rebuildSearchRowsStatements(items: readonly SearchItemText[]): AtomicStatement[] {
  const rows: (string | number | null)[][] = [];
  for (const item of items) {
    for (const block of item.blocks) {
      rows.push([
        item.itemKind,
        item.itemId,
        item.bookId,
        block.field,
        block.blockIndex,
        block.text,
        item.updatedAt,
      ]);
    }
  }

  const statements: AtomicStatement[] = [];
  for (let index = 0; index < rows.length; index += BLOCKS_PER_INSERT) {
    const chunk = rows.slice(index, index + BLOCKS_PER_INSERT);
    statements.push({
      sql: `INSERT OR REPLACE INTO search_text
        (item_kind, item_id, book_id, field, block_index, text, updated_at)
        VALUES ${chunk.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
      params: chunk.flat(),
    });
  }
  return statements;
}

export function replaceSearchRowsStatements(item: SearchItemText): AtomicStatement[] {
  const statements: AtomicStatement[] = [
    {
      sql: "DELETE FROM search_text WHERE item_kind = ? AND item_id = ?",
      params: [item.itemKind, item.itemId],
    },
  ];
  for (const block of item.blocks) {
    statements.push({
      sql: `INSERT INTO search_text
        (item_kind, item_id, book_id, field, block_index, text, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [
        item.itemKind,
        item.itemId,
        item.bookId,
        block.field,
        block.blockIndex,
        block.text,
        item.updatedAt,
      ],
    });
  }
  return statements;
}

export function chapterSearchStatements(
  chapter: { id: string; bookId: string; content: string | null | undefined },
  updatedAt: number
): AtomicStatement[] {
  return replaceSearchRowsStatements({
    itemKind: "chapter",
    itemId: chapter.id,
    bookId: chapter.bookId,
    blocks: chapterContentBlocks(chapter.content),
    updatedAt,
  });
}

export function noteSearchStatements(
  note: { id: string; bookId?: string | null; content: string | null | undefined },
  updatedAt: number
): AtomicStatement[] {
  return replaceSearchRowsStatements({
    itemKind: "note",
    itemId: note.id,
    bookId: note.bookId ?? null,
    blocks: noteContentBlocks(note.content),
    updatedAt,
  });
}

export function canvasSearchStatements(
  canvas: { id: string; doc: unknown },
  updatedAt: number
): AtomicStatement[] {
  return replaceSearchRowsStatements({
    itemKind: "canvas",
    itemId: canvas.id,
    bookId: null,
    blocks: canvasBlocks(canvas.doc),
    updatedAt,
  });
}

export function bookSearchStatements(
  book: {
    id: string;
    title?: string | null;
    subtitle?: string | null;
    description?: string | null;
  },
  updatedAt: number
): AtomicStatement[] {
  return replaceSearchRowsStatements({
    itemKind: "book",
    itemId: book.id,
    bookId: book.id,
    blocks: bookFieldBlocks(book),
    updatedAt,
  });
}

export function deleteSearchItemStatement(
  itemKind: SearchItemKind,
  itemId: string
): AtomicStatement {
  return {
    sql: "DELETE FROM search_text WHERE item_kind = ? AND item_id = ?",
    params: [itemKind, itemId],
  };
}

export function deleteSearchChaptersStatement(
  chapterIdsSql: string,
  params: readonly (string | number | null)[]
): AtomicStatement {
  return {
    sql: `DELETE FROM search_text WHERE item_kind = 'chapter' AND item_id IN (${chapterIdsSql})`,
    params,
  };
}
