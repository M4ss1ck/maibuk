import { narrowDateColumn } from "@/components/gallery/narrow-cells";
import { type Ref, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Network, Pin } from "lucide-react";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import { useCanvasRename } from "@/components/canvas/useCanvasRename";
import type { ItemAction } from "@/components/ui";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import type { Canvas } from "@/features/canvas/types";
import { CANVAS_SORTS, type CanvasSort } from "@/features/gallery";
import { shortDate } from "@/components/gallery/short-date";
import { formatBytes } from "@/lib/format-bytes";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

const MIN_WIDTHS = { date: 140 };
const ROW_HEIGHT = 44;

interface CanvasTableProps {
  canvases: readonly Canvas[];
  sort: CanvasSort;
  onSortChange: (sort: CanvasSort) => void;
  onOpen: (canvas: Canvas) => void;
  onRename: (id: string, title: string) => void;
  canvasActions: (canvas: Canvas, startRename: () => void) => ItemAction[];
  handleRef?: Ref<DataTableHandle>;
}

export function CanvasTable({
  canvases,
  sort,
  onSortChange,
  onOpen,
  onRename,
  canvasActions,
  handleRef,
}: CanvasTableProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const untitled = t("canvas.untitled");
  const firstId = canvases[0]?.id;
  const pendingFocusRef = useRef<string | null>(null);
  const tableRef = useRef<DataTableHandle | null>(null);

  const setTableHandle = useCallback(
    (handle: DataTableHandle | null) => {
      tableRef.current = handle;
      if (typeof handleRef === "function") handleRef(handle);
      else if (handleRef) handleRef.current = handle;
    },
    [handleRef]
  );

  useEffect(() => {
    const id = pendingFocusRef.current;
    if (id === null) return;
    pendingFocusRef.current = null;
    tableRef.current?.focusRow(id);
  }, [canvases]);

  const finishedRename = useCallback((id: string, renamed: boolean) => {
    if (renamed) pendingFocusRef.current = id;
    tableRef.current?.focusRow(id);
  }, []);

  const { rename, startRename, changeDraft, finishRename } = useCanvasRename({
    canvases,
    onRename,
    onFinished: finishedRename,
  });

  const renderTitle = useCallback(
    (canvas: Canvas, secondLine: string | null) => {
      const isRenaming = rename?.id === canvas.id;
      const titleLine = isRenaming ? (
        <input
          aria-label={t("canvas.renameCanvas")}
          autoFocus
          value={rename.draft}
          onChange={(event) => changeDraft(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (isIgnoredKeyEvent(event.nativeEvent)) return;
            if (event.key === "Enter") finishRename(true);
            if (event.key === "Escape") finishRename(false);
          }}
          onBlur={() => finishRename(true)}
          className="min-w-0 flex-1 cursor-text rounded-lg border border-border bg-background px-2 py-1 text-sm font-medium text-foreground outline-none focus:border-primary"
        />
      ) : (
        <>
          <span className="truncate font-medium text-foreground">{canvas.title || untitled}</span>
          {canvas.pinned && <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
        </>
      );
      return (
        <div
          className="flex w-full min-w-0 items-center gap-2"
          data-tutorial={canvas.id === firstId ? "canvas-gallery.canvas" : undefined}
        >
          <Network className="mr-1 size-[18px] shrink-0 text-primary" aria-hidden="true" />
          {secondLine === null ? (
            titleLine
          ) : (
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex min-w-0 items-center gap-2">{titleLine}</div>
              <span className="mt-0.5 truncate text-xs leading-4 text-muted-foreground">
                {secondLine}
              </span>
            </div>
          )}
        </div>
      );
    },
    [t, untitled, firstId, rename, changeDraft, finishRename]
  );

  const columns = useMemo<DataTableColumnDef<Canvas>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("canvas.columns.title"),
        value: (canvas) => canvas.title || untitled,
        width: 46,
        rich: true,
        cell: (canvas) => renderTitle(canvas, null),
      },
      {
        id: "nodes",
        kind: "number",
        header: t("canvas.columns.nodes"),
        value: (canvas) => canvas.doc.nodes.length,
        width: 10,
        align: "end",
        cell: (canvas) => (
          <span className="text-muted-foreground">
            {canvas.doc.nodes.length.toLocaleString(language)}
          </span>
        ),
      },
      {
        id: "edges",
        kind: "number",
        header: t("canvas.columns.edges"),
        value: (canvas) => canvas.doc.edges.length,
        width: 12,
        align: "end",
        cell: (canvas) => (
          <span className="text-muted-foreground">
            {canvas.doc.edges.length.toLocaleString(language)}
          </span>
        ),
      },
      {
        id: "size",
        kind: "number",
        header: t("canvas.columns.size"),
        value: (canvas) => canvas.sizeBytes,
        width: 10,
        align: "end",
        cell: (canvas) => (
          <span className="text-muted-foreground">{formatBytes(canvas.sizeBytes, language)}</span>
        ),
      },
      {
        id: "date",
        kind: "date",
        header: t("books.lastEdited"),
        value: (canvas) => canvas.contentUpdatedAt,
        width: 16,
        cell: (canvas) => (
          <span className="truncate text-muted-foreground">
            {new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
              new Date(canvas.contentUpdatedAt * 1000)
            )}
          </span>
        ),
      },
    ],
    [t, language, untitled, renderTitle]
  );

  const narrowColumns = useMemo<DataTableColumnDef<Canvas>[]>(
    () => [
      {
        id: "title",
        kind: "text",
        header: t("canvas.columns.title"),
        value: (canvas) => canvas.title || untitled,
        rich: true,
        cell: (canvas) =>
          renderTitle(
            canvas,
            `${t("canvas.nodeCount", { count: canvas.doc.nodes.length })} · ${formatBytes(canvas.sizeBytes, language)}`
          ),
      },
      narrowDateColumn<Canvas>({
        header: t("books.lastEdited"),
        value: (canvas) => canvas.contentUpdatedAt,
        text: (canvas) => shortDate(new Date(canvas.contentUpdatedAt * 1000), language),
        fullDate: (canvas) =>
          new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
            new Date(canvas.contentUpdatedAt * 1000)
          ),
      }),
    ],
    [t, language, untitled, renderTitle]
  );

  return (
    <GalleryTable
      tableId="gallery.canvas"
      label={t("canvas.collectionLabel")}
      columns={columns}
      narrowColumns={narrowColumns}
      minWidths={MIN_WIDTHS}
      rows={canvases}
      getRowId={(canvas) => canvas.id}
      rowHeight={ROW_HEIGHT}
      sort={sort}
      sorts={CANVAS_SORTS}
      onSortChange={onSortChange}
      onOpen={onOpen}
      rowActions={(canvas) => canvasActions(canvas, () => startRename(canvas))}
      rowActionsLabel={(canvas) => t("common.moreActionsFor", { title: canvas.title || untitled })}
      handleRef={setTableHandle}
    />
  );
}
