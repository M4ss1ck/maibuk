import { narrowDateColumn } from "@/components/gallery/narrow-cells";
import { type Ref, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "react-aria-components";
import { ChevronDown } from "lucide-react";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import { MaibukLogo } from "@/components/icons";
import { KeyboardShortcut } from "@/components/ui";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import {
  BookStatusMenu,
  bookStatusIcons,
  bookStatusTextColors,
} from "@/components/project/BookStatusMenu";
import { formatDate } from "@/components/project/BookCard";
import { shortDate } from "@/components/gallery/short-date";
import type { Book, BookStatus } from "@/features/books/types";
import { BOOKS_SORTS, type BooksSort } from "@/features/gallery";
import { usePluginItemMenuActions } from "@/hooks/usePluginItemMenuActions";

const MIN_WIDTHS = { status: 164, date: 140 };
const ROW_HEIGHT = 58;

interface BooksTableProps {
  books: readonly Book[];
  sort: BooksSort;
  onSortChange: (sort: BooksSort) => void;
  onOpen: (book: Book) => void;
  onStatusChange: (book: Book, status: BookStatus) => void;
  handleRef?: Ref<DataTableHandle>;
}

function editedAt(book: Book): Date {
  return book.contentUpdatedAt ?? book.updatedAt;
}

function BookTitleCell({
  book,
  secondLine,
  narrow = false,
}: {
  book: Book;
  secondLine: string;
  narrow?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-[42px] w-[28px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-muted">
        {book.coverImagePath ? (
          <img
            src={book.coverImagePath}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        ) : (
          <MaibukLogo className="h-[18px] w-[18px] text-primary opacity-85" />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate font-medium text-foreground">{book.title}</div>
        <div
          className={`truncate text-muted-foreground ${narrow ? "mt-0.5 text-xs leading-4" : "text-[13px] leading-[18px]"}`}
        >
          {secondLine}
        </div>
      </div>
    </div>
  );
}

function BookStatusCell({
  book,
  onStatusChange,
}: {
  book: Book;
  onStatusChange: (status: BookStatus) => void;
}) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const StatusIcon = bookStatusIcons[book.status];
  const statusLabel = t(`common.${book.status}`);
  return (
    <>
      <Button
        ref={triggerRef}
        aria-label={`${statusLabel}, ${t("books.changeStatus", { title: book.title })}`}
        onPress={() => setIsOpen(true)}
        className="-ml-2 inline-flex h-8 min-w-0 items-center gap-[7px] rounded-lg px-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:h-11"
      >
        <StatusIcon
          className={`h-[15px] w-[15px] shrink-0 ${bookStatusTextColors[book.status]}`}
          aria-hidden="true"
        />
        <span className="truncate text-foreground">{statusLabel}</span>
        <ChevronDown
          className="h-[13px] w-[13px] shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </Button>
      <BookStatusMenu
        title={book.title}
        status={book.status}
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        onStatusChange={onStatusChange}
      />
    </>
  );
}

export function BooksTable({
  books,
  sort,
  onSortChange,
  onOpen,
  onStatusChange,
  handleRef,
}: BooksTableProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const buildPluginActions = usePluginItemMenuActions("book");
  const rowActions = (book: Book) => buildPluginActions({ kind: "book", id: book.id });
  const hasRowActions = books.some((book) => rowActions(book).length > 0);
  const numberByBook = useMemo(
    () => new Map(books.map((book, index) => [book.id, index + 1])),
    [books]
  );

  const columns = useMemo<DataTableColumnDef<Book>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("books.columns.title"),
        value: (book) => book.title,
        width: 50,
        rich: true,
        cell: (book) => <BookTitleCell book={book} secondLine={book.authorName} />,
      },
      {
        id: "status",
        kind: "text",
        header: t("books.columns.status"),
        value: (book) => t(`common.${book.status}`),
        width: 15,
        control: true,
        cell: (book) => (
          <BookStatusCell book={book} onStatusChange={(next) => onStatusChange(book, next)} />
        ),
      },
      {
        id: "words",
        kind: "number",
        header: t("books.columns.words"),
        value: (book) => book.wordCount,
        width: 12,
        align: "end",
        cell: (book) => (
          <span className="text-muted-foreground">{book.wordCount.toLocaleString(language)}</span>
        ),
      },
      {
        id: "date",
        kind: "date",
        header: t("books.lastEdited"),
        value: (book) => (book.contentUpdatedAt ?? book.updatedAt).getTime(),
        width: 17,
        cell: (book) => (
          <span className="text-muted-foreground">
            {formatDate(book.contentUpdatedAt ?? book.updatedAt, language)}
          </span>
        ),
      },
      {
        id: "hint",
        kind: "text",
        header: t("books.columns.shortcut"),
        headerHidden: true,
        sortable: false,
        width: 6,
        align: "end",
        cell: (book) => {
          const number = numberByBook.get(book.id);
          if (number === undefined || number > 9) return null;
          return (
            <KeyboardShortcut
              className="[&_kbd]:bg-card"
              shortcut={{ groups: [[String(number)]], isSequence: false }}
            />
          );
        },
      },
    ],
    [t, language, numberByBook, onStatusChange]
  );

  const narrowColumns = useMemo<DataTableColumnDef<Book>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("books.columns.title"),
        value: (book) => book.title,
        rich: true,
        cell: (book) => (
          <BookTitleCell
            book={book}
            narrow
            secondLine={`${t(`common.${book.status}`)} · ${t("gallery.narrow.words", {
              count: book.wordCount,
              formatted: book.wordCount.toLocaleString(language),
            })}`}
          />
        ),
      },
      narrowDateColumn<Book>({
        header: t("books.lastEdited"),
        value: (book) => editedAt(book).getTime(),
        text: (book) => shortDate(editedAt(book), language),
        fullDate: (book) => formatDate(editedAt(book), language),
      }),
    ],
    [t, language]
  );

  return (
    <GalleryTable
      tableId="gallery.books"
      label={t("books.collectionLabel")}
      columns={columns}
      narrowColumns={narrowColumns}
      minWidths={MIN_WIDTHS}
      rows={books}
      getRowId={(book) => book.id}
      rowHeight={ROW_HEIGHT}
      sort={sort}
      sorts={BOOKS_SORTS}
      onSortChange={onSortChange}
      onOpen={onOpen}
      rowActions={hasRowActions ? rowActions : undefined}
      actionsColumn={false}
      handleRef={handleRef}
    />
  );
}
