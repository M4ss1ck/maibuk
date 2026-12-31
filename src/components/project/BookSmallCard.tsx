import { useTranslation } from "react-i18next";
import { GridListItem } from "react-aria-components/GridList";
import { Button } from "react-aria-components";
import { ItemActionsMenu, KeyboardShortcut } from "@/components/ui";
import { MaibukLogo } from "@/components/icons";
import {
  BookStatusMenu,
  bookStatusIcons,
  bookStatusTextColors,
} from "@/components/project/BookStatusMenu";
import type { Book, BookStatus } from "@/features/books/types";
import { useBookItemControls } from "@/hooks/useBookItemControls";

interface BookSmallCardProps {
  book: Book;
  index?: number;
  onPress: () => void;
  onStatusChange: (status: BookStatus) => void;
}

export function BookSmallCard({ book, index = 0, onPress, onStatusChange }: BookSmallCardProps) {
  const { t, i18n } = useTranslation();
  const controls = useBookItemControls(book);
  const StatusIcon = bookStatusIcons[book.status];
  const statusLabel = t(`common.${book.status}`);
  const isArchived = book.status === "archived";
  const words = `${book.wordCount.toLocaleString(i18n.language)} ${t("common.words")}`;
  const indexHint = index < 9 ? index + 1 : undefined;

  return (
    <GridListItem
      id={book.id}
      ref={controls.cardRef}
      textValue={book.title}
      onAction={onPress}
      className={({ isFocusVisible }) =>
        `group relative flex min-w-0 cursor-pointer flex-col rounded-lg text-left outline-none ${
          isFocusVisible ? "ring-2 ring-primary ring-offset-2" : ""
        }`
      }
    >
      {indexHint ? (
        <KeyboardShortcut
          shortcut={{ groups: [[String(indexHint)]], isSequence: false }}
          className="absolute left-1.5 top-1.5 z-10"
        />
      ) : null}

      <div
        ref={controls.setOwnerRef}
        {...controls.itemProps}
        className="flex min-w-0 flex-col pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <div className="relative aspect-2/3 flex items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          {book.coverImagePath ? (
            <img
              src={book.coverImagePath}
              alt={book.title}
              draggable={false}
              className={`h-full w-full object-cover ${isArchived ? "opacity-60" : ""}`}
            />
          ) : (
            <MaibukLogo className="size-10 text-primary opacity-85" />
          )}
        </div>

        <h2 className="mt-2 truncate text-[13px] leading-[18px] font-medium text-foreground">
          {book.title}
        </h2>
        <Button
          ref={controls.pillRef}
          aria-label={`${statusLabel}, ${words}, ${t("books.changeStatus", { title: book.title })}`}
          onPress={() => controls.openStatus("pill")}
          className="relative mt-0.5 flex min-w-0 max-w-full items-center self-start gap-1.5 rounded text-left text-xs leading-4 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:self-stretch pointer-coarse:after:absolute pointer-coarse:after:-inset-y-3.5 pointer-coarse:after:inset-x-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <StatusIcon
            className={`size-3 shrink-0 ${bookStatusTextColors[book.status]}`}
            aria-hidden="true"
          />
          <span className="truncate">{words}</span>
        </Button>
      </div>

      <BookStatusMenu
        title={book.title}
        status={book.status}
        triggerRef={controls.statusTriggerRef}
        isOpen={controls.isStatusOpen}
        onOpenChange={controls.setIsStatusOpen}
        placement={controls.statusPlacement}
        onStatusChange={onStatusChange}
      />

      {controls.hasActions && (
        <ItemActionsMenu
          anchorRef={controls.menuAnchorRef}
          label={t("common.moreActionsFor", { title: book.title })}
          actions={controls.actions}
          isOpen={controls.isMenuOpen}
          onOpenChange={controls.setIsMenuOpen}
          className="hidden"
        />
      )}
    </GridListItem>
  );
}
