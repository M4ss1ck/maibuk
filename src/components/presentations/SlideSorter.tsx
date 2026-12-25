import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Menu, MenuItem, MenuTrigger, Popover, Button as AriaButton } from "react-aria-components";
import { GridList, GridListItem } from "react-aria-components/GridList";
import { useTranslation } from "react-i18next";
import { SlideImage } from "@/components/presentations/SlideImage";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { SLIDE_LAYOUTS, type Slide, type SlideLayout } from "@/features/presentations/types";

export interface SlideSorterProps {
  slides: readonly Slide[];
  slideId: string;
  onSelect: (id: string) => void;
  onAdd: (layout: SlideLayout) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
}

export function SlideSorter({
  slides,
  slideId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
}: SlideSorterProps) {
  const { t } = useTranslation();
  const index = slides.findIndex((slide) => slide.id === slideId);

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
      className="flex shrink-0 flex-col border-border bg-card max-md:border-b md:w-48 md:border-r"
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
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border-2 border-transparent p-1 outline-none max-md:w-32 data-focus-visible:ring-2 data-focus-visible:ring-primary data-selected:border-primary"
            >
              <span aria-hidden="true" className="w-5 text-xs text-muted-foreground tabular-nums">
                {position + 1}
              </span>
              <SlideImage
                scene={slide.scene}
                className="min-w-0 flex-1 rounded border border-border"
              />
            </GridListItem>
          );
        })}
      </GridList>
    </nav>
  );
}
