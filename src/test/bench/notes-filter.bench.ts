// @vitest-environment node
import { describe, test } from "vitest";
import { filterNotes, sortNotesBy } from "@/components/notes/notes-list-model";
import type { NotesSidebarSort } from "@/components/notes/notes-list-model";
import { NOTES_FILTER_BENCH_CASES, notesFilterBenchNotes } from "@/test/support/notes-filter-bench";

const notes = notesFilterBenchNotes();

describe("notes filter", () => {
  for (const c of NOTES_FILTER_BENCH_CASES) {
    for (const sort of ["custom", "date-desc", "title-asc"] as const) {
      const name = `filter+sort: ${c.name} / ${sort}`;
      test(name, async ({ bench }) => {
        await bench(name, () => {
          sortNotesBy(filterNotes(notes, c.criteria), sort as NotesSidebarSort);
        }).run();
      });
    }
  }
});
