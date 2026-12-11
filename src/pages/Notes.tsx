import { useEffect, useState, useCallback } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ResizeHandle } from "@/components/ui";
import { useNoteStore } from "@/features/notes";
import type { SearchHandoff } from "@/features/search/types";
import { useSearchSwitchesStore } from "@/features/search/switches";
import type { Note, ReorderNoteItem, UpdateNoteInput } from "@/features/notes";
import { useBookStore } from "@/features/books/store";
import { requestEditorReveal } from "@/features/plugins/editor-host";
import type { PluginRevealRange } from "@/features/plugins/types";
import { NotesList, NoteEditor, EmptyNotes } from "@/components/notes";
import { SpinnerIcon } from "@/components/icons";
import { DictationBar } from "@/components/dictation";
import { duplicateNoteInput } from "@/components/notes/notes-list-model";
import { useSettingsStore } from "@/features/settings/store";
import { SIDE_PANEL_MAX_WIDTH, SIDE_PANEL_MIN_WIDTH } from "@/features/settings/types";
import { useShortcuts } from "@/lib/shortcuts";
import { droppedTextToEditorHtml } from "@/features/markdown";
import type { DroppedTextFile } from "@/hooks/useTextFileDrop";
import type { ListDropTarget } from "@/lib/drop-target";

const PAINT_WAIT_LIMIT_MS = 100;

function afterNextPaint(run: () => void): () => void {
  let timer = 0;
  const frame = requestAnimationFrame(() => {
    clearTimeout(fallback);
    timer = window.setTimeout(run, 0);
  });
  const fallback = window.setTimeout(() => {
    cancelAnimationFrame(frame);
    run();
  }, PAINT_WAIT_LIMIT_MS);
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(fallback);
    clearTimeout(timer);
  };
}

export function Notes() {
  const { t } = useTranslation();
  const notes = useNoteStore((s) => s.notes);
  const currentNote = useNoteStore((s) => s.currentNote);
  const loadNotes = useNoteStore((s) => s.loadNotes);
  const loadNote = useNoteStore((s) => s.loadNote);
  const createNote = useNoteStore((s) => s.createNote);
  const updateNote = useNoteStore((s) => s.updateNote);
  const deleteNote = useNoteStore((s) => s.deleteNote);
  const reorderNotes = useNoteStore((s) => s.reorderNotes);
  const setCurrentNote = useNoteStore((s) => s.setCurrentNote);
  const books = useBookStore((s) => s.books);
  const loadBooks = useBookStore((s) => s.loadBooks);
  const notesSidebarWidth = useSettingsStore((s) => s.notesSidebarWidth);
  const setNotesSidebarWidth = useSettingsStore((s) => s.setNotesSidebarWidth);
  const lastNoteId = useSettingsStore((s) => s.lastNoteId);
  const setLastNoteId = useSettingsStore((s) => s.setLastNoteId);
  const location = useLocation();
  const navigate = useNavigate();
  const { noteId } = useParams();
  const hasPendingHeadingScroll = Boolean(
    (location.state as { scrollToHeadingId?: string } | null)?.scrollToHeadingId
  );
  const [returnTarget, setReturnTarget] = useState<{
    to: string;
    label: string;
  } | null>(null);
  const [openedNoteId, setOpenedNoteId] = useState<string | null>(null);
  const isOpening = Boolean(noteId) && openedNoteId !== noteId;
  const openNote = isOpening ? null : currentNote;
  const [titleBarSlot, setTitleBarSlot] = useState<HTMLElement | null>(null);
  const [findHandoff, setFindHandoff] = useState<{
    noteId: string;
    handoff: SearchHandoff;
  } | null>(null);

  const getBookLanguage = useCallback(
    (bookId?: string | null) => books.find((book) => book.id === bookId)?.language,
    [books]
  );

  useEffect(() => {
    void loadNotes();
    void loadBooks();
  }, [loadNotes, loadBooks]);

  useEffect(() => {
    const state = location.state as {
      returnTo?: string;
      returnLabel?: string;
    } | null;
    if (state?.returnTo) {
      setReturnTarget({ to: state.returnTo, label: state.returnLabel ?? "" });
    }
  }, [location.state]);

  useEffect(() => {
    if (!noteId) return;
    let moved = false;
    const cancelWait = afterNextPaint(() => {
      void loadNote(noteId).then(() => {
        if (moved) return;
        if (useNoteStore.getState().currentNote?.id !== noteId) {
          navigate("/notes", { replace: true });
          return;
        }
        setOpenedNoteId(noteId);
        setLastNoteId(noteId);
      });
    });
    return () => {
      moved = true;
      cancelWait();
      setOpenedNoteId(null);
    };
  }, [noteId, loadNote, navigate, setLastNoteId]);

  useEffect(() => {
    if (!noteId) return;
    if (openNote?.id !== noteId) return;
    const scrollToHeadingId = (location.state as { scrollToHeadingId?: string } | null)
      ?.scrollToHeadingId;
    if (!scrollToHeadingId) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById(scrollToHeadingId)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
  }, [location.key, openNote?.id]);

  useEffect(() => {
    if (!noteId) return;
    if (openNote?.id !== noteId) return;
    const reveal = (location.state as { reveal?: PluginRevealRange } | null)?.reveal;
    if (!reveal) return;
    requestEditorReveal({ kind: "note", id: noteId }, reveal);
  }, [location.key, location.state, noteId, openNote?.id]);

  useEffect(() => {
    if (!noteId) return;
    if (openNote?.id !== noteId) return;
    const handoff = (location.state as { searchHandoff?: SearchHandoff } | null)?.searchHandoff;
    if (!handoff) return;
    useSearchSwitchesStore.setState({
      matchCase: handoff.matchCase,
      wholeWord: handoff.wholeWord,
      regex: handoff.regex,
    });
    setFindHandoff({ noteId, handoff });
    const { searchHandoff: _consumed, ...rest } = (location.state as Record<string, unknown>) ?? {};
    navigate(location.pathname, {
      replace: true,
      state: Object.keys(rest).length > 0 ? rest : null,
    });
  }, [location.state, location.pathname, noteId, openNote?.id, navigate]);

  const handleHandoffApplied = useCallback(() => setFindHandoff(null), []);
  useEffect(() => {
    if (findHandoff && openNote && openNote.id !== findHandoff.noteId) {
      setFindHandoff(null);
    }
  }, [findHandoff, openNote]);

  useShortcuts([
    {
      id: "common.back",
      onTrigger: () => {
        navigate(returnTarget?.to ?? "/notes");
      },
    },
  ]);

  const handleCreateNote = async (bookId?: string | null) => {
    const note = await createNote({
      title: "",
      bookId: bookId ?? null,
      language: getBookLanguage(bookId),
    });
    setCurrentNote(note);
    setLastNoteId(note.id);
  };

  const handleSelectNote = (note: Note) => {
    setCurrentNote(note);
    setLastNoteId(note.id);
  };

  const handleSave = (input: UpdateNoteInput) => updateNote(input);

  const handleDelete = async (id: string) => {
    await deleteNote(id);
    if (lastNoteId === id) {
      setLastNoteId(null);
    }
  };

  const handleReassignNoteBook = (noteId: string, bookId: string | null) => {
    void updateNote({ id: noteId, bookId });
  };

  const handleImportFiles = async (files: DroppedTextFile[], target: ListDropTarget | null) => {
    const created: Note[] = [];
    for (const file of files) {
      created.push(
        await createNote({
          title: file.stem.trim() || "Untitled",
          content: droppedTextToEditorHtml(file.text, file.extension),
        })
      );
    }
    if (created.length === 0) return;

    if (target) {
      const existing = useNoteStore
        .getState()
        .notes.filter((note) => !created.some((c) => c.id === note.id));
      const items: ReorderNoteItem[] = existing.map((note) => ({
        id: note.id,
        pinned: note.pinned,
      }));
      const targetIndex = items.findIndex((item) => item.id === target.id);
      const insertAt =
        targetIndex === -1
          ? items.length
          : target.placement === "after"
            ? targetIndex + 1
            : targetIndex;
      items.splice(insertAt, 0, ...created.map((note) => ({ id: note.id, pinned: false })));
      await reorderNotes(items);
    }

    const lastNote = created[created.length - 1];
    setCurrentNote(lastNote);
    setLastNoteId(lastNote.id);
  };

  const handleDuplicateNote = async (note: Note) => {
    const duplicated = await createNote(duplicateNoteInput(note));
    setCurrentNote(duplicated);
    setLastNoteId(duplicated.id);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div ref={setTitleBarSlot} className={openNote ? "contents" : "hidden"} />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <section
          data-focus-pane="notes-sidebar"
          tabIndex={-1}
          aria-label={t("panes.notesSidebar")}
          className={`h-full relative shrink-0 max-w-full ${openNote || isOpening ? "hidden md:flex" : "flex"} flex-col`}
          style={{ width: `${notesSidebarWidth}px` }}
        >
          <NotesList
            notes={notes}
            books={books}
            currentNoteId={isOpening ? (noteId ?? null) : (currentNote?.id ?? null)}
            onSelectNote={handleSelectNote}
            onCreateNote={handleCreateNote}
            onReorderNotes={reorderNotes}
            onReassignNoteBook={handleReassignNoteBook}
            onDeleteNote={handleDelete}
            onDuplicateNote={handleDuplicateNote}
            onRenameNote={(id, title) => updateNote({ id, title })}
            onImportFiles={handleImportFiles}
          />
          <ResizeHandle
            side="right"
            value={notesSidebarWidth}
            min={SIDE_PANEL_MIN_WIDTH}
            max={SIDE_PANEL_MAX_WIDTH}
            onResize={setNotesSidebarWidth}
            label={t("nav.resizeNotesSidebar")}
            className="hidden md:block"
          />
        </section>
        <main
          className={`flex-1 min-w-0 ${openNote || isOpening ? "flex" : "hidden md:flex"} flex-col`}
          data-focus-pane="notes-content"
          tabIndex={-1}
          aria-label={t("panes.notesContent")}
        >
          {isOpening ? (
            <div
              role="status"
              className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
            >
              <SpinnerIcon className="size-4 animate-spin text-primary" />
              {t("notes.loading")}
            </div>
          ) : openNote ? (
            <NoteEditor
              key={openNote.id}
              note={openNote}
              onSave={handleSave}
              onReturnToBook={returnTarget ? () => navigate(returnTarget.to) : undefined}
              returnLabel={returnTarget?.label}
              suppressRestore={hasPendingHeadingScroll}
              titleBarContainer={titleBarSlot}
              findHandoff={findHandoff?.noteId === openNote.id ? findHandoff.handoff : null}
              onHandoffApplied={handleHandoffApplied}
            />
          ) : (
            <EmptyNotes onCreateNote={handleCreateNote} onBack={() => navigate("/notes")} />
          )}
        </main>
      </div>

      <DictationBar />
    </div>
  );
}
