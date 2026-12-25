import { getDatabase } from "@/lib/db";
import { listChapterTitles } from "@/features/chapters/store";
import type { BuildEntityItemsOptions } from "@/features/command-palette/entity-items";

type PaletteEntities = Pick<
  BuildEntityItemsOptions,
  "books" | "chapters" | "notes" | "canvases" | "presentations"
>;

export async function loadPaletteEntities(): Promise<PaletteEntities> {
  const db = await getDatabase();
  const [books, chapters, notes, canvases, presentations] = await Promise.all([
    db.select<{ id: string; title: string }[]>(
      "SELECT id, title FROM books ORDER BY last_opened_at DESC, updated_at DESC"
    ),
    listChapterTitles(),
    db.select<{ id: string; title: string; book_id: string | null }[]>(
      'SELECT id, title, book_id FROM notes ORDER BY pinned DESC, "order" ASC'
    ),
    db.select<{ id: string; title: string }[]>(
      'SELECT id, title FROM canvases ORDER BY pinned DESC, "order" ASC, updated_at DESC'
    ),
    db.select<{ id: string; title: string }[]>(
      "SELECT id, title FROM presentations ORDER BY pinned DESC, updated_at DESC"
    ),
  ]);

  return {
    books: books.map((row) => ({ id: row.id, title: row.title })),
    chapters,
    notes: notes.map((row) => ({
      id: row.id,
      title: row.title,
      bookId: row.book_id ?? null,
    })),
    canvases: canvases.map((row) => ({ id: row.id, title: row.title })),
    presentations: presentations.map((row) => ({ id: row.id, title: row.title })),
  };
}
