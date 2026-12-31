import { NarrowTitle, narrowDateColumn } from "@/components/gallery/narrow-cells";
import { type Ref, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pin } from "lucide-react";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import type { ItemAction } from "@/components/ui";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import { notePreviewText } from "@/components/notes/notes-list-model";
import { NoteTagsRow } from "@/components/notes/NoteTagsRow";
import { noteFullDate, timeAgo } from "@/components/notes/timeAgo";
import type { Note } from "@/features/notes";
import { NOTES_SORTS, type NotesGallerySort } from "@/features/gallery";

const MIN_WIDTHS = { date: 122 };
const ROW_HEIGHT = 44;

interface NotesTableProps {
  notes: readonly Note[];
  bookTitleById: ReadonlyMap<string, string>;
  sort: NotesGallerySort;
  onSortChange: (sort: NotesGallerySort) => void;
  onOpen: (note: Note) => void;
  noteActions: (note: Note) => ItemAction[];
  handleRef?: Ref<DataTableHandle>;
}

export function NotesTable({
  notes,
  bookTitleById,
  sort,
  onSortChange,
  onOpen,
  noteActions,
  handleRef,
}: NotesTableProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const untitled = t("notes.untitled");
  const firstId = notes[0]?.id;

  const columns = useMemo<DataTableColumnDef<Note>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("notes.columns.title"),
        value: (note) => note.title || untitled,
        width: 49,
        rich: true,
        cell: (note) => {
          const preview = notePreviewText(note.content);
          return (
            <div
              className="flex w-full min-w-0 items-center gap-2"
              data-tutorial={note.id === firstId ? "notes.card" : undefined}
            >
              <span className="truncate font-medium text-foreground">{note.title || untitled}</span>
              {note.pinned && <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
              {preview !== "" && (
                <span className="ml-1 flex-[1_1_40%] truncate text-muted-foreground">
                  {preview}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "book",
        kind: "text",
        header: t("notes.columns.book"),
        value: (note) => (note.bookId ? (bookTitleById.get(note.bookId) ?? "") : ""),
        width: 15,
        cell: (note) => (
          <span className="truncate text-muted-foreground">
            {note.bookId ? (bookTitleById.get(note.bookId) ?? "") : ""}
          </span>
        ),
      },
      {
        id: "tags",
        kind: "text",
        header: t("notes.columns.tags"),
        value: (note) => note.tags.join(", "),
        width: 17,
        rich: true,
        sortable: false,
        cell: (note) =>
          note.tags.length === 0 ? null : (
            <div className="w-full min-w-0 overflow-hidden" title={note.tags.join(", ")}>
              <NoteTagsRow tags={note.tags} look="table" interactiveOverflow={false} />
            </div>
          ),
      },
      {
        id: "date",
        kind: "date",
        header: t("books.lastEdited"),
        value: (note) => note.contentUpdatedAt,
        width: 13,
        cell: (note) => (
          <span
            className="truncate text-muted-foreground"
            title={noteFullDate(note.contentUpdatedAt, language)}
          >
            {timeAgo(note.contentUpdatedAt, language, t)}
          </span>
        ),
      },
    ],
    [t, language, untitled, firstId, bookTitleById]
  );

  const narrowColumns = useMemo<DataTableColumnDef<Note>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("notes.columns.title"),
        value: (note) => note.title || untitled,
        rich: true,
        cell: (note) => {
          return (
            <div
              className="flex w-full min-w-0 items-center"
              data-tutorial={note.id === firstId ? "notes.card" : undefined}
            >
              <NarrowTitle
                title={note.title || untitled}
                pinned={note.pinned}
                secondLine={notePreviewText(note.content)}
              />
            </div>
          );
        },
      },
      narrowDateColumn<Note>({
        header: t("books.lastEdited"),
        value: (note) => note.contentUpdatedAt,
        text: (note) => timeAgo(note.contentUpdatedAt, language, t),
        fullDate: (note) => noteFullDate(note.contentUpdatedAt, language),
        width: 108,
      }),
    ],
    [t, language, untitled, firstId]
  );

  return (
    <GalleryTable
      tableId="gallery.notes"
      label={t("notes.collectionLabel")}
      columns={columns}
      narrowColumns={narrowColumns}
      minWidths={MIN_WIDTHS}
      rows={notes}
      getRowId={(note) => note.id}
      rowHeight={ROW_HEIGHT}
      sort={sort}
      sorts={NOTES_SORTS}
      onSortChange={onSortChange}
      onOpen={onOpen}
      rowActions={noteActions}
      rowActionsLabel={(note) => t("common.moreActionsFor", { title: note.title || untitled })}
      handleRef={handleRef}
    />
  );
}
