import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  FileDown,
  FileUp,
  Network,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { GridList, GridListItem } from "react-aria-components/GridList";
import { CanvasCard } from "@/components/canvas/CanvasCard";
import { CanvasSmallCard } from "@/components/canvas/CanvasSmallCard";
import { CanvasTable } from "@/components/canvas/CanvasTable";
import {
  DateRangeFilterFields,
  NOTE_FILTER_ACTIVE_CLASS,
  NoteFilterCountBadge,
} from "@/components/notes/NoteFilterFields";
import { gallerySortOptions } from "@/components/gallery/gallery-sort-options";
import { smallGridClass } from "@/components/gallery/small-grid";
import { useGalleryFocus } from "@/components/gallery/useGalleryFocus";
import { Modal } from "@/components/ui/Modal";
import type { ItemAction } from "@/components/ui";
import { CANVAS_SORTS, type CanvasSort } from "@/features/gallery";
import { Button } from "@/components/ui/Button";
import { SortSelect } from "@/components/ui/SortSelect";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { Tooltip } from "@/components/ui/Tooltip";
import { exportStoredCanvasFile, importCanvasFile } from "@/features/canvas/canvasFileTransfer";
import { countCanvasFilters, listCanvases } from "@/features/canvas/gallery-list-model";
import type { Canvas } from "@/features/canvas/types";
import { WidgetRiskNotice } from "@/features/canvas/WidgetRiskNotice";
import { useCanvasStore } from "@/features/canvas/store";
import { useSettingsStore } from "@/features/settings/store";
import { DEFAULT_CANVAS_FILTERS } from "@/features/settings/types";
import { GalleryLayoutToggle } from "@/components/gallery/GalleryLayoutToggle";
import { useGalleryLayout } from "@/components/gallery/useGalleryLayout";
import { useShortcuts } from "@/lib/shortcuts";
import type { CommandId } from "@/lib/shortcut-registry";

const CANVAS_SORT_COMMANDS: readonly { id: CommandId; sort: CanvasSort }[] = [
  { id: "canvas.sortTitleAsc", sort: "title-asc" },
  { id: "canvas.sortTitleDesc", sort: "title-desc" },
  { id: "canvas.sortDateNewest", sort: "date-desc" },
  { id: "canvas.sortDateOldest", sort: "date-asc" },
  { id: "canvas.sortNodesDesc", sort: "nodes-desc" },
  { id: "canvas.sortNodesAsc", sort: "nodes-asc" },
  { id: "canvas.sortEdgesDesc", sort: "edges-desc" },
  { id: "canvas.sortEdgesAsc", sort: "edges-asc" },
  { id: "canvas.sortSizeDesc", sort: "size-desc" },
  { id: "canvas.sortSizeAsc", sort: "size-asc" },
];

export function CanvasGallery() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const canvases = useCanvasStore((state) => state.canvases);
  const loadCanvases = useCanvasStore((state) => state.loadCanvases);
  const createCanvas = useCanvasStore((state) => state.createCanvas);
  const deleteCanvas = useCanvasStore((state) => state.deleteCanvas);
  const renameCanvas = useCanvasStore((state) => state.renameCanvas);
  const updateCanvas = useCanvasStore((state) => state.updateCanvas);
  const search = useSettingsStore((state) => state.canvasSearch);
  const setSearch = useSettingsStore((state) => state.setCanvasSearch);
  const sort = useSettingsStore((state) => state.canvasSort);
  const setSort = useSettingsStore((state) => state.setCanvasSort);
  const filters = useSettingsStore((state) => state.canvasFilters);
  const setFilters = useSettingsStore((state) => state.setCanvasFilters);
  const sortOptions = useMemo(() => gallerySortOptions(t, CANVAS_SORTS), [t]);
  const currentSortLabel = (sortOptions.find((option) => option.value === sort) ?? sortOptions[0])
    .label;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dateFromRef = useRef<HTMLButtonElement>(null);
  const textBoxSwitchId = useId();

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

  const filteredCanvases = useMemo(
    () => listCanvases(canvases, { search, filters, sort, language: i18n.language }),
    [canvases, search, filters, sort, i18n.language]
  );
  const activeFilterCount = countCanvasFilters(filters);
  const hasFilters = Boolean(search.trim()) || activeFilterCount > 0;

  const clearFilters = () => {
    setSearch("");
    setFilters({ ...DEFAULT_CANVAS_FILTERS, showAdvanced: filters.showAdvanced });
  };

  const openAdvancedFilters = () => {
    setFilters({ showAdvanced: true });
    window.setTimeout(() => dateFromRef.current?.focus(), 0);
  };

  const focusSearch = () => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  };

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

  const { layout: galleryLayout, setLayout: setGalleryLayout } = useGalleryLayout(
    "canvas",
    canvases.length > 0
  );

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const gridAreaRef = useRef<HTMLDivElement>(null);
  const newCanvasButtonRef = useRef<HTMLButtonElement>(null);
  const itemIds = useMemo(() => filteredCanvases.map((canvas) => canvas.id), [filteredCanvases]);
  const { changeSort, rememberItem, rememberedTarget, onFocusCapture, tableHandleRef } =
    useGalleryFocus({
      containerRef: gridAreaRef,
      itemIds,
      layout: galleryLayout,
      sort,
      onSortChange: setSort,
    });

  useShortcuts(
    CANVAS_SORT_COMMANDS.map(({ id, sort: commandSort }) => ({
      id,
      onTrigger: () => changeSort(commandSort),
    })),
    { enabled: canvases.length > 0 }
  );

  const pendingDeleteCanvas = canvases.find((canvas) => canvas.id === pendingDeleteId) ?? null;

  const requestDelete = (id: string) => {
    rememberItem(id);
    setPendingDeleteId(id);
  };

  const confirmDelete = async () => {
    const id = pendingDeleteId;
    if (id === null) return;
    await deleteCanvas(id);
    setPendingDeleteId(null);
  };

  const canvasActions = (canvas: Canvas, startRename: () => void): ItemAction[] => [
    {
      id: "export",
      label: t("canvas.exportCanvas"),
      icon: FileDown,
      commandId: "canvasItem.export",
      onAction: () => void handleExport(canvas.id),
    },
    {
      id: "pin",
      label: canvas.pinned ? t("canvas.unpinCanvas") : t("canvas.pinCanvas"),
      icon: canvas.pinned ? PinOff : Pin,
      commandId: "canvasItem.togglePinned",
      onAction: () => void updateCanvas(canvas.id, { pinned: !canvas.pinned }),
    },
    {
      id: "rename",
      label: t("canvas.renameCanvas"),
      icon: Pencil,
      commandId: "canvasItem.rename",
      onAction: startRename,
    },
    {
      id: "delete",
      label: t("canvas.deleteCanvas"),
      icon: Trash2,
      isDestructive: true,
      commandId: "canvasItem.delete",
      onAction: () => requestDelete(canvas.id),
    },
  ];

  useShortcuts([
    { id: "canvas.newCanvas", onTrigger: () => void handleCreate() },
    { id: "canvas.importCanvas", onTrigger: () => void handleImport() },
  ]);

  useShortcuts(
    [
      {
        id: "common.find",
        allowInInput: true,
        onTrigger: () => {
          if (document.activeElement === searchInputRef.current) openAdvancedFilters();
          else focusSearch();
        },
      },
      { id: "canvas.advancedFilters", allowInInput: true, onTrigger: openAdvancedFilters },
      { id: "canvas.clearFilters", enabled: hasFilters, onTrigger: clearFilters },
    ],
    { enabled: canvases.length > 0 }
  );

  return (
    <div className="@container h-full overflow-auto p-4 sm:p-8">
      <div className="mb-6 grid gap-4 @3xl:mb-8 @3xl:grid-cols-[minmax(0,1fr)_auto]">
        <div className="row-start-1">
          <h1 data-route-heading className="text-xl font-semibold tracking-tight @3xl:text-2xl">
            {t("canvas.title")}
          </h1>
          {canvases.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {hasFilters
                ? t("canvas.matchingCount", {
                    count: filteredCanvases.length,
                    total: canvases.length,
                  })
                : t("canvas.canvasCount", { count: canvases.length })}
            </p>
          )}
        </div>

        {canvases.length > 0 && (
          <div className="@container row-start-3 rounded-lg border border-border bg-card p-3 shadow-sm @3xl:col-span-2 @3xl:row-start-2">
            <div className="flex gap-3">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("canvas.searchPlaceholder")}
                  className="h-11 w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={filters.showAdvanced ? "secondary" : "ghost"}
                  onClick={() => setFilters({ showAdvanced: !filters.showAdvanced })}
                  aria-expanded={filters.showAdvanced}
                  aria-label={
                    activeFilterCount > 0
                      ? t("notes.filtersActive", { count: activeFilterCount })
                      : t("notes.advancedFilters")
                  }
                  className={`relative h-11 shrink-0 border border-border ${
                    activeFilterCount > 0 ? NOTE_FILTER_ACTIVE_CLASS : ""
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="hidden @sm:inline">{t("notes.advancedFilters")}</span>
                  <NoteFilterCountBadge count={activeFilterCount} />
                </Button>
                {hasFilters && (
                  <Tooltip content={t("notes.clearFilters")}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        clearFilters();
                        searchInputRef.current?.focus();
                      }}
                      className="h-11 border border-border px-3"
                      aria-label={t("notes.clearFilters")}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </Tooltip>
                )}
              </div>
            </div>

            {filters.showAdvanced && (
              <div className="mt-3 grid gap-3 border-t border-border pt-3 @md:grid-cols-2 @3xl:grid-cols-3">
                <DateRangeFilterFields
                  dateFrom={filters.dateFrom}
                  dateTo={filters.dateTo}
                  onDateFromChange={(dateFrom) => setFilters({ dateFrom })}
                  onDateToChange={(dateTo) => setFilters({ dateTo })}
                  fromLabel={t("canvas.dateFrom")}
                  toLabel={t("canvas.dateTo")}
                  fromRef={dateFromRef}
                />
                <div className="flex min-h-9 items-center justify-between gap-3 self-end">
                  <label htmlFor={textBoxSwitchId} className="text-sm text-foreground">
                    {t("canvas.searchTextBoxes")}
                  </label>
                  <Switch
                    id={textBoxSwitchId}
                    checked={filters.searchTextBoxes}
                    onChange={(searchTextBoxes) => setFilters({ searchTextBoxes })}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="row-start-2 flex flex-wrap items-center gap-1 @min-[700px]:gap-2 @3xl:col-start-2 @3xl:row-start-1 @3xl:ml-auto">
          {canvases.length > 0 && (
            <SortSelect
              look="responsive"
              value={sort}
              options={sortOptions}
              onChange={setSort}
              triggerLabel={t("canvas.sortTrigger", { sort: currentSortLabel })}
            />
          )}
          {canvases.length > 0 && (
            <GalleryLayoutToggle layout={galleryLayout} onChange={setGalleryLayout} />
          )}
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
              <span className="hidden @min-[700px]:inline">{t("canvas.importCanvas")}</span>
            </Button>
          </Tooltip>
          <Tooltip content={t("canvas.newCanvas")}>
            <Button
              ref={newCanvasButtonRef}
              onClick={() => void handleCreate()}
              aria-label={t("canvas.newCanvas")}
              data-tutorial="canvas-gallery.new"
            >
              <Plus className="size-5" aria-hidden="true" />
              <span className="hidden @min-[700px]:inline">{t("canvas.newCanvas")}</span>
            </Button>
          </Tooltip>
        </div>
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
        <div ref={gridAreaRef} onFocusCapture={onFocusCapture}>
          {galleryLayout === "list" ? (
            <div data-gallery-layout="list" data-focus-pane-entry="">
              <CanvasTable
                canvases={filteredCanvases}
                sort={sort}
                onSortChange={changeSort}
                onOpen={(canvas) => navigate(`/canvas/${canvas.id}`)}
                onRename={(id, title) => void renameCanvas(id, title)}
                canvasActions={canvasActions}
                handleRef={tableHandleRef}
              />
            </div>
          ) : (
            <GridList
              data-gallery-layout={galleryLayout}
              aria-label={t("canvas.collectionLabel")}
              data-focus-pane-entry=""
              items={filteredCanvases}
              dependencies={[filteredCanvases[0]?.id, galleryLayout]}
              layout="grid"
              selectionMode="none"
              onAction={(key) => navigate(`/canvas/${key}`)}
              className={
                galleryLayout === "small"
                  ? smallGridClass("canvas")
                  : "grid grid-cols-1 gap-4 @sm:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4"
              }
            >
              {(canvas) =>
                galleryLayout === "small" ? (
                  <CanvasSmallCard
                    canvas={canvas}
                    tutorialAnchor={
                      canvas.id === filteredCanvases[0]?.id ? "canvas-gallery.canvas" : undefined
                    }
                    onOpen={() => navigate(`/canvas/${canvas.id}`)}
                    onRename={(id, title) => void renameCanvas(id, title)}
                    actions={canvasActions}
                  />
                ) : (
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
                      onTogglePinned={() =>
                        void updateCanvas(canvas.id, { pinned: !canvas.pinned })
                      }
                      onDelete={() => void deleteCanvas(canvas.id)}
                      onExport={() => void handleExport(canvas.id)}
                    />
                  </GridListItem>
                )
              }
            </GridList>
          )}
        </div>
      )}

      <Modal
        isOpen={pendingDeleteCanvas !== null}
        onClose={() => setPendingDeleteId(null)}
        title={t("canvas.deleteCanvas")}
        role="alertdialog"
        restoreFocusTarget={() => rememberedTarget(newCanvasButtonRef.current)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPendingDeleteId(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()}>
              {t("canvas.deleteCanvas")}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">{t("canvas.deleteCanvasConfirm")}</p>
      </Modal>

      <WidgetRiskNotice
        isOpen={canvasAwaitingWidgetNotice !== null}
        onClose={openCanvasAfterWidgetNotice}
      />
    </div>
  );
}
