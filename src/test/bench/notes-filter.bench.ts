// @vitest-environment node
import { bench, describe } from "vitest";
import { filterNotes, sortNotesBy } from "@/components/notes/notes-list-model";
import type { NotesSidebarSort } from "@/components/notes/notes-list-model";
import { NOTES_FILTER_BENCH_CASES, notesFilterBenchNotes } from "@/test/support/notes-filter-bench";

const notes = notesFilterBenchNotes();

describe("notes filter", () => {
  for (const c of NOTES_FILTER_BENCH_CASES) {
    for (const sort of ["custom", "date-desc", "title-asc"] as const) {
      bench(`filter+sort: ${c.name} / ${sort}`, () => {
        sortNotesBy(filterNotes(notes, c.criteria), sort as NotesSidebarSort);
      });
    }
  }
});
