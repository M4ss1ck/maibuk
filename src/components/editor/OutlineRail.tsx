import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Button, Toolbar } from "react-aria-components";
import { useTranslation } from "react-i18next";
import {
  railLineWidth,
  railRowHeight,
  RAIL_WIDTH,
  type OutlineItem,
} from "@/components/editor/outline";

interface OutlineRailViewProps {
  items: OutlineItem[];
  currentIndex: number;
  left: number;
  maxHeight: number;
  onJump: (item: OutlineItem) => void;
  onEscape: () => void;
}

/**
 * Compact outline at the editor's left margin. Presentational: the parent owns
 * the DOM measuring and passes the computed placement and viewport position.
 */
export function OutlineRailView({
  items,
  currentIndex,
  left,
  maxHeight,
  onJump,
  onEscape,
}: OutlineRailViewProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { rowHeight } = railRowHeight(items.length, maxHeight);

  useEffect(() => {
    const button = buttonRefs.current[currentIndex];
    if (button && typeof button.scrollIntoView === "function") {
      button.scrollIntoView({ block: "nearest" });
    }
  }, [currentIndex, open]);

  const rootStyle: CSSProperties = {
    left,
    top: 16,
    maxHeight,
    overflowY: "auto",
    scrollbarWidth: "none",
    ...(open ? {} : { width: RAIL_WIDTH }),
  };

  const closeIfFocusLeft = () => {
    if (!rootRef.current?.contains(document.activeElement)) setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      onEscape();
    }
  };

  return (
    <div
      ref={rootRef}
      data-testid="outline-rail"
      className={
        open
          ? "absolute z-20 w-64 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          : "absolute z-20"
      }
      style={rootStyle}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={closeIfFocusLeft}
      // React Aria's Toolbar filters out onFocus, so handle focus-within here;
      // React's onFocus still bubbles from the Toolbar's buttons.
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={handleKeyDown}
    >
      <Toolbar
        orientation="vertical"
        aria-label={t("editor.outlineRail")}
        className="flex flex-col"
      >
        {items.map((item, index) => {
          const isCurrent = index === currentIndex;
          const isRead = index < currentIndex;
          const label = item.text || t("toc.untitledHeading");
          const lineClass = isCurrent
            ? "bg-primary"
            : isRead
              ? "bg-foreground"
              : "bg-foreground/30";
          const labelClass = isCurrent
            ? "font-medium text-primary"
            : isRead
              ? "text-foreground"
              : "text-muted-foreground";
          return (
            <Button
              key={item.pos}
              ref={(element) => {
                buttonRefs.current[index] = element;
              }}
              aria-label={label}
              {...(isCurrent ? { "aria-current": "location" as const } : {})}
              style={open ? undefined : { height: rowHeight }}
              className={
                open
                  ? "flex w-full items-center gap-2 py-0.5 text-left text-xs"
                  : "flex items-center"
              }
              onPress={(event) => {
                if (event.pointerType === "touch" && !open) {
                  setOpen(true);
                  return;
                }
                onJump(item);
                setOpen(false);
              }}
            >
              <span
                aria-hidden="true"
                className={`shrink-0 rounded-full ${lineClass}`}
                style={{ width: railLineWidth(item.level), height: isCurrent ? 3 : 2 }}
              />
              {open && <span className={`min-w-0 truncate ${labelClass}`}>{label}</span>}
            </Button>
          );
        })}
      </Toolbar>
    </div>
  );
}
