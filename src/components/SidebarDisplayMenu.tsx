import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SidebarModeIcon } from "@/components/SidebarModeIcon";
import { Tooltip } from "@/components/ui";
import { MAIN_SIDEBAR_MODES, type MainSidebarMode } from "@/features/settings/types";
import type { CommandId } from "@/lib/shortcut-registry";

const MODE_COMMANDS: Record<MainSidebarMode, CommandId> = {
  full: "global.setMainSidebarFull",
  compact: "global.setMainSidebarCompact",
  hidden: "global.setMainSidebarHidden",
};

interface SidebarDisplayMenuProps {
  mode: MainSidebarMode;
  compact?: boolean;
  onSelectMode: (mode: MainSidebarMode) => void;
}

export function SidebarDisplayMenu({
  mode,
  compact = false,
  onSelectMode,
}: SidebarDisplayMenuProps) {
  const { t } = useTranslation();
  const currentLabel = t(`nav.sidebarModes.${mode}`);
  const label = t("nav.sidebarDisplayWithMode", { mode: currentLabel });

  return (
    <MenuTrigger>
      <Tooltip content={label} side={compact ? "right" : "top"}>
        <Button
          type="button"
          aria-label={label}
          data-sidebar-display-menu=""
          className={`inline-flex shrink-0 items-center justify-center rounded transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary ${
            compact ? "h-9 w-9 p-0" : "p-2"
          }`}
        >
          <SidebarModeIcon mode={mode} className="h-5 w-5 shrink-0" />
        </Button>
      </Tooltip>
      <Popover
        placement={compact ? "right" : "top end"}
        className="bg-background border border-border rounded-lg shadow-lg py-1 min-w-40 z-50 dropdown-enter outline-none"
      >
        <Menu
          aria-label={t("nav.sidebarDisplay")}
          selectionMode="single"
          selectedKeys={[mode]}
          onAction={(key) => onSelectMode(key as MainSidebarMode)}
          className="outline-none"
        >
          {MAIN_SIDEBAR_MODES.map((option) => (
            <MenuItem
              key={option}
              id={option}
              data-command={MODE_COMMANDS[option]}
              textValue={t(`nav.sidebarModes.${option}`)}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm cursor-pointer outline-none text-muted-foreground data-focused:bg-muted data-focused:text-foreground data-selected:text-foreground"
            >
              {({ isSelected }) => (
                <>
                  <SidebarModeIcon mode={option} className="w-4 h-4" />
                  <span className="flex-1">{t(`nav.sidebarModes.${option}`)}</span>
                  <Check
                    className={`w-4 h-4 ${isSelected ? "opacity-100" : "opacity-0"}`}
                    aria-hidden="true"
                  />
                </>
              )}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
