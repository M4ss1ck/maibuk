import { initializeSchema } from "@/lib/db";
import { usePresentationStore } from "@/features/presentations/store";
import { metricsService } from "@/lib/metrics/MetricsService";
import { countWords } from "@/features/metrics/word-count";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { emitChange } from "@/features/sync/change-feed";
import { runBetweenSyncRuns } from "@/features/sync/sync-engine";
import { useBookStore } from "@/features/books/store";
import { useChapterStore } from "@/features/chapters/store";
import { useNoteStore } from "@/features/notes/store";
import { useCanvasStore } from "@/features/canvas/store";
import { useVersionStore } from "@/features/versions/store";
import { useEphemeralStore } from "@/features/ephemeral/store";
import { clearLinkPreviewCache } from "@/features/links/link-preview";
import {
  activateTutorialDatabase,
  deactivateTutorialDatabase,
  isTutorialLibraryActive,
  settleAuthorLibraryWork,
} from "@/features/tutorial/library-switch";
import {
  buildTutorialLibrary,
  paragraph,
  type SampleText,
} from "@/features/tutorial/sample-library";

export { isTutorialLibraryActive } from "@/features/tutorial/library-switch";

export const LIBRARY_VIEWS: readonly { name: string; reload: () => Promise<void> }[] = [
  {
    name: "books",
    reload: async () => {
      useBookStore.setState({ books: [], currentBook: null, error: null });
      await useBookStore.getState().refreshBooks();
    },
  },
  {
    name: "chapters",
    reload: async () => {
      useChapterStore.setState({
        chapters: [],
        currentChapter: null,
        currentBookId: null,
        error: null,
      });
    },
  },
  {
    name: "notes",
    reload: async () => {
      useNoteStore.setState({ notes: [], currentNote: null, error: null });
      await useNoteStore.getState().refreshNotes();
    },
  },
  {
    name: "canvases",
    reload: async () => {
      useCanvasStore.getState().closeCanvas();
      useCanvasStore.setState({ canvases: [], galleryLoaded: false, galleryError: null });
      await useCanvasStore.getState().refreshCanvases();
    },
  },
  {
    name: "presentations",
    reload: async () => {
      usePresentationStore.setState({ presentations: [], error: null });
      await usePresentationStore.getState().loadPresentations();
    },
  },
  {
    name: "versions",
    reload: async () => {
      useVersionStore.setState({
        versions: [],
        totalCount: 0,
        currentBookId: null,
        currentPage: 1,
        error: null,
      });
    },
  },
  {
    name: "linkPreviews",
    reload: async () => clearLinkPreviewCache(),
  },
];

async function reloadLibraryViews(): Promise<void> {
  for (const view of LIBRARY_VIEWS) {
    await view.reload();
  }
}

let savedEphemeral: { content: string; wordCount: number } | null = null;

export interface EnterTutorialLibraryOptions {
  text: SampleText;
  language: string;
}

export async function enterTutorialLibrary(options: EnterTutorialLibraryOptions): Promise<void> {
  if (isTutorialLibraryActive()) return;

  await runBetweenSyncRuns(async () => {
    await settleAuthorLibraryWork();
    await flushPendingEdits();
    metricsService.endSession();
    await metricsService.flushNow();

    const { createMemoryDatabase } = await import("@/lib/db/memory-database");
    const database = await createMemoryDatabase();
    await initializeSchema(database);
    await settleAuthorLibraryWork();
    activateTutorialDatabase(database);
    await emitChange({ available: false, reason: "tutorial" });
    try {
      await buildTutorialLibrary(options.text, options.language);
    } catch (error) {
      deactivateTutorialDatabase();
      await emitChange({ available: true, reason: "tutorial" });
      await database.close().catch(() => {});
      throw error;
    }
  });

  const ephemeral = useEphemeralStore.getState();
  savedEphemeral = { content: ephemeral.content, wordCount: ephemeral.wordCount };
  const sampleEphemeral = options.text("ephemeral");
  useEphemeralStore.setState({
    content: paragraph(sampleEphemeral),
    wordCount: countWords(sampleEphemeral),
  });

  try {
    await reloadLibraryViews();
  } catch (error) {
    await exitTutorialLibrary().catch(() => {});
    throw error;
  }
}

export async function exitTutorialLibrary(): Promise<void> {
  if (!isTutorialLibraryActive()) return;

  let deactivated = false;
  try {
    await runBetweenSyncRuns(async () => {
      await flushPendingEdits().catch(() => {});
      metricsService.discardSession();
      const database = deactivateTutorialDatabase();
      deactivated = true;
      await database?.close().catch(() => {});
    });
  } finally {
    if (deactivated) await emitChange({ available: true, reason: "tutorial" });
  }

  restoreEphemeral();
  await reloadLibraryViews();
}

function restoreEphemeral(): void {
  if (savedEphemeral) {
    useEphemeralStore.setState(savedEphemeral);
    savedEphemeral = null;
  }
}
