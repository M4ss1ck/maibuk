import { create } from "zustand";
import { getDatabase } from "@/lib/db";
import {
  createNoteRow,
  deleteNoteRow,
  reorderNoteRows,
  saveCollapsedHeadingsRow,
  toNote,
  updateNoteRow,
} from "@/features/notes/write";
import { STORE_VIEW } from "@/features/sync/change-feed";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import type {
  CreateNoteInput,
  Note,
  ReorderNoteItem,
  UpdateNoteInput,
} from "@/features/notes/types";

let readTicket = 0;
let appliedReadTicket = 0;
let writeEpoch = 0;

const NOTES_SELECT = 'SELECT * FROM notes ORDER BY pinned DESC, "order" ASC';

async function readNotes(): Promise<Note[]> {
  const db = await getDatabase();
  const rows = await db.select<Record<string, unknown>[]>(NOTES_SELECT);
  return rows.map(toNote);
}

type ReadOutcome = "applied" | "stale-read" | "stale-write";

function applyRead(ticket: number, epochAtIssue: number): ReadOutcome {
  if (ticket < appliedReadTicket) return "stale-read";
  if (writeEpoch !== epochAtIssue) return "stale-write";
  appliedReadTicket = ticket;
  return "applied";
}

async function readFreshNotes(): Promise<Note[] | null> {
  let ticket = ++readTicket;
  let epoch = writeEpoch;
  let notes = await readNotes();
  let outcome = applyRead(ticket, epoch);
  if (outcome === "stale-write") {
    ticket = ++readTicket;
    epoch = writeEpoch;
    notes = await readNotes();
    outcome = applyRead(ticket, epoch);
    if (outcome === "stale-write") appliedReadTicket = ticket;
  }
  if (outcome === "stale-read") {
    if (import.meta.env.DEV)
      console.debug("[notes] dropped stale read", { ticket, latest: appliedReadTicket });
    return null;
  }
  return notes;
}

function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.order - b.order;
  });
}

interface NoteStore {
  notes: Note[];
  currentNote: Note | null;
  isLoading: boolean;
  error: string | null;
  loadNotes: () => Promise<void>;
  loadNote: (id: string) => Promise<void>;
  refreshNotes: () => Promise<void>;
  createNote: (input: CreateNoteInput) => Promise<Note>;
  updateNote: (input: UpdateNoteInput) => Promise<Note | null>;
  deleteNote: (id: string) => Promise<void>;
  reorderNotes: (orderedItems: string[] | ReorderNoteItem[]) => Promise<void>;
  setCurrentNote: (note: Note | null) => void;
  saveCollapsedHeadings: (noteId: string, collapsedHeadings: string[]) => Promise<void>;
}

export const useNoteStore = create<NoteStore>((set) => ({
  notes: [],
  currentNote: null,
  isLoading: false,
  error: null,

  loadNotes: async () => {
    set({ isLoading: true, error: null });
    try {
      try {
        await flushPendingEdits();
      } catch (error) {
        console.error("Failed to save pending edits before loading notes:", error);
      }
      const notes = await readFreshNotes();
      if (!notes) {
        if (useNoteStore.getState().isLoading) set({ isLoading: false });
        return;
      }
      set({ notes, isLoading: false });
    } catch (error) {
      set({ error: String(error), isLoading: false });
    }
  },

  loadNote: async (id: string) => {
    set({ isLoading: true, error: null });
    try {
      const db = await getDatabase();
      const rows = await db.select<Record<string, unknown>[]>("SELECT * FROM notes WHERE id = ?", [
        id,
      ]);
      set({ currentNote: rows.length > 0 ? toNote(rows[0]) : null, isLoading: false });
    } catch (error) {
      set({ error: String(error), isLoading: false });
    }
  },

  refreshNotes: async () => {
    const notes = await readFreshNotes();
    if (!notes) return;
    set((state) => ({
      notes,
      currentNote: state.currentNote
        ? (notes.find((note) => note.id === state.currentNote?.id) ?? state.currentNote)
        : null,
    }));
  },

  createNote: async (input: CreateNoteInput) => {
    const note = await createNoteRow(input, "local", STORE_VIEW);

    writeEpoch++;
    set((state) => ({ notes: sortNotes([...state.notes, note]) }));
    return note;
  },

  updateNote: async (input: UpdateNoteInput) => {
    const updated = await updateNoteRow(input, "local", STORE_VIEW);
    if (!updated) return null;

    writeEpoch++;
    set((state) => ({
      notes: sortNotes(state.notes.map((n) => (n.id === updated.id ? updated : n))),
      currentNote: state.currentNote?.id === updated.id ? updated : state.currentNote,
    }));

    return updated;
  },

  deleteNote: async (id: string) => {
    await deleteNoteRow(id, "local", STORE_VIEW);

    writeEpoch++;
    set((state) => ({
      notes: state.notes.filter((n) => n.id !== id),
      currentNote: state.currentNote?.id === id ? null : state.currentNote,
    }));
  },

  reorderNotes: async (orderedItems: string[] | ReorderNoteItem[]) => {
    await reorderNoteRows(orderedItems, "local", STORE_VIEW);
    const notes = await readFreshNotes();
    if (!notes) return;
    set((state) => ({
      notes,
      currentNote: state.currentNote
        ? (notes.find((note) => note.id === state.currentNote?.id) ?? state.currentNote)
        : null,
    }));
  },

  saveCollapsedHeadings: async (noteId: string, collapsedHeadings: string[]) => {
    await saveCollapsedHeadingsRow(noteId, collapsedHeadings);

    set((state) => ({
      notes: state.notes.map((n) => (n.id === noteId ? { ...n, collapsedHeadings } : n)),
      currentNote:
        state.currentNote?.id === noteId
          ? { ...state.currentNote, collapsedHeadings }
          : state.currentNote,
    }));
  },

  setCurrentNote: (note: Note | null) => set({ currentNote: note }),
}));
