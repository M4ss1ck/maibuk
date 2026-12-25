import type { Book } from "@/features/books/types";
import type { Canvas } from "@/features/canvas/types";
import type { ChapterTitle } from "@/features/chapters/store";
import type { Note } from "@/features/notes/types";
import type {
  PaletteItem,
  PalettePage,
  PaletteTranslate,
} from "@/features/command-palette/palette-index";
import type { LocaleStringKey } from "@/lib/locale-keys";

export interface BuildEntityItemsOptions {
  books: readonly Pick<Book, "id" | "title">[];
  chapters: readonly ChapterTitle[];
  notes: readonly Pick<Note, "id" | "title" | "bookId">[];
  canvases: readonly Pick<Canvas, "id" | "title">[];
  presentations: readonly { id: string; title: string }[];
  t: PaletteTranslate;
}

const UNTITLED_KEY = {
  note: "notes.untitled",
  canvas: "canvas.untitled",
  presentation: "presentations.untitled",
} as const;

function titled(title: string, untitledKey: LocaleStringKey, t: PaletteTranslate): string {
  if (title.trim() !== "") return title;
  const fallback = t(untitledKey);
  return typeof fallback === "string" && fallback !== "" ? fallback : title;
}

export function buildEntityItems({
  books,
  chapters,
  notes,
  canvases,
  presentations,
  t,
}: BuildEntityItemsOptions): PaletteItem[] {
  const items: PaletteItem[] = [];
  const bookTitle = new Map<string, string>();
  for (const book of books) bookTitle.set(book.id, book.title);

  for (const book of books) {
    items.push({
      key: `book:${book.id}`,
      kind: "book",
      id: book.id,
      label: book.title,
      terms: [],
      state: "runnable",
    });
  }
  for (const chapter of chapters) {
    items.push({
      key: `chapter:${chapter.id}`,
      kind: "chapter",
      id: chapter.id,
      label: chapter.title,
      terms: [],
      state: "runnable",
      detail: bookTitle.get(chapter.bookId),
      bookId: chapter.bookId,
    });
  }
  for (const note of notes) {
    items.push({
      key: `note:${note.id}`,
      kind: "note",
      id: note.id,
      label: titled(note.title, UNTITLED_KEY.note, t),
      terms: [],
      state: "runnable",
      detail: note.bookId ? bookTitle.get(note.bookId) : undefined,
    });
  }
  for (const canvas of canvases) {
    items.push({
      key: `canvas:${canvas.id}`,
      kind: "canvas",
      id: canvas.id,
      label: titled(canvas.title, UNTITLED_KEY.canvas, t),
      terms: [],
      state: "runnable",
    });
  }
  for (const presentation of presentations) {
    items.push({
      key: `presentation:${presentation.id}`,
      kind: "presentation",
      id: presentation.id,
      label: titled(presentation.title, UNTITLED_KEY.presentation, t),
      terms: [],
      state: "runnable",
    });
  }
  return items;
}

export interface BuildPageItemsOptions {
  t: PaletteTranslate;
}

const PALETTE_PAGES = [
  "chapters",
  "books",
  "notes",
  "canvases",
  "presentations",
] as const satisfies readonly PalettePage[];

export function buildPageItems({ t }: BuildPageItemsOptions): PaletteItem[] {
  return PALETTE_PAGES.map((page) => {
    const label = t(`commandPalette.pages.${page}`);
    return {
      key: `page:${page}`,
      kind: "page" as const,
      id: page,
      label: typeof label === "string" ? label : page,
      terms: [],
      state: "runnable" as const,
      targetPage: page,
    };
  });
}
