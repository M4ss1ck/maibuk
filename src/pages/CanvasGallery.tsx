import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Network, Plus, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { GridList, GridListItem } from "react-aria-components/GridList";
import { CanvasCard } from "@/components/canvas/CanvasCard";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { Tooltip } from "@/components/ui/Tooltip";
import { exportStoredCanvasFile, importCanvasFile } from "@/features/canvas/canvasFileTransfer";
import { WidgetRiskNotice } from "@/features/canvas/WidgetRiskNotice";
import { useCanvasStore } from "@/features/canvas/store";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcuts } from "@/lib/shortcuts";

export function CanvasGallery() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canvases = useCanvasStore((state) => state.canvases);
  const loadCanvases = useCanvasStore((state) => state.loadCanvases);
  const createCanvas = useCanvasStore((state) => state.createCanvas);
  const deleteCanvas = useCanvasStore((state) => state.deleteCanvas);
  const renameCanvas = useCanvasStore((state) => state.renameCanvas);
  const updateCanvas = useCanvasStore((state) => state.updateCanvas);
  const search = useSettingsStore((state) => state.canvasSearch);
  const setSearch = useSettingsStore((state) => state.setCanvasSearch);

  const mounted = useRef(false);
  const importing = useRef(false);
  const [isImporting, setIsImporting] = useState(false);
  const [canvasAwaitingWidgetNotice, setCanvasAwaitingWidgetNotice] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    void loadCanvases();
  }, [loadCanvases]);

  const filteredCanvases = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? canvases.filter((canvas) => canvas.title.toLocaleLowerCase().includes(query))
      : canvases;
  }, [canvases, search]);

  const handleExport = async (id: string) => {
    const outcome = await exportStoredCanvasFile(id);
    if (outcome === "saved") toast.success(t("canvas.exportSuccess"));
    if (outcome === "failed") toast.error(t("canvas.exportFailed"));
  };

  const handleCreate = async () => {
    const canvas = await createCanvas({ title: "" });
    navigate(`/canvas/${canvas.id}`);
  };

  const handleImport = async () => {
    if (importing.current) return;
    importing.current = true;
    setIsImporting(true);
    const outcome = await importCanvasFile(createCanvas);
    if (outcome.status === "refused") toast.error(t(`canvas.importRefused.${outcome.reason}`));
    if (!mounted.current) return;
    importing.current = false;
    setIsImporting(false);
    if (outcome.status !== "created") return;
    if (outcome.hasWidgets && !useSettingsStore.getState().widgetRiskNoticeDismissed) {
      setCanvasAwaitingWidgetNotice(outcome.id);
    } else {
      navigate(`/canvas/${outcome.id}`);
    }
  };

  const openCanvasAfterWidgetNotice = () => {
    setCanvasAwaitingWidgetNotice(null);
    navigate(`/canvas/${canvasAwaitingWidgetNotice}`);
  };

  useShortcuts([
    { id: "canvas.newCanvas", onTrigger: () => void handleCreate() },
    { id: "canvas.importCanvas", onTrigger: () => void handleImport() },
  ]);

  return (
    <div className="@container h-full overflow-auto p-4 sm:p-8">
      <div className="mb-6 flex flex-col gap-4 sm:mb-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 data-route-heading className="text-xl font-semibold tracking-tight sm:text-2xl">
              {t("canvas.title")}
            </h1>
            {canvases.length > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("canvas.canvasCount", { count: canvases.length })}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Tooltip content={t("canvas.importCanvas")}>
              <Button
                variant="secondary"
                onClick={() => void handleImport()}
                className={isImporting ? "cursor-progress opacity-50" : ""}
                aria-disabled={isImporting || undefined}
                aria-label={t("canvas.importCanvas")}
                data-tutorial="canvas-gallery.import"
              >
                <FileUp className="size-5" aria-hidden="true" />
                <span className="hidden @lg:inline">{t("canvas.importCanvas")}</span>
              </Button>
            </Tooltip>
            <Tooltip content={t("canvas.newCanvas")}>
              <Button
                onClick={() => void handleCreate()}
                aria-label={t("canvas.newCanvas")}
                data-tutorial="canvas-gallery.new"
              >
                <Plus className="size-5" aria-hidden="true" />
                <span className="hidden @lg:inline">{t("canvas.newCanvas")}</span>
              </Button>
            </Tooltip>
          </div>
        </div>

        {canvases.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("canvas.searchPlaceholder")}
              className="h-11 w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>
        )}
      </div>

      {canvases.length === 0 ? (
        <div className="empty-state-enter flex flex-col items-center justify-center py-24 text-center">
          <Network className="mb-6 size-16 text-primary opacity-70" aria-hidden="true" />
          <h3 className="text-2xl font-semibold">{t("canvas.empty")}</h3>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            {t("canvas.emptyDescription")}
          </p>
          <Button size="lg" className="mt-6" onClick={() => void handleCreate()}>
            <Plus className="size-5" aria-hidden="true" />
            {t("canvas.newCanvas")}
          </Button>
        </div>
      ) : filteredCanvases.length === 0 ? (
        <p className="py-16 text-center text-muted-foreground">{t("canvas.noMatches")}</p>
      ) : (
        <GridList
          aria-label={t("canvas.collectionLabel")}
          data-focus-pane-entry=""
          items={filteredCanvases}
          layout="grid"
          selectionMode="none"
          onAction={(key) => navigate(`/canvas/${key}`)}
          className="grid grid-cols-1 gap-4 @sm:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4"
        >
          {(canvas) => (
            <GridListItem
              id={canvas.id}
              textValue={canvas.title || t("canvas.untitled")}
              className="cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <CanvasCard
                tutorialAnchor={
                  canvas.id === filteredCanvases[0]?.id ? "canvas-gallery.canvas" : undefined
                }
                canvas={canvas}
                onOpen={() => navigate(`/canvas/${canvas.id}`)}
                onRename={(title) => void renameCanvas(canvas.id, title)}
                onTogglePinned={() => void updateCanvas(canvas.id, { pinned: !canvas.pinned })}
                onDelete={() => void deleteCanvas(canvas.id)}
                onExport={() => void handleExport(canvas.id)}
              />
            </GridListItem>
          )}
        </GridList>
      )}

      <WidgetRiskNotice
        isOpen={canvasAwaitingWidgetNotice !== null}
        onClose={openCanvasAfterWidgetNotice}
      />
    </div>
  );
}
