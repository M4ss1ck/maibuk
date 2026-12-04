import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { Button, Toolbar } from "react-aria-components";
import { useTranslation } from "react-i18next";
import {
  buildOutline,
  findCurrentIndex,
  railLineWidth,
  railPlacement,
  railRowHeight,
  RAIL_WIDTH,
  type OutlineItem,
} from "@/components/editor/outline";

// Every keystroke is a document-changing transaction. Measuring on each one
// walks the whole Outline per key, so wait for a pause in the burst instead.
const DOC_CHANGE_DEBOUNCE_MS = 200;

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
    ...(open ? {} : { width: RAIL_WIDTH }),
  };

  const closeIfFocusLeft = () => {
    if (!rootRef.current?.contains(document.activeElement)) setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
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
          ? "absolute z-20 w-64 rounded-lg border border-border bg-background p-1 text-foreground shadow-lg"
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
                  ? "flex w-full cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-left text-xs outline-none hover:bg-muted data-focus-visible:bg-muted data-focus-visible:ring-2 data-focus-visible:ring-primary"
                  : "flex cursor-pointer items-center rounded outline-none data-focus-visible:ring-2 data-focus-visible:ring-primary"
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

// Every keystroke is a transaction: keep the rail from re-rendering when
// nothing it shows has moved.
function sameSnapshot(a: RailSnapshot, b: RailSnapshot): boolean {
  return (
    a.left === b.left &&
    a.maxHeight === b.maxHeight &&
    a.currentIndex === b.currentIndex &&
    a.items.length === b.items.length &&
    a.items.every(
      (item, i) =>
        item.pos === b.items[i].pos &&
        item.level === b.items[i].level &&
        item.text === b.items[i].text
    )
  );
}

interface RailSnapshot {
  items: OutlineItem[];
  left: number | null;
  maxHeight: number;
  currentIndex: number;
}

/**
 * Measures the editor's page and headings, then renders the presentational rail
 * outside the scrolling element so it stays pinned while text scrolls.
 */
export function OutlineRail({
  editor,
  scrollContainer,
}: {
  editor: Editor;
  scrollContainer: HTMLElement;
}) {
  const [snapshot, setSnapshot] = useState<RailSnapshot>(() => ({
    items: buildOutline(editor.state.doc, ["heading"]),
    left: null,
    maxHeight: 0,
    currentIndex: -1,
  }));
  const frame = useRef<number | null>(null);
  const pending = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback((next: RailSnapshot) => {
    setSnapshot((prev) => (sameSnapshot(prev, next) ? prev : next));
  }, []);

  const measure = useCallback(() => {
    const items = buildOutline(editor.state.doc, ["heading"]);
    const containerRect = scrollContainer.getBoundingClientRect();
    const surface = scrollContainer.querySelector<HTMLElement>(".editor-content-surface");
    const surfaceRect = surface?.getBoundingClientRect();
    if (!surfaceRect) {
      update({ items, left: null, maxHeight: 0, currentIndex: -1 });
      return;
    }

    const pageLeft = surfaceRect.left - containerRect.left;
    const domRect = editor.view.dom.getBoundingClientRect();
    const textLeft = domRect.left - containerRect.left;
    const left = railPlacement(pageLeft, textLeft);
    const maxHeight = scrollContainer.clientHeight - 32;
    const tops = items.map((item) => {
      const dom = editor.view.nodeDOM(item.pos);
      const el = dom instanceof HTMLElement ? dom : null;
      const rect = el?.getBoundingClientRect();
      return !rect || rect.height === 0 ? null : rect.top;
    });
    const viewTop = Math.max(containerRect.top, domRect.top) + 8;
    update({ items, left, maxHeight, currentIndex: findCurrentIndex(tops, viewTop) });
  }, [editor, scrollContainer, update]);

  const scheduleMeasure = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    frame.current = requestAnimationFrame(() => {
      pending.current = false;
      frame.current = null;
      measure();
    });
  }, [measure]);

  const onTransaction = useCallback(
    ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.docChanged) {
        scheduleMeasure();
        return;
      }
      if (debounceTimer.current !== null) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(() => {
        debounceTimer.current = null;
        measure();
      }, DOC_CHANGE_DEBOUNCE_MS);
    },
    [measure, scheduleMeasure]
  );

  useEffect(() => {
    scheduleMeasure();
    scrollContainer.addEventListener("scroll", scheduleMeasure, { passive: true });
    editor.on("transaction", onTransaction);
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(scrollContainer);
    observer.observe(editor.view.dom);
    window.addEventListener("resize", scheduleMeasure);
    return () => {
      scrollContainer.removeEventListener("scroll", scheduleMeasure);
      editor.off("transaction", onTransaction);
      observer.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      pending.current = false;
      if (debounceTimer.current !== null) clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    };
  }, [editor, scrollContainer, scheduleMeasure, onTransaction]);

  if (snapshot.items.length < 2 || snapshot.left === null) return null;

  const onJump = (item: OutlineItem) => {
    if (typeof editor.commands.revealPosition === "function") {
      editor.commands.revealPosition(item.pos);
    }
    // Caret and focus first, synchronously, then the scroll. Tiptap's focus
    // command focuses on the next frame, and in WebKit that focus cancels a
    // smooth scroll already running: the caret moved and the page did not.
    editor.commands.setTextSelection(item.pos + 1);
    editor.view.focus();
    const dom = editor.view.nodeDOM(item.pos);
    const el = dom instanceof HTMLElement ? dom : (dom?.parentElement ?? null);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <OutlineRailView
      items={snapshot.items}
      currentIndex={snapshot.currentIndex}
      left={snapshot.left}
      maxHeight={snapshot.maxHeight}
      onJump={onJump}
      onEscape={() => editor.commands.focus()}
    />
  );
}
