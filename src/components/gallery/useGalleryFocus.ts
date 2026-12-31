import {
  type FocusEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { preloadGalleryTable } from "@/components/gallery/GalleryTable";
import type { DataTableHandle } from "@/components/ui/data-table/types";

interface GalleryFocusOptions<S extends string> {
  containerRef: RefObject<HTMLElement | null>;
  itemIds: readonly string[];
  layout: string;
  sort: S;
  onSortChange: (sort: S) => void;
  revealCard?: (id: string) => void;
}

function itemIdOf(row: HTMLElement): string | null {
  return row.dataset.key ?? row.dataset.rowId ?? null;
}

function firstFocusable(row: HTMLElement): HTMLElement {
  if (row.dataset.rowId === undefined) return row;
  return (
    row.querySelector<HTMLElement>("[data-lead-cell]") ??
    row.querySelector<HTMLElement>('[role="gridcell"]') ??
    row
  );
}

interface RememberedItem {
  row: HTMLElement | null;
  neighbour: HTMLElement | null;
}

export function useGalleryFocus<S extends string>({
  containerRef,
  itemIds,
  layout,
  sort,
  onSortChange,
  revealCard,
}: GalleryFocusOptions<S>) {
  const focusedIdRef = useRef<string | null>(null);
  const revealRef = useRef(revealCard);
  useLayoutEffect(() => {
    revealRef.current = revealCard;
  }, [revealCard]);
  const tableRef = useRef<DataTableHandle | null>(null);
  const pendingIdRef = useRef<string | null>(null);
  const [tableMounted, setTableMounted] = useState(false);
  const previousIdsRef = useRef(itemIds);
  const previousLayoutRef = useRef(layout);

  const tableHandleRef = useCallback((handle: DataTableHandle | null) => {
    tableRef.current = handle;
    setTableMounted(handle !== null);
    const pendingId = pendingIdRef.current;
    if (handle !== null && pendingId !== null) {
      pendingIdRef.current = null;
      handle.focusRow(pendingId);
    }
  }, []);

  const rowFor = useCallback(
    (id: string) =>
      [...(containerRef.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find(
        (row) => row.dataset.key === id
      ),
    [containerRef]
  );

  const waitingRef = useRef<MutationObserver | null>(null);
  const stopWaiting = useCallback(() => {
    waitingRef.current?.disconnect();
    waitingRef.current = null;
  }, []);
  useEffect(() => stopWaiting, [stopWaiting]);

  const withCard = useCallback(
    (id: string, apply: (row: HTMLElement) => void) => {
      stopWaiting();
      const row = rowFor(id);
      if (row !== undefined) {
        apply(row);
        return;
      }
      const container = containerRef.current;
      if (container === null) return;
      revealRef.current?.(id);
      const activeAtStart = document.activeElement;
      const observer = new MutationObserver(() => {
        if (document.activeElement !== activeAtStart) {
          stopWaiting();
          return;
        }
        const drawn = rowFor(id);
        if (drawn === undefined) {
          revealRef.current?.(id);
          return;
        }
        stopWaiting();
        apply(drawn);
      });
      waitingRef.current = observer;
      observer.observe(container, { childList: true, subtree: true });
    },
    [containerRef, rowFor, stopWaiting]
  );

  const focusItem = useCallback(
    (id: string) => {
      if (layout === "list") {
        const handle = tableRef.current;
        if (handle === null) pendingIdRef.current = id;
        else handle.focusRow(id);
        return;
      }
      withCard(id, (row) => row.focus());
    },
    [layout, withCard]
  );

  const showItem = useCallback(
    (id: string) => {
      if (layout === "list") {
        tableRef.current?.showRow(id);
        return;
      }
      withCard(id, (row) => row.scrollIntoView({ block: "nearest" }));
    },
    [layout, withCard]
  );

  const onFocusCapture = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[role="row"]');
      if (row === null || !containerRef.current?.contains(row)) return;
      const id = itemIdOf(row);
      if (id !== null) focusedIdRef.current = id;
    },
    [containerRef]
  );

  const currentItemId = useCallback(() => {
    const active = document.activeElement;
    const row = active instanceof HTMLElement ? active.closest<HTMLElement>('[role="row"]') : null;
    if (row !== null && containerRef.current?.contains(row)) {
      const id = itemIdOf(row);
      if (id !== null) return id;
    }
    return focusedIdRef.current;
  }, [containerRef]);

  useEffect(() => {
    const previousIds = previousIdsRef.current;
    previousIdsRef.current = itemIds;
    const focusedId = focusedIdRef.current;
    if (focusedId === null || itemIds.includes(focusedId)) return;
    const index = previousIds.indexOf(focusedId);
    const fallback = itemIds[Math.min(Math.max(index, 0), itemIds.length - 1)];
    focusedIdRef.current = fallback ?? null;
    if (fallback === undefined) return;
    const active = document.activeElement;
    const typingElsewhere =
      active !== null &&
      active.matches("input, textarea, [contenteditable='true']") &&
      !containerRef.current?.contains(active);
    if (!typingElsewhere) focusItem(fallback);
  }, [itemIds, focusItem, containerRef]);

  useEffect(() => {
    if (previousLayoutRef.current === layout) return;
    previousLayoutRef.current = layout;
    const focusedId = focusedIdRef.current;
    if (focusedId === null) return;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body) focusItem(focusedId);
      else showItem(focusedId);
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, focusItem, showItem]);

  useEffect(() => {
    if (layout === "list") preloadGalleryTable();
  }, [layout]);

  const heldForSortRef = useRef<string | null>(null);
  const changeSort = useCallback(
    (next: S) => {
      if (next === sort) return;
      const active = document.activeElement;
      heldForSortRef.current =
        active !== null && containerRef.current?.contains(active) ? focusedIdRef.current : null;
      onSortChange(next);
    },
    [containerRef, onSortChange, sort]
  );
  useEffect(() => {
    const id = heldForSortRef.current;
    heldForSortRef.current = null;
    if (id !== null) focusItem(id);
  }, [sort, focusItem]);

  const rememberedRef = useRef<RememberedItem | null>(null);
  const rememberItem = useCallback(
    (id: string) => {
      const rows = [
        ...(containerRef.current?.querySelectorAll<HTMLElement>(
          '[data-key], [role="row"][data-row-id]'
        ) ?? []),
      ];
      const index = rows.findIndex((row) => itemIdOf(row) === id);
      rememberedRef.current = {
        row: rows[index] ?? null,
        neighbour: index === -1 ? null : (rows[index + 1] ?? rows[index - 1] ?? null),
      };
    },
    [containerRef]
  );
  const forgetItem = useCallback(() => {
    rememberedRef.current = null;
  }, []);
  const rememberedTarget = useCallback((fallback: HTMLElement | null): HTMLElement | null => {
    if (rememberedRef.current === null) return null;
    const { row, neighbour } = rememberedRef.current;
    if (row?.isConnected) return firstFocusable(row);
    if (neighbour?.isConnected) return firstFocusable(neighbour);
    return fallback;
  }, []);

  return {
    changeSort,
    rememberItem,
    forgetItem,
    rememberedTarget,
    focusItem,
    focusedIdRef,
    currentItemId,
    onFocusCapture,
    tableHandleRef,
    tableMounted,
  };
}
