import { useTranslation } from "react-i18next";
import { Command } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { useCommandPaletteStore } from "@/features/command-palette/store";

interface CommandPaletteButtonProps {
  className?: string;
  size?: "sm" | "md";
  variant?: "default" | "toolColumn";
}

const TOOL_COLUMN_CLASS =
  "inline-flex size-9 md:size-7 items-center justify-center rounded-md border text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-40 border-border bg-card hover:bg-muted";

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
          className={`${TOOL_COLUMN_CLASS} ${className}`}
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
