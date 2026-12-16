import { PanelLeft, PanelLeftClose, PanelLeftDashed } from "lucide-react";
import type { MainSidebarMode } from "@/features/settings/types";

const MODE_ICONS = {
  full: PanelLeft,
  compact: PanelLeftDashed,
  hidden: PanelLeftClose,
} as const;

export function SidebarModeIcon({
  mode,
  className = "w-4 h-4",
}: {
  mode: MainSidebarMode;
  className?: string;
}) {
  const Icon = MODE_ICONS[mode];
  return <Icon className={className} aria-hidden="true" />;
}
