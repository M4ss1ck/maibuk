import { isEntityChange, onChange, type Change } from "@/features/sync/change-feed";
import { useBookStore } from "@/features/books/store";
import { useChapterStore } from "@/features/chapters/store";
import { useNoteStore } from "@/features/notes/store";
import { useCanvasStore } from "@/features/canvas/store";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";

let uninstall: (() => void) | null = null;

async function refreshViews(change: Change): Promise<void> {
  if (change.entity === "book") {
    await useBookStore.getState().refreshBooks();
    await useChapterStore.getState().refreshChapters(change.id);
    const books = useBookStore.getState();
    if (
      (books.currentBook?.id === change.id && !books.books.some((book) => book.id === change.id)) ||
      (useChapterStore.getState().currentBookId === change.id &&
        !books.books.some((book) => book.id === change.id))
    ) {
      if (books.currentBook?.id === change.id) {
        useBookStore.setState({ currentBook: null });
      }
      if (useChapterStore.getState().currentBookId === change.id) {
        useChapterStore.setState({ chapters: [], currentChapter: null, currentBookId: null });
      }
    }
  } else if (change.entity === "note") {
    await useNoteStore.getState().refreshNotes();
    const notes = useNoteStore.getState();
    if (notes.currentNote?.id === change.id && !notes.notes.some((note) => note.id === change.id)) {
      useNoteStore.setState({ currentNote: null });
    }
  } else if (change.entity === "presentation") {
    const { usePresentationStore } = await import("@/features/presentations/store");
    await usePresentationStore.getState().refreshPresentations();
  } else {
    await useCanvasStore.getState().refreshCanvases();
    const canvases = useCanvasStore.getState();
    if (
      canvases.current?.id === change.id &&
      !canvases.canvases.some((canvas) => canvas.id === change.id)
    ) {
      useCanvasStore.setState({ current: null });
    } else if (
      canvases.current?.id === change.id &&
      (change.origin === "remote" || change.kind === "content")
    ) {
      await useCanvasStore.getState().refreshOpenCanvas();
    }
  }
}

export function installViewRefresh(): () => void {
  if (uninstall) return uninstall;

  const stop = onChange((signal, meta) => {
    if (!isEntityChange(signal)) return;
    if (signal.origin === "local") {
      if (meta?.viewUpdated) return;
      if (isTutorialLibraryActive()) return;
    }
    return refreshViews(signal);
  });

  uninstall = () => {
    stop();
    uninstall = null;
  };
  return uninstall;
}

export function resetViewRefreshForTests(): void {
  uninstall?.();
  uninstall = null;
}
