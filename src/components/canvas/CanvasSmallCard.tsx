import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GridListItem } from "react-aria-components/GridList";
import { Network, Pin } from "lucide-react";
import { useCanvasRename } from "@/components/canvas/useCanvasRename";
import { ItemActionsMenu } from "@/components/ui";
import type { ItemAction } from "@/components/ui";
import type { Canvas } from "@/features/canvas/types";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import { useItemCommands } from "@/hooks/useItemCommands";
import { useItemContextMenu } from "@/hooks/useItemContextMenu";

interface CanvasSmallCardProps {
  canvas: Canvas;
  onOpen: () => void;
  onRename: (id: string, title: string) => void;
  actions: (canvas: Canvas, startRename: () => void) => ItemAction[];
  tutorialAnchor?: string;
}

export function CanvasSmallCard({
  canvas,
  onOpen,
  onRename,
  actions,
  tutorialAnchor,
}: CanvasSmallCardProps) {
  const { t, i18n } = useTranslation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const canvases = useMemo(() => [canvas], [canvas]);
  const focusCard = useMemo(() => () => cardRef.current?.focus(), []);
  const { rename, startRename, changeDraft, finishRename } = useCanvasRename({
    canvases,
    onRename,
    onFinished: focusCard,
  });
  const title = canvas.title || t("canvas.untitled");
  const menuActions = actions(canvas, () => startRename(canvas));
  const hasActions = menuActions.length > 0;
  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: () => setIsMenuOpen(true),
    isDisabled: !hasActions,
    anchorRef: menuAnchorRef,
  });
  useItemCommands(cardRef, menuActions);
  const isRenaming = rename?.id === canvas.id;
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
    new Date(canvas.contentUpdatedAt * 1000)
  );

  return (
    <GridListItem
      id={canvas.id}
      ref={cardRef}
      textValue={title}
      data-tutorial={tutorialAnchor}
      onAction={onOpen}
      className={({ isFocusVisible, isHovered, isPressed }) =>
        `relative h-24 cursor-pointer overflow-hidden rounded-lg border bg-card text-left transition-colors duration-200 ${
          isFocusVisible ? "border-primary ring-2 ring-primary ring-offset-2" : "border-border"
        } ${isHovered || isPressed ? "shadow-lg" : ""}`
      }
    >
      <div
        ref={setOwnerRef}
        {...itemProps}
        className="flex h-full flex-col py-2.5 pl-3 pr-1.5 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <div className="flex min-w-0 items-start gap-2 pr-8">
          <Network className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {isRenaming && rename !== null ? (
            <input
              aria-label={t("canvas.renameCanvas")}
              autoFocus
              value={rename.draft}
              onChange={(event) => changeDraft(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (isIgnoredKeyEvent(event.nativeEvent)) return;
                if (event.key === "Enter") finishRename(true);
                if (event.key === "Escape") finishRename(false);
              }}
              onBlur={() => finishRename(true)}
              className="min-w-0 flex-1 cursor-text rounded-lg border border-border bg-background px-2 py-0.5 text-sm font-medium text-foreground outline-none focus:border-primary"
            />
          ) : (
            <h2 className="line-clamp-2 min-w-0 font-medium text-foreground">{title}</h2>
          )}
        </div>
        <div className="mt-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {canvas.pinned && <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
          <span className="shrink-0">
            {t("canvas.nodeCount", { count: canvas.doc.nodes.length })}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{date}</span>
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
            actions={menuActions}
            isOpen={isMenuOpen}
            onOpenChange={setIsMenuOpen}
            className="absolute right-1 top-1 inline-flex size-8 pointer-coarse:size-11"
          />
        </>
      )}
    </GridListItem>
  );
}
