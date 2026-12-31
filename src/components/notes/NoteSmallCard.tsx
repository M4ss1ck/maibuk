import { memo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GridListItem } from "react-aria-components/GridList";
import { Pin } from "lucide-react";
import type { Note } from "@/features/notes";
import { noteFullDate, timeAgo } from "@/components/notes/timeAgo";
import { ItemActionsMenu, Tooltip } from "@/components/ui";
import type { ItemAction } from "@/components/ui";
import { useItemContextMenu } from "@/hooks/useItemContextMenu";
import { useItemCommands } from "@/hooks/useItemCommands";

interface NoteSmallCardProps {
  note: Note;
  onClick: () => void;
  actions?: ItemAction[];
  tutorialAnchor?: string;
}

export const NoteSmallCard = memo(function NoteSmallCard({
  note,
  onClick,
  actions = [],
  tutorialAnchor,
}: NoteSmallCardProps) {
  const { t, i18n } = useTranslation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const title = note.title || t("notes.untitled");
  const hasActions = actions.length > 0;
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: () => setIsMenuOpen(true),
    isDisabled: !hasActions,
    anchorRef: menuAnchorRef,
  });
  useItemCommands(cardRef, actions);

  return (
    <GridListItem
      id={note.id}
      ref={cardRef}
      textValue={title}
      data-tutorial={tutorialAnchor}
      onAction={onClick}
      className={({ isFocusVisible, isHovered, isPressed }) =>
        `relative h-24 cursor-pointer overflow-hidden rounded-[10px] border bg-card text-left transition-colors duration-200 ${
          isFocusVisible ? "border-primary ring-2 ring-primary ring-offset-2" : "border-border"
        } ${isHovered || isPressed ? "shadow-lg" : ""}`
      }
    >
      <div
        ref={setOwnerRef}
        {...itemProps}
        className="flex h-full flex-col py-2.5 pl-3 pr-1.5 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <h2 className="line-clamp-2 pr-8 font-medium text-foreground">{title}</h2>
        <div className="mt-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {note.pinned && <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
          <Tooltip content={noteFullDate(note.contentUpdatedAt, i18n.language)}>
            <span className="truncate">{timeAgo(note.contentUpdatedAt, i18n.language, t)}</span>
          </Tooltip>
        </div>
      </div>
      {hasActions && (
        <>
          <div
            ref={menuAnchorRef}
            aria-hidden="true"
            className="pointer-events-none absolute right-1 top-1 size-11"
          />
          <ItemActionsMenu
            anchorRef={menuAnchorRef}
            label={t("common.moreActionsFor", { title })}
            actions={actions}
            isOpen={isMenuOpen}
            onOpenChange={setIsMenuOpen}
            className="absolute right-1 top-1 inline-flex size-8 pointer-coarse:size-11"
          />
        </>
      )}
    </GridListItem>
  );
});
