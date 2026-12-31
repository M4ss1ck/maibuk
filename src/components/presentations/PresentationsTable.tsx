import { NarrowTitle, narrowDateColumn } from "@/components/gallery/narrow-cells";
import { type Ref, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pin } from "lucide-react";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import { SlideImage } from "@/components/presentations/SlideImage";
import type { ItemAction } from "@/components/ui";
import { Select } from "@/components/ui/Select";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import { shortDate } from "@/components/gallery/short-date";
import { PRESENTATIONS_SORTS, type PresentationsSort } from "@/features/gallery";
import type { PresentationSummary } from "@/features/presentations/write";

const ROW_HEIGHT = 56;

interface PresentationsTableProps {
  presentations: readonly PresentationSummary[];
  books: readonly { id: string; title: string }[];
  sort: PresentationsSort;
  onSortChange: (sort: PresentationsSort) => void;
  onOpen: (presentation: PresentationSummary) => void;
  onAttach: (presentationId: string, bookId: string | null) => void;
  presentationActions: (presentation: PresentationSummary) => ItemAction[];
  handleRef?: Ref<DataTableHandle>;
}

export function PresentationsTable({
  presentations,
  books,
  sort,
  onSortChange,
  onOpen,
  onAttach,
  presentationActions,
  handleRef,
}: PresentationsTableProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const untitled = t("presentations.untitled");
  const bookTitleById = useMemo(() => new Map(books.map((book) => [book.id, book.title])), [books]);

  const columns = useMemo<DataTableColumnDef<PresentationSummary>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("presentations.columns.title"),
        value: (presentation) => presentation.title || untitled,
        width: 48,
        rich: true,
        cell: (presentation) => (
          <div className="flex w-full min-w-0 items-center gap-3">
            <div className="flex aspect-video w-16 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-muted ring-1 ring-border">
              {presentation.cover && (
                <SlideImage scene={presentation.cover} className="h-full w-full object-cover" />
              )}
            </div>
            <span className="truncate font-medium text-foreground">
              {presentation.title || untitled}
            </span>
            {presentation.pinned && (
              <Pin className="-ml-1 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            )}
          </div>
        ),
      },
      {
        id: "slides",
        kind: "number",
        header: t("presentations.columns.slides"),
        value: (presentation) => presentation.slideCount,
        width: 10,
        align: "end",
        cell: (presentation) => (
          <span className="text-muted-foreground">
            {presentation.slideCount.toLocaleString(language)}
          </span>
        ),
      },
      {
        id: "book",
        kind: "text",
        header: t("presentations.columns.book"),
        value: (presentation) => bookTitleById.get(presentation.bookId ?? "") ?? "",
        width: 20,
        control: true,
        cell: (presentation) => {
          if (books.length === 0) return null;
          return (
            <Select
              variant="cell"
              ariaLabel={t("presentations.bookFor", { title: presentation.title || untitled })}
              value={presentation.bookId ?? ""}
              onChange={(bookId) => onAttach(presentation.id, bookId === "" ? null : bookId)}
              options={[
                { value: "", label: t("presentations.noBook") },
                ...books.map((book) => ({ value: book.id, label: book.title })),
              ]}
            />
          );
        },
      },
      {
        id: "date",
        kind: "date",
        header: t("books.lastEdited"),
        value: (presentation) => presentation.updatedAt,
        width: 16,
        cell: (presentation) => (
          <span className="truncate text-muted-foreground">
            {new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
              new Date(presentation.updatedAt * 1000)
            )}
          </span>
        ),
      },
    ],
    [t, language, untitled, books, bookTitleById, onAttach]
  );

  const narrowColumns = useMemo<DataTableColumnDef<PresentationSummary>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("presentations.columns.title"),
        value: (presentation) => presentation.title || untitled,
        rich: true,
        cell: (presentation) => {
          const bookTitle = bookTitleById.get(presentation.bookId ?? "");
          const slides = t("presentations.slideCount", { count: presentation.slideCount });
          return (
            <div className="flex w-full min-w-0 items-center gap-3">
              <div className="flex aspect-video w-16 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-muted ring-1 ring-border">
                {presentation.cover && (
                  <SlideImage scene={presentation.cover} className="h-full w-full object-cover" />
                )}
              </div>
              <NarrowTitle
                title={presentation.title || untitled}
                pinned={presentation.pinned}
                secondLine={bookTitle === undefined ? slides : `${slides} · ${bookTitle}`}
              />
            </div>
          );
        },
      },
      narrowDateColumn<PresentationSummary>({
        header: t("books.lastEdited"),
        value: (presentation) => presentation.updatedAt,
        text: (presentation) => shortDate(new Date(presentation.updatedAt * 1000), language),
        fullDate: (presentation) =>
          new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
            new Date(presentation.updatedAt * 1000)
          ),
      }),
    ],
    [t, language, untitled, bookTitleById]
  );

  return (
    <GalleryTable
      tableId="gallery.presentations"
      label={t("presentations.collectionLabel")}
      columns={columns}
      narrowColumns={narrowColumns}
      rows={presentations}
      getRowId={(presentation) => presentation.id}
      rowHeight={ROW_HEIGHT}
      sort={sort}
      sorts={PRESENTATIONS_SORTS}
      onSortChange={onSortChange}
      onOpen={onOpen}
      rowActions={presentationActions}
      rowActionsLabel={(presentation) =>
        t("common.moreActionsFor", { title: presentation.title || untitled })
      }
      handleRef={handleRef}
    />
  );
}
