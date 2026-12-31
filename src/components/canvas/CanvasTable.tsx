import { type Ref, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Network, Pin } from "lucide-react";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import type { ItemAction } from "@/components/ui";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import type { Canvas } from "@/features/canvas/types";
import { CANVAS_SORTS, type CanvasSort } from "@/features/gallery";
import { formatBytes } from "@/lib/format-bytes";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

const ROW_HEIGHT = 44;

interface RenameSession {
  id: string;
  draft: string;
}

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
  const [rename, setRename] = useState<RenameSession | null>(null);
  const renameRef = useRef<RenameSession | null>(null);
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

  const startRename = useCallback((canvas: Canvas) => {
    const session = { id: canvas.id, draft: canvas.title };
    renameRef.current = session;
    setRename(session);
  }, []);

  const changeDraft = useCallback((draft: string) => {
    if (renameRef.current === null) return;
    renameRef.current = { ...renameRef.current, draft };
    setRename(renameRef.current);
  }, []);

  const finishRename = useCallback(
    (save: boolean) => {
      const session = renameRef.current;
      if (session === null) return;
      renameRef.current = null;
      setRename(null);
      const canvas = canvases.find((item) => item.id === session.id);
      if (save && canvas !== undefined && session.draft !== canvas.title) {
        onRename(session.id, session.draft);
        pendingFocusRef.current = session.id;
      }
      tableRef.current?.focusRow(session.id);
    },
    [canvases, onRename]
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
        cell: (canvas) => {
          const isRenaming = rename?.id === canvas.id;
          return (
            <div
              className="flex w-full min-w-0 items-center gap-2"
              data-tutorial={canvas.id === firstId ? "canvas-gallery.canvas" : undefined}
            >
              <Network className="mr-1 size-[18px] shrink-0 text-primary" aria-hidden="true" />
              {isRenaming ? (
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
                  <span className="truncate font-medium text-foreground">
                    {canvas.title || untitled}
                  </span>
                  {canvas.pinned && (
                    <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </>
              )}
            </div>
          );
        },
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
    [t, language, untitled, firstId, rename, changeDraft, finishRename]
  );

  return (
    <GalleryTable
      tableId="gallery.canvas"
      label={t("canvas.collectionLabel")}
      columns={columns}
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
