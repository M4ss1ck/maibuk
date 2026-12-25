import { useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import {
  Button as AriaButton,
  DropIndicator,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from "react-aria-components";
import { GridList, GridListItem } from "react-aria-components/GridList";
import { useDragAndDrop } from "react-aria-components/useDragAndDrop";
import { useTranslation } from "react-i18next";
import { SlideImage } from "@/components/presentations/SlideImage";
import { Button } from "@/components/ui/Button";
import { ItemActionsMenu, type ItemAction } from "@/components/ui/ItemActionsMenu";
import { ReorderHandle } from "@/components/ui/ReorderHandle";
import { ResizeHandle } from "@/components/ui/ResizeHandle";
import { Tooltip } from "@/components/ui/Tooltip";
import { SLIDE_LAYOUTS, type Slide, type SlideLayout } from "@/features/presentations/types";
import { useSettingsStore } from "@/features/settings/store";
import { SLIDE_SORTER_MAX_WIDTH, SLIDE_SORTER_MIN_WIDTH } from "@/features/settings/types";
import { useItemContextMenu, useTouchDragFromHandle } from "@/hooks/useItemContextMenu";

const SLIDE_DND_TYPE = "slide";
const STRIP_SCREEN = "(max-width: 767px)";

function subscribeToStrip(listener: () => void): () => void {
  const query = window.matchMedia?.(STRIP_SCREEN);
  query?.addEventListener("change", listener);
  return () => query?.removeEventListener("change", listener);
}

const isStrip = () => window.matchMedia?.(STRIP_SCREEN).matches === true;

export interface SlideSorterProps {
  slides: readonly Slide[];
  slideId: string;
  onSelect: (id: string) => void;
  onAdd: (layout: SlideLayout) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
  onReorder: (id: string, toIndex: number) => void;
  menuActions: ItemAction[];
}

function SlideRow({
  onOpenMenu,
  children,
}: {
  onOpenMenu: () => void;
  children: (anchorRef: RefObject<HTMLDivElement | null>) => ReactNode;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const { itemProps, setOwnerRef } = useItemContextMenu({ onOpen: onOpenMenu, anchorRef });
  return (
    <div
      ref={setOwnerRef}
      {...itemProps}
      className="flex min-w-0 flex-1 items-center gap-1 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
    >
      {children(anchorRef)}
    </div>
  );
}

export function SlideSorter({
  slides,
  slideId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
  onReorder,
  menuActions,
}: SlideSorterProps) {
  const { t } = useTranslation();
  const index = slides.findIndex((slide) => slide.id === slideId);
  const width = useSettingsStore((state) => state.slideSorterWidth);
  const setWidth = useSettingsStore((state) => state.setSlideSorterWidth);
  const strip = useSyncExternalStore(subscribeToStrip, isStrip);
  const [menuSlideId, setMenuSlideId] = useState<string | null>(null);
  const touchDragGuard = useTouchDragFromHandle();

  const openMenu = (id: string) => {
    onSelect(id);
    setMenuSlideId(id);
  };

  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ [SLIDE_DND_TYPE]: String(key) })),
    getDropOperation: (_target, types) => (types.has(SLIDE_DND_TYPE) ? "move" : "cancel"),
    onReorder: ({ keys, target }) => {
      const [key] = keys;
      const from = slides.findIndex((slide) => slide.id === key);
      const over = slides.findIndex((slide) => slide.id === target.key);
      if (from === -1 || over === -1) return;
      const gap = target.dropPosition === "after" ? over + 1 : over;
      onReorder(slides[from].id, from < gap ? gap - 1 : gap);
    },
    renderDropIndicator: (target) => (
      <DropIndicator
        target={target}
        className={({ isDropTarget }) =>
          isDropTarget
            ? "shrink-0 rounded-full bg-primary max-md:w-0.5 max-md:self-stretch md:h-0.5"
            : "shrink-0"
        }
      />
    ),
  });

  const action = (label: string, icon: React.ReactNode, onPress: () => void, off = false) => (
    <Tooltip content={label}>
      <Button variant="ghost" size="sm" aria-label={label} disabled={off} onClick={onPress}>
        {icon}
      </Button>
    </Tooltip>
  );

  return (
    <nav
      aria-label={t("presentations.editor.slides")}
      className="relative flex shrink-0 flex-col border-border bg-card max-md:w-full! max-md:border-b md:border-r"
      style={{ width: `${width}px` }}
      {...touchDragGuard}
    >
      <div className="flex justify-center gap-1 border-b border-border p-1">
        <MenuTrigger>
          <AriaButton
            aria-label={t("presentations.editor.addSlide")}
            className="inline-flex cursor-pointer items-center rounded-lg px-2 py-1.5 outline-none hover:bg-muted data-focus-visible:ring-2 data-focus-visible:ring-primary"
          >
            <Plus className="size-4" aria-hidden="true" />
          </AriaButton>
          <Popover className="z-50 min-w-44 rounded-lg border border-border bg-card py-1 shadow-lg">
            <Menu className="outline-none" onAction={(key) => onAdd(key as SlideLayout)}>
              {SLIDE_LAYOUTS.map((layout) => (
                <MenuItem
                  key={layout}
                  id={layout}
                  data-command="presentationEditor.addSlide"
                  className="cursor-pointer px-3 py-1.5 text-sm outline-none data-focused:bg-muted"
                >
                  {t(`presentations.layouts.${layout}`)}
                </MenuItem>
              ))}
            </Menu>
          </Popover>
        </MenuTrigger>
        {action(
          t("presentations.editor.duplicateSlide"),
          <Copy className="size-4" aria-hidden="true" />,
          onDuplicate
        )}
        {action(
          t("presentations.editor.moveSlideUp"),
          <ArrowUp className="size-4" aria-hidden="true" />,
          () => onMove(-1),
          index === 0
        )}
        {action(
          t("presentations.editor.moveSlideDown"),
          <ArrowDown className="size-4" aria-hidden="true" />,
          () => onMove(1),
          index === slides.length - 1
        )}
        {action(
          t("presentations.editor.deleteSlide"),
          <Trash2 className="size-4" aria-hidden="true" />,
          onDelete,
          slides.length === 1
        )}
      </div>
      <GridList
        aria-label={t("presentations.editor.slides")}
        data-owns-arrows=""
        orientation={strip ? "horizontal" : "vertical"}
        dragAndDropHooks={dragAndDropHooks}
        selectionMode="single"
        selectionBehavior="replace"
        disallowEmptySelection
        selectedKeys={[slideId]}
        onSelectionChange={(keys) => {
          const [key] = keys === "all" ? [] : [...keys];
          if (key !== undefined) onSelect(String(key));
        }}
        className="flex gap-2 overflow-auto p-2 max-md:flex-row md:min-h-0 md:flex-1 md:flex-col"
      >
        {slides.map((slide, position) => {
          const label = t("presentations.editor.slideNumber", { number: position + 1 });
          return (
            <GridListItem
              key={slide.id}
              id={slide.id}
              textValue={label}
              aria-label={label}
              className="flex shrink-0 cursor-pointer items-center rounded-lg border-2 border-transparent p-1 outline-none data-dragging:opacity-50 max-md:w-44 data-focus-visible:ring-2 data-focus-visible:ring-primary data-selected:border-primary"
            >
              <SlideRow onOpenMenu={() => openMenu(slide.id)}>
                {(anchorRef) => (
                  <>
                    <span className="flex w-5 shrink-0 flex-col items-center gap-1 pointer-coarse:w-10">
                      <span
                        aria-hidden="true"
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {position + 1}
                      </span>
                      <ReorderHandle
                        label={t("presentations.editor.reorderSlide")}
                        className="p-0.5 pointer-coarse:p-1.5"
                      />
                      <ItemActionsMenu
                        label={t("presentations.editor.slideActions", { number: position + 1 })}
                        actions={menuActions}
                        anchorRef={anchorRef}
                        placement={strip ? "bottom end" : "right top"}
                        isOpen={menuSlideId === slide.id}
                        onOpenChange={(open) => (open ? openMenu(slide.id) : setMenuSlideId(null))}
                        className="hidden pointer-coarse:inline-flex"
                      />
                    </span>
                    <SlideImage
                      scene={slide.scene}
                      className="min-w-0 flex-1 rounded border border-border"
                    />
                  </>
                )}
              </SlideRow>
            </GridListItem>
          );
        })}
      </GridList>
      <ResizeHandle
        side="right"
        value={width}
        min={SLIDE_SORTER_MIN_WIDTH}
        max={SLIDE_SORTER_MAX_WIDTH}
        onResize={setWidth}
        label={t("presentations.editor.resizeSlides")}
        className="hidden md:block"
      />
    </nav>
  );
}
