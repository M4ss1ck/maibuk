import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GridListItem } from "react-aria-components/GridList";
import { Button } from "react-aria-components";
import { ChevronDown } from "lucide-react";
import { ItemActionsMenu, KeyboardShortcut } from "@/components/ui";
import { MaibukLogo } from "@/components/icons";
import {
  BookStatusMenu,
  bookStatusColors,
  bookStatusIcons,
} from "@/components/project/BookStatusMenu";
import type { Book, BookStatus } from "@/features/books/types";
import { useBookItemControls } from "@/hooks/useBookItemControls";

interface BookCardProps {
  book: Book;
  index?: number;
  onPress: () => void;
  onStatusChange: (status: BookStatus) => void;
}

export const formatDate = (date: Date, language: string) =>
  new Intl.DateTimeFormat(language, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

interface BookCardFaceProps {
  book: Book;
  statusControl?: ReactNode;
  fill?: boolean;
}

export function BookCardFace({ book, statusControl, fill = false }: BookCardFaceProps) {
  const { t, i18n } = useTranslation();
  const statusLabel = t(`common.${book.status}`);
  const isArchived = book.status === "archived";

  return (
    <div className={fill ? "flex h-full min-h-0 flex-col" : ""}>
      <div
        className={`${
          fill ? "min-h-0 flex-1" : "aspect-2/3"
        } bg-linear-to-br from-muted/80 via-muted/40 to-background flex items-center justify-center ${
          isArchived ? "opacity-60" : ""
        }`}
      >
        {book.coverImagePath ? (
          <img
            src={book.coverImagePath}
            alt={book.title}
            draggable={false}
            className="w-full h-full object-cover"
          />
        ) : (
          <MaibukLogo className="w-16 h-16 text-primary opacity-85" />
        )}
      </div>

      <div className="p-4">
        <h2 className="font-semibold text-lg truncate text-foreground">{book.title}</h2>
        <p className="text-sm text-muted-foreground truncate">{book.authorName}</p>

        <div className="flex items-center justify-between mt-3 flex-wrap gap-2">
          {statusControl}
          <span
            className={`text-xs px-2 py-1 rounded-full capitalize ${
              statusControl ? "pointer-coarse:hidden" : ""
            } ${bookStatusColors[book.status]}`}
          >
            {statusLabel}
          </span>
          <span className="text-xs text-muted-foreground">
            {book.wordCount.toLocaleString()} {t("common.words")}
          </span>
        </div>

        <p className="text-xs text-muted-foreground mt-2">
          {t("books.lastEdited")}{" "}
          {formatDate(book.contentUpdatedAt ?? book.updatedAt, i18n.language)}
        </p>
      </div>
    </div>
  );
}

export function BookCard({ book, index = 0, onPress, onStatusChange }: BookCardProps) {
  const { t } = useTranslation();
  const controls = useBookItemControls(book);
  const StatusIcon = bookStatusIcons[book.status];
  const statusLabel = t(`common.${book.status}`);

  const indexHint = index < 9 ? index + 1 : undefined;

  return (
    <GridListItem
      id={book.id}
      ref={controls.cardRef}
      textValue={book.title}
      onPress={onPress}
      style={{ "--delay": `${index * 60}ms` } as React.CSSProperties}
      className={({ isFocusVisible, isFocused, isHovered, isPressed }) =>
        `book-card-enter group relative flex cursor-pointer flex-col bg-card border rounded-xl overflow-hidden transition-all duration-200 text-left w-full ${
          isFocusVisible
            ? "ring-2 ring-primary ring-offset-2"
            : isFocused
              ? "border-primary ring-1 ring-primary/30"
              : "border-border"
        } ${isHovered || isPressed ? "shadow-lg" : ""}`
      }
    >
      {indexHint ? (
        <KeyboardShortcut
          shortcut={{ groups: [[String(indexHint)]], isSequence: false }}
          className="absolute left-2 top-2 z-10"
        />
      ) : null}

      <Button
        ref={controls.cornerRef}
        aria-label={t("books.changeStatus", { title: book.title })}
        onPress={() => controls.openStatus("corner")}
        className={`absolute right-2 top-2 z-10 inline-flex items-center gap-0.5 rounded-md bg-card/80 p-1.5 text-muted-foreground opacity-0 backdrop-blur-sm transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:hidden ${controls.isStatusOpen && controls.statusAnchor === "corner" ? "opacity-100" : ""}`}
      >
        <StatusIcon className="h-4 w-4" />
        <ChevronDown className="h-3 w-3" />
      </Button>

      <BookStatusMenu
        title={book.title}
        status={book.status}
        triggerRef={controls.statusTriggerRef}
        isOpen={controls.isStatusOpen}
        onOpenChange={controls.setIsStatusOpen}
        placement={controls.statusPlacement}
        onStatusChange={onStatusChange}
      />

      <div
        ref={controls.setOwnerRef}
        {...controls.itemProps}
        className="flex flex-col pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <BookCardFace
          book={book}
          statusControl={
            <Button
              ref={controls.pillRef}
              aria-label={`${statusLabel}, ${t("books.changeStatus", { title: book.title })}`}
              onPress={() => controls.openStatus("pill")}
              className={`hidden items-center gap-1 rounded-full px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:inline-flex ${bookStatusColors[book.status]}`}
            >
              <StatusIcon className="h-3 w-3" aria-hidden="true" />
              <span className="capitalize">{statusLabel}</span>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </Button>
          }
        />
      </div>
      {controls.hasActions && (
        <>
          <div
            ref={controls.menuAnchorRef}
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-0.5 h-10 w-10"
          />
          <ItemActionsMenu
            anchorRef={controls.menuAnchorRef}
            label={t("common.moreActionsFor", { title: book.title })}
            actions={controls.actions}
            isOpen={controls.isMenuOpen}
            onOpenChange={controls.setIsMenuOpen}
            className="absolute right-2 top-0.5 z-10 hidden bg-card/80 backdrop-blur-sm pointer-coarse:inline-flex"
          />
        </>
      )}
    </GridListItem>
  );
}
