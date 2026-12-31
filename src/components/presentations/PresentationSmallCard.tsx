import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GridListItem } from "react-aria-components/GridList";
import { BookOpen, Pin } from "lucide-react";
import { bookMoveAction } from "@/components/gallery/book-move-action";
import { SlideImage } from "@/components/presentations/SlideImage";
import { ItemActionsMenu } from "@/components/ui";
import type { ItemAction } from "@/components/ui";
import type { PresentationSummary } from "@/features/presentations/write";
import { useItemCommands } from "@/hooks/useItemCommands";
import { useItemContextMenu } from "@/hooks/useItemContextMenu";

interface PresentationSmallCardProps {
  presentation: PresentationSummary;
  books: readonly { id: string; title: string }[];
  onOpen: () => void;
  onAttach: (bookId: string | null) => void;
  actions: ItemAction[];
  tutorialAnchor?: string;
}

export function PresentationSmallCard({
  presentation,
  books,
  onOpen,
  onAttach,
  actions,
  tutorialAnchor,
}: PresentationSmallCardProps) {
  const { t } = useTranslation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const title = presentation.title || t("presentations.untitled");
  const menuActions: ItemAction[] = [
    ...actions,
    ...(books.length > 0
      ? [
          bookMoveAction({
            id: "book",
            label: t("presentations.columns.book"),
            icon: BookOpen,
            noneLabel: t("presentations.noBook"),
            books,
            currentBookId: presentation.bookId,
            onMove: onAttach,
          }),
        ]
      : []),
  ];
  const hasActions = menuActions.length > 0;
  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: () => setIsMenuOpen(true),
    isDisabled: !hasActions,
    anchorRef: menuAnchorRef,
  });
  useItemCommands(cardRef, menuActions);

  return (
    <GridListItem
      id={presentation.id}
      ref={cardRef}
      textValue={title}
      data-tutorial={tutorialAnchor}
      onAction={onOpen}
      className={({ isFocusVisible, isHovered, isPressed }) =>
        `relative cursor-pointer rounded-lg text-left outline-none ${
          isFocusVisible ? "ring-2 ring-primary ring-offset-2" : ""
        } ${isHovered || isPressed ? "[&_[data-thumb]]:shadow-lg" : ""}`
      }
    >
      <div
        ref={setOwnerRef}
        {...itemProps}
        className="relative flex min-w-0 flex-col pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <div
          data-thumb=""
          className="flex aspect-video items-center justify-center overflow-hidden rounded-md bg-muted ring-1 ring-border transition-shadow"
        >
          {presentation.cover && (
            <SlideImage scene={presentation.cover} className="max-h-full max-w-full" />
          )}
        </div>
        <div className="mt-2 flex min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="truncate text-[13px] leading-[18px] font-medium text-foreground">
                {title}
              </h2>
              {presentation.pinned && (
                <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              )}
            </div>
            <p className="text-xs leading-4 text-muted-foreground">
              {t("presentations.slideCount", { count: presentation.slideCount })}
            </p>
          </div>
          {hasActions && (
            <>
              <div
                ref={menuAnchorRef}
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-[calc(100%-2rem)] size-11"
              />
              <ItemActionsMenu
                anchorRef={menuAnchorRef}
                label={t("common.moreActionsFor", { title })}
                actions={menuActions}
                isOpen={isMenuOpen}
                onOpenChange={setIsMenuOpen}
                className="inline-flex size-8 shrink-0 pointer-coarse:size-11"
              />
            </>
          )}
        </div>
      </div>
    </GridListItem>
  );
}
