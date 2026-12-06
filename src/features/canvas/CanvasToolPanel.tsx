import { ButtonHTMLAttributes, forwardRef, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Toolbar } from "react-aria-components/Toolbar";
import {
  AppWindow,
  Image as ImageIcon,
  LetterText,
  Link2,
  Lock,
  Maximize,
  MousePointer2,
  Pencil,
  Eraser,
  Unlock,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasToolMode } from "@/features/canvas/types";
import { Tooltip, TooltipGroup } from "@/components/ui";
import type { CommandId } from "@/lib/shortcut-registry";

interface ToolbarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  ({ className = "", active, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      // Only the toggle tools (and lock) carry it; plain actions must not.
      aria-pressed={active}
      className={`inline-flex size-9 md:size-7 items-center justify-center rounded-md border text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-40 ${
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-card hover:bg-muted"
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  )
);
ToolbarButton.displayName = "ToolbarButton";

function ToolbarGroup({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-1">{children}</div>;
}

function ToolbarDivider() {
  return <div className="h-px w-full bg-border" />;
}

/**
 * A plain capital A for the Label tool, drawn on lucide's grid and stroke so it
 * sits with the other tool icons: lucide has no single-letter A.
 */
function CapitalAIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 20 12 4l7 16" />
      <path d="M7.7 14h8.6" />
    </svg>
  );
}

export function CanvasToolPanel({
  onPlaceAtCenter,
  onZoomIn,
  onZoomOut,
  onFitView,
  trailing,
}: {
  /** Place with the armed tool at the viewport center: the keyboard's second Enter. */
  onPlaceAtCenter: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  /** Rendered as the last tool in the card, after its own divider. */
  trailing?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const toolMode = useCanvasStore((state) => state.toolMode);
  const setToolMode = useCanvasStore((state) => state.setToolMode);
  const interactivityLocked = useCanvasStore((state) => state.interactivityLocked);
  const toggleInteractivityLocked = useCanvasStore((state) => state.toggleInteractivityLocked);

  // A click from the keyboard or a screen reader has no pointer position
  // (detail 0), so a second Enter places; a second click or tap cancels.
  const handlePlacementToolClick = (mode: CanvasToolMode) => (event: MouseEvent) => {
    if (toolMode !== mode) setToolMode(mode);
    else if (event.detail === 0) onPlaceAtCenter();
    else setToolMode("select");
  };

  const tools: Array<{
    mode: CanvasToolMode;
    icon: typeof MousePointer2;
    label: string;
    shortcutId: CommandId;
  }> = [
    {
      mode: "select",
      icon: MousePointer2,
      label: t("canvas.toolSelect"),
      shortcutId: "canvas.toolSelect",
    },
    { mode: "pen", icon: Pencil, label: t("canvas.toolPen"), shortcutId: "canvas.toolPen" },
    {
      mode: "eraser",
      icon: Eraser,
      label: t("canvas.toolEraser"),
      shortcutId: "canvas.toolEraser",
    },
  ];

  return (
    <TooltipGroup>
      <Toolbar
        orientation="vertical"
        aria-label={t("canvas.tools")}
        className="flex w-11 md:w-9 flex-col gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-lg backdrop-blur"
      >
        <ToolbarGroup>
          {tools.map(({ mode, icon: Icon, label, shortcutId }) => (
            <Tooltip key={mode} content={label} shortcut={shortcutId}>
              <ToolbarButton
                active={toolMode === mode}
                onClick={() => setToolMode(mode)}
                aria-label={label}
                data-tutorial={mode === "pen" ? "canvas.pen" : undefined}
              >
                <Icon className="size-4" aria-hidden="true" />
              </ToolbarButton>
            </Tooltip>
          ))}
        </ToolbarGroup>

        <ToolbarDivider />

        <ToolbarGroup>
          <Tooltip content={t("canvas.addLabel")} shortcut="canvas.addLabel">
            <ToolbarButton
              active={toolMode === "label"}
              onClick={handlePlacementToolClick("label")}
              aria-label={t("canvas.addLabel")}
              data-tutorial="canvas.label"
            >
              <CapitalAIcon className="size-4" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.addTextBox")} shortcut="canvas.addTextNode">
            <ToolbarButton
              active={toolMode === "textBox"}
              onClick={handlePlacementToolClick("textBox")}
              aria-label={t("canvas.addTextBox")}
              data-tutorial="canvas.text-node"
            >
              <LetterText className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.addReference")} shortcut="canvas.addReference">
            <ToolbarButton
              active={toolMode === "reference"}
              onClick={handlePlacementToolClick("reference")}
              aria-label={t("canvas.addReference")}
              data-tutorial="canvas.note-ref"
            >
              <Link2 className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.addImage")} shortcut="canvas.addImage">
            <ToolbarButton
              active={toolMode === "image"}
              onClick={handlePlacementToolClick("image")}
              aria-label={t("canvas.addImage")}
              data-tutorial="canvas.image"
            >
              <ImageIcon className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.addWidget")} shortcut="canvas.addWidget">
            <ToolbarButton
              active={toolMode === "widget"}
              onClick={handlePlacementToolClick("widget")}
              aria-label={t("canvas.addWidget")}
            >
              <AppWindow className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
        </ToolbarGroup>

        <ToolbarDivider />

        <ToolbarGroup>
          <Tooltip content={t("canvas.zoomIn")} shortcut="common.zoomIn">
            <ToolbarButton onClick={onZoomIn} aria-label={t("canvas.zoomIn")}>
              <ZoomIn className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.zoomOut")} shortcut="common.zoomOut">
            <ToolbarButton onClick={onZoomOut} aria-label={t("canvas.zoomOut")}>
              <ZoomOut className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
          <Tooltip content={t("canvas.fitView")} shortcut="canvas.fitView">
            <ToolbarButton onClick={onFitView} aria-label={t("canvas.fitView")}>
              <Maximize className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </Tooltip>
        </ToolbarGroup>

        <ToolbarDivider />

        <ToolbarGroup>
          <Tooltip
            content={
              interactivityLocked ? t("canvas.unlockInteractivity") : t("canvas.lockInteractivity")
            }
            shortcut="canvas.lock"
          >
            <ToolbarButton
              active={interactivityLocked}
              onClick={toggleInteractivityLocked}
              aria-label={
                interactivityLocked
                  ? t("canvas.unlockInteractivity")
                  : t("canvas.lockInteractivity")
              }
            >
              {interactivityLocked ? (
                <Lock className="size-4" aria-hidden="true" />
              ) : (
                <Unlock className="size-4" aria-hidden="true" />
              )}
            </ToolbarButton>
          </Tooltip>
        </ToolbarGroup>

        {trailing && (
          <>
            <ToolbarDivider />
            <ToolbarGroup>{trailing}</ToolbarGroup>
          </>
        )}
      </Toolbar>
    </TooltipGroup>
  );
}
