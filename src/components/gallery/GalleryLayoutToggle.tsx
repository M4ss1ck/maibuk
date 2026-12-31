import { Grid3x3, LayoutGrid, List, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ToggleButton } from "react-aria-components/ToggleButton";
import { Tooltip } from "@/components/ui/Tooltip";
import type { GalleryLayout } from "@/features/gallery";
import type { CommandId } from "@/lib/shortcut-registry";

const LAYOUT_OPTIONS: readonly {
  value: GalleryLayout;
  labelKey: "gallery.layout.cards" | "gallery.layout.small" | "gallery.layout.list";
  icon: LucideIcon;
  command: CommandId;
}[] = [
  {
    value: "cards",
    labelKey: "gallery.layout.cards",
    icon: LayoutGrid,
    command: "galleryLayout.zoomReset",
  },
  {
    value: "small",
    labelKey: "gallery.layout.small",
    icon: Grid3x3,
    command: "galleryLayout.small",
  },
  { value: "list", labelKey: "gallery.layout.list", icon: List, command: "galleryLayout.list" },
];

const GROUP_CLASS =
  "inline-flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 pointer-coarse:p-0";

const BUTTON_CLASS =
  "inline-flex h-[30px] w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary data-selected:bg-primary data-selected:text-primary-foreground data-selected:hover:bg-primary pointer-coarse:h-11 pointer-coarse:w-11";

export interface GalleryLayoutToggleProps {
  layout: GalleryLayout;
  onChange: (layout: GalleryLayout) => void;
}

export function GalleryLayoutToggle({ layout, onChange }: GalleryLayoutToggleProps) {
  const { t } = useTranslation();
  const groupLabel = t("gallery.layout.group");

  return (
    <fieldset aria-label={groupLabel} className={GROUP_CLASS}>
      {LAYOUT_OPTIONS.map(({ value, labelKey, icon: Icon, command }) => {
        const label = t(labelKey);
        return (
          <Tooltip key={value} content={label} shortcut={command}>
            <ToggleButton
              aria-label={label}
              isSelected={value === layout}
              onChange={(selected) => {
                if (selected && value !== layout) onChange(value);
              }}
              className={BUTTON_CLASS}
            >
              <Icon size={17} aria-hidden />
            </ToggleButton>
          </Tooltip>
        );
      })}
    </fieldset>
  );
}
