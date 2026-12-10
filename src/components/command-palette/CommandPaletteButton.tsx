import { useTranslation } from "react-i18next";
import { Command } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  CANVAS_TOOL_BUTTON_BASE_CLASS,
  CANVAS_TOOL_BUTTON_INACTIVE_CLASS,
} from "@/features/canvas/toolButtonClass";
import { useCommandPaletteStore } from "@/features/command-palette/store";

interface CommandPaletteButtonProps {
  className?: string;
  size?: "sm" | "md";
  variant?: "default" | "toolColumn";
}

export function CommandPaletteButton({
  className = "",
  size = "sm",
  variant = "default",
}: CommandPaletteButtonProps) {
  const { t } = useTranslation();
  const label = t("shortcuts.openCommandPalette");

  if (variant === "toolColumn") {
    return (
      <Tooltip content={label} shortcut="global.openCommandPalette">
        <button
          type="button"
          aria-label={label}
          data-command="global.openCommandPalette"
          onClick={() => useCommandPaletteStore.getState().open()}
          className={`${CANVAS_TOOL_BUTTON_BASE_CLASS} ${CANVAS_TOOL_BUTTON_INACTIVE_CLASS} ${className}`}
        >
          <Command className="size-4" aria-hidden="true" />
        </button>
      </Tooltip>
    );
  }

  return (
    <Tooltip content={label} shortcut="global.openCommandPalette">
      <Button
        variant="ghost"
        size={size}
        type="button"
        aria-label={label}
        data-command="global.openCommandPalette"
        onClick={() => useCommandPaletteStore.getState().open()}
        className={`shrink-0 pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${className}`}
      >
        <Command className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}
