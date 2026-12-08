import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from "react-aria-components";
import {
  Circle,
  Download,
  Eraser,
  Hand,
  ImagePlus,
  LayoutTemplate,
  Layers,
  Maximize2,
  MoreHorizontal,
  MousePointer2,
  PaintBucket,
  PenLine,
  Pentagon,
  Pencil,
  SlidersHorizontal,
  Square,
  Type,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { CommandPaletteButton } from "@/components/command-palette/CommandPaletteButton";
import { Button, Select } from "@/components/ui";
import { UnsavedChangesGuard } from "@/components/ui/UnsavedChangesGuard";
import { BackIcon } from "@/components/icons";
import { CoverChrome } from "@/components/cover-designer/CoverChrome";
import { CoverExportDialog } from "@/components/cover-designer/CoverExportDialog";
import { CoverStage } from "@/components/cover-designer/CoverStage";
import { Tooltip } from "@/components/ui/Tooltip";
import { CoverTemplatePicker } from "@/components/cover-designer/CoverTemplatePicker";
import { LayersCard } from "@/components/cover-designer/LayersCard";
import { PropertiesCard, type CoverToolDefaults } from "@/components/cover-designer/PropertiesCard";
import { useBookStore } from "@/features/books/store";
import { CanvasImageError } from "@/features/canvas/encodeCanvasImage";
import {
  createCoverEditor,
  type CoverAction,
  type CoverEditor,
  type CoverEditorSnapshot,
  type CoverTool,
} from "@/features/covers/editor/cover-editor";
import type { CoverExportFormat } from "@/features/covers/export-v2";
import { createCoverController } from "@/features/covers/stage/cover-controller";
import type { CoverStageView } from "@/features/covers/stage/cover-frame-scene";
import { ingestCoverImage, pruneImages } from "@/features/covers/image-ingest";
import { ZOOM_STEP } from "@/features/covers/editor/stage-view";
import { createDefaultScene, PRESETS } from "@/features/covers/scene/defaults";
import { openCoverScene } from "@/features/covers/scene/fit-labels";
import { isNewerSceneV2, loadSceneV2 } from "@/features/covers/scene/migrate-v2";
import { withCoverPreset } from "@/features/covers/scene/templates";
import { browserCoverMeasure, coverSceneSvg, rasterizeCoverSvg } from "@/features/covers/scene/svg";
import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";
import { useShortcuts } from "@/lib/shortcuts";

const DEFAULT_PRESET = "6x9";
const FALLBACK_DOC = createDefaultScene(DEFAULT_PRESET).doc;
const EMPTY_SNAPSHOT = createCoverEditor(loadSceneV2(null, FALLBACK_DOC)).getSnapshot();
const BUCKET_COLOR_FALLBACK = "#4a6fa5";
/** The width a new Cover Line draws with, in doc px, as the tool default. */
const DEFAULT_STROKE_WIDTH_PX = 4;
/** The Maps keyboard pan step, in page millimetres. */
const PAN_STEP_MM = 20;

function subscribeNoop(): () => void {
  return () => {};
}

function getEmptySnapshot(): CoverEditorSnapshot {
  return EMPTY_SNAPSHOT;
}

const EMPTY_VIEW: CoverStageView = {
  selectedId: null,
  tool: "select",
  zoom: 1,
  panX: 0,
  panY: 0,
};

function getEmptyView(): CoverStageView {
  return EMPTY_VIEW;
}

export function CoverDesigner() {
  const { t } = useTranslation();
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();

  const { currentBook: storeBook, loadBook, updateBook } = useBookStore();
  // The store can still hold the Book opened before this route until loadBook resolves.
  const currentBook = storeBook?.id === bookId ? storeBook : null;
  const [editor, setEditor] = useState<CoverEditor | null>(null);
  const [tool, setTool] = useState<CoverTool>("select");
  const [defaults, setDefaults] = useState<CoverToolDefaults>({
    strokeColor: "#000000",
    strokeWidth: DEFAULT_STROKE_WIDTH_PX,
    fillColor: BUCKET_COLOR_FALLBACK,
  });
  // The Layers card is shut until the belt asks for it, as in Maps.
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersFullHeight, setLayersFullHeight] = useState(false);
  const [propertiesMinimised, setPropertiesMinimised] = useState(false);
  const [propertiesFullHeight, setPropertiesFullHeight] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [insertError, setInsertError] = useState<string | null>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);

  // The controller lives as long as its editor: it owns the view, so a new one
  // would drop the zoom, pan and tool. It reads the tool defaults and the
  // localized Layer names through refs, so picking a colour or changing the
  // language never rebuilds it.
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;
  const layerNames = {
    label: t("cover.svg.layerNames.label"),
    line: t("cover.svg.layerNames.line"),
    ellipse: t("cover.svg.layerNames.ellipse"),
    rectangle: t("cover.svg.layerNames.rectangle"),
    polygon: t("cover.svg.layerNames.polygon"),
  };
  const layerNamesRef = useRef(layerNames);
  layerNamesRef.current = layerNames;
  const controller = useMemo(
    () =>
      editor === null
        ? null
        : createCoverController(editor, {
            strokeColor: () => defaultsRef.current.strokeColor,
            fillColor: () => defaultsRef.current.fillColor,
            strokeWidth: () => defaultsRef.current.strokeWidth,
            layerNames: () => layerNamesRef.current,
          }),
    [editor]
  );
  const view = useSyncExternalStore(
    controller?.subscribe ?? subscribeNoop,
    controller?.view ?? getEmptyView
  );

  const snapshot = useSyncExternalStore(
    editor?.subscribe ?? subscribeNoop,
    editor?.getSnapshot ?? getEmptySnapshot
  );
  const readOnly = isNewerSceneV2(snapshot.scene);

  useEffect(() => {
    if (bookId) void loadBook(bookId);
  }, [bookId, loadBook]);

  useEffect(() => {
    if (!currentBook || editor !== null) return;
    const scene = openCoverScene(currentBook.coverData, FALLBACK_DOC, browserCoverMeasure);
    if (scene.layers.length === 0 && !isNewerSceneV2(scene)) setPickerOpen(true);
    setEditor(createCoverEditor(scene));
  }, [currentBook, editor]);

  useEffect(() => {
    controller?.setTool(tool);
  }, [controller, tool]);

  const doc = snapshot.scene.doc;
  const zoomPercent = Math.round(view.zoom * 100);

  const dispatch = useCallback(
    (action: CoverAction) => {
      if (editor === null || readOnly) return;
      editor.dispatch(action);
    },
    [editor, readOnly]
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (readOnly || bookId === undefined || editor === null) return false;
    setIsSaving(true);
    try {
      const scene = pruneImages(editor.getSnapshot().scene);
      const coverData = JSON.stringify(scene);
      const coverImagePath = await rasterizeCoverSvg(
        coverSceneSvg(scene, browserCoverMeasure),
        scene.doc.width,
        scene.doc.height
      );
      await updateBook(bookId, { coverData, coverImagePath });
      editor.markSaved();
      return true;
    } catch (error) {
      console.error("Failed to save cover:", error);
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [bookId, updateBook, readOnly, editor]);

  const handleExport = useCallback(
    async (format: CoverExportFormat, dpi: number) => {
      if (editor === null) throw new Error("The Cover editor is not ready");
      // The export core is lazy so its rasterizers stay out of the editor chunk.
      const { exportCover } = await import("@/features/covers/export-v2");
      const result = await exportCover(
        pruneImages(editor.getSnapshot().scene),
        { format, dpi },
        browserCoverMeasure
      );
      const filename = `${currentBook?.title || "cover"}.${result.ext}`;

      if (IS_WEB) {
        const fs = await getFileSystem();
        fs.downloadFile(filename, result.bytes, result.mimeType);
        return;
      }
      const dialog = await getDialog();
      const filePath = await dialog.save({
        defaultPath: filename,
        filters: [{ name: result.ext.toUpperCase(), extensions: [result.ext] }],
      });
      if (filePath) {
        const fs = await getFileSystem();
        await fs.writeFile(filePath, result.bytes);
      }
    },
    [editor, currentBook?.title]
  );

  const handleBack = useCallback(() => {
    navigate(`/book/${bookId}`);
  }, [navigate, bookId]);

  const openInsertPicker = useCallback(() => {
    insertInputRef.current?.click();
  }, []);

  // Insert is a tool with a card, and its key also opens the chooser at once,
  // so a keyboard author adds a Picture without walking to the card.
  const selectInsertTool = useCallback(() => {
    setTool("insert");
    openInsertPicker();
  }, [openInsertPicker]);

  const openTemplates = useCallback(() => {
    if (!readOnly) setPickerOpen(true);
  }, [readOnly]);

  const openExport = useCallback(() => setExportOpen(true), []);

  const handleInsertFile = useCallback(
    async (file: File) => {
      try {
        const image = await ingestCoverImage(file, doc);
        setInsertError(null);
        dispatch({ type: "addPicture", ...image });
        // The picture is in and selected: Select is the tool that can place it.
        setTool("select");
      } catch (error) {
        if (!(error instanceof CanvasImageError)) throw error;
        setInsertError(t("cover.svg.insertFailed"));
      }
    },
    [dispatch, doc, t]
  );

  useShortcuts([
    {
      id: "coverDesigner.templates",
      onTrigger: openTemplates,
    },
    {
      id: "common.save",
      onTrigger: () => void handleSave(),
      allowInInput: true,
    },
    {
      id: "coverDesigner.export",
      onTrigger: openExport,
    },
    {
      id: "common.undo",
      onTrigger: () => dispatch({ type: "undo" }),
    },
    {
      id: "common.redo",
      onTrigger: () => dispatch({ type: "redo" }),
    },
    {
      id: "common.delete",
      onTrigger: () => {
        const id = snapshot.selectedId;
        if (id !== null) dispatch({ type: "remove", id });
      },
    },
    {
      id: "coverDesigner.duplicate",
      onTrigger: () => {
        const id = snapshot.selectedId;
        if (id !== null) dispatch({ type: "duplicate", id });
      },
      preventDefault: true,
    },
    {
      id: "coverDesigner.nudgeUp",
      onTrigger: () => dispatch({ type: "nudge", dx: 0, dy: -1 }),
    },
    {
      id: "coverDesigner.nudgeDown",
      onTrigger: () => dispatch({ type: "nudge", dx: 0, dy: 1 }),
    },
    {
      id: "coverDesigner.nudgeLeft",
      onTrigger: () => dispatch({ type: "nudge", dx: -1, dy: 0 }),
    },
    {
      id: "coverDesigner.nudgeRight",
      onTrigger: () => dispatch({ type: "nudge", dx: 1, dy: 0 }),
    },
    {
      id: "coverDesigner.nudgeUpFar",
      onTrigger: () => dispatch({ type: "nudge", dx: 0, dy: -10 }),
    },
    {
      id: "coverDesigner.nudgeDownFar",
      onTrigger: () => dispatch({ type: "nudge", dx: 0, dy: 10 }),
    },
    {
      id: "coverDesigner.nudgeLeftFar",
      onTrigger: () => dispatch({ type: "nudge", dx: -10, dy: 0 }),
    },
    {
      id: "coverDesigner.nudgeRightFar",
      onTrigger: () => dispatch({ type: "nudge", dx: 10, dy: 0 }),
    },
    {
      id: "coverDesigner.sendBackward",
      onTrigger: () => {
        const id = snapshot.selectedId;
        if (id !== null) dispatch({ type: "moveDown", id });
      },
    },
    {
      id: "coverDesigner.bringForward",
      onTrigger: () => {
        const id = snapshot.selectedId;
        if (id !== null) dispatch({ type: "moveUp", id });
      },
    },
    {
      id: "coverDesigner.clearSelection",
      onTrigger: () => dispatch({ type: "select", id: null }),
    },
    {
      id: "common.zoomIn",
      onTrigger: () => controller?.zoomBy(ZOOM_STEP),
    },
    {
      id: "common.zoomOut",
      onTrigger: () => controller?.zoomBy(1 / ZOOM_STEP),
    },
    {
      id: "coverDesigner.zoomFit",
      onTrigger: () => controller?.fit(),
    },
    {
      id: "coverDesigner.panLeft",
      onTrigger: () => controller?.panBy(-PAN_STEP_MM, 0),
    },
    {
      id: "coverDesigner.panRight",
      onTrigger: () => controller?.panBy(PAN_STEP_MM, 0),
    },
    {
      id: "coverDesigner.panUp",
      onTrigger: () => controller?.panBy(0, -PAN_STEP_MM),
    },
    {
      id: "coverDesigner.panDown",
      onTrigger: () => controller?.panBy(0, PAN_STEP_MM),
    },
    {
      id: "coverDesigner.turnLeft",
      onTrigger: () => dispatch({ type: "turnBy", degrees: -15 }),
    },
    {
      id: "coverDesigner.turnRight",
      onTrigger: () => dispatch({ type: "turnBy", degrees: 15 }),
    },
    {
      id: "coverDesigner.toolSelect",
      onTrigger: () => setTool("select"),
    },
    {
      id: "coverDesigner.toolHand",
      onTrigger: () => setTool("hand"),
    },
    {
      id: "coverDesigner.toolText",
      onTrigger: () => setTool("text"),
    },
    {
      id: "coverDesigner.toolPencil",
      onTrigger: () => setTool("pencil"),
    },
    {
      id: "coverDesigner.toolPen",
      onTrigger: () => setTool("pen"),
    },
    {
      id: "coverDesigner.toolEllipse",
      onTrigger: () => setTool("ellipse"),
    },
    {
      id: "coverDesigner.toolRectangle",
      onTrigger: () => setTool("rectangle"),
    },
    {
      id: "coverDesigner.toolPolygon",
      onTrigger: () => setTool("polygon"),
    },
    {
      id: "coverDesigner.toolEraser",
      onTrigger: () => setTool("eraser"),
    },
    {
      id: "coverDesigner.toolBucket",
      onTrigger: () => setTool("bucket"),
    },
    {
      id: "coverDesigner.toolInsert",
      onTrigger: selectInsertTool,
    },
    {
      id: "coverDesigner.alignLeft",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "left" }),
    },
    {
      id: "coverDesigner.alignHCenter",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "hcenter" }),
    },
    {
      id: "coverDesigner.alignRight",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "right" }),
    },
    {
      id: "coverDesigner.alignTop",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "top" }),
    },
    {
      id: "coverDesigner.alignVCenter",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "vcenter" }),
    },
    {
      id: "coverDesigner.alignBottom",
      enabled: snapshot.selectedId !== null,
      onTrigger: () => dispatch({ type: "align", edge: "bottom" }),
    },
  ]);

  if (!currentBook) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  }

  const tools = [
    { id: "select", label: t("cover.svg.toolSelect"), Icon: MousePointer2 },
    { id: "hand", label: t("cover.svg.toolHand"), Icon: Hand },
    { id: "text", label: t("cover.svg.toolText"), Icon: Type },
    { id: "pencil", label: t("cover.svg.toolPencil"), Icon: Pencil },
    { id: "pen", label: t("cover.svg.toolPen"), Icon: PenLine },
    { id: "bucket", label: t("cover.svg.toolBucket"), Icon: PaintBucket },
    { id: "ellipse", label: t("cover.svg.toolEllipse"), Icon: Circle },
    { id: "rectangle", label: t("cover.svg.toolRectangle"), Icon: Square },
    { id: "polygon", label: t("cover.svg.toolPolygon"), Icon: Pentagon },
    { id: "eraser", label: t("cover.svg.toolEraser"), Icon: Eraser },
    { id: "insert", label: t("cover.svg.toolInsert"), Icon: ImagePlus },
  ] satisfies { id: CoverTool; label: string; Icon: typeof MousePointer2 }[];

  // The Cover-only controls live in the top-right pill, and the narrow page
  // folds them into one overflow popover: the same elements render in both,
  // and the stylesheet shows one copy at a time.
  const templatesButton = (
    <Tooltip content={t("cover.templates")}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("cover.templates")}
        disabled={readOnly}
        onClick={openTemplates}
        data-tutorial="cover-designer.templates"
      >
        <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
  const sizeSelect = (
    <div data-tutorial="cover-designer.size">
      <Select
        variant="chip-inline"
        ariaLabel={t("cover.sizePreset")}
        value={doc.presetId ?? DEFAULT_PRESET}
        onChange={(id) => dispatch({ type: "replace", scene: withCoverPreset(snapshot.scene, id) })}
        options={PRESETS.map((preset) => ({ value: preset.id, label: preset.name }))}
        isDisabled={readOnly}
      />
    </div>
  );
  const exportButton = (
    <Tooltip content={t("cover.export")}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("cover.export")}
        onClick={openExport}
        data-tutorial="cover-designer.export"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
  const saveButton = (
    <Button
      variant="secondary"
      size="sm"
      disabled={!snapshot.dirty || isSaving || readOnly}
      onClick={() => void handleSave()}
    >
      {isSaving ? t("common.loading") : snapshot.dirty ? t("cover.saveCover") : t("cover.saved")}
    </Button>
  );

  return (
    <main data-owns-arrows className="relative h-full min-h-0 w-full overflow-hidden @container">
      <h1 data-route-heading className="sr-only">
        {t("cover.title")}
      </h1>

      {readOnly && (
        <div
          role="status"
          className="absolute left-1/2 top-14 z-20 max-w-[calc(100%-6rem)] -translate-x-1/2 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground shadow-lg"
        >
          {t("cover.newerVersionReadOnly")}
        </div>
      )}

      <CoverChrome
        slots={{
          topLeft: (
            <>
              <Tooltip content={t("common.back")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("common.back")}
                  onClick={handleBack}
                >
                  <BackIcon className="h-5 w-5" aria-hidden="true" />
                </Button>
              </Tooltip>
              <span
                data-cover-title=""
                className="max-w-40 truncate px-1 text-sm font-medium max-sm:hidden"
              >
                {currentBook.title}
              </span>
              <Tooltip content={t("cover.undo")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.undo")}
                  disabled={!snapshot.canUndo || readOnly}
                  onClick={() => dispatch({ type: "undo" })}
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
              <Tooltip content={t("cover.redo")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.redo")}
                  disabled={!snapshot.canRedo || readOnly}
                  onClick={() => dispatch({ type: "redo" })}
                >
                  <Redo2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            </>
          ),
          beltLabel: t("cover.svg.toolBelt"),
          belt: (
            <>
              {tools.map(({ id, label, Icon }) => (
                <Tooltip key={id} content={label}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={label}
                    aria-pressed={tool === id}
                    onClick={() => (id === "insert" ? selectInsertTool() : setTool(id))}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Tooltip>
              ))}
              <Tooltip content={t("cover.svg.layers.title")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.layers.title")}
                  aria-pressed={layersOpen}
                  onClick={() => setLayersOpen((open) => !open)}
                  data-tutorial="cover-designer.layers cover-designer.labels cover-designer.pictures"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            </>
          ),
          insert:
            tool === "insert" ? (
              <>
                <Button variant="secondary" size="sm" onClick={openInsertPicker}>
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  {t("cover.svg.uploadPicture")}
                </Button>
                {insertError !== null && (
                  <p role="alert" className="text-sm text-destructive">
                    {insertError}
                  </p>
                )}
              </>
            ) : null,
          layers:
            layersOpen && editor !== null ? (
              <LayersCard
                editor={editor}
                snapshot={snapshot}
                readOnly={readOnly}
                onOpenProperties={() => setPropertiesMinimised(false)}
                onClose={() => setLayersOpen(false)}
                fullHeight={layersFullHeight}
                onToggleFullHeight={() => setLayersFullHeight((full) => !full)}
              />
            ) : null,
          stage:
            editor !== null && controller !== null ? (
              <CoverStage editor={editor} controller={controller} readOnly={readOnly} />
            ) : null,
          properties:
            editor === null ? null : propertiesMinimised ? (
              <Tooltip content={t("cover.svg.restoreProperties")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.restoreProperties")}
                  onClick={() => setPropertiesMinimised(false)}
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : (
              <PropertiesCard
                editor={editor}
                snapshot={snapshot}
                readOnly={readOnly}
                tool={tool}
                defaults={defaults}
                onDefaultsChange={(patch) => setDefaults((current) => ({ ...current, ...patch }))}
                fullHeight={propertiesFullHeight}
                onToggleFullHeight={() => setPropertiesFullHeight((full) => !full)}
                onMinimise={() => setPropertiesMinimised(true)}
              />
            ),
          topRight: (
            <>
              <div className="cover-pill-controls flex items-center gap-1">
                {templatesButton}
                {sizeSelect}
                {exportButton}
                {saveButton}
              </div>
              <div className="cover-pill-overflow">
                <DialogTrigger>
                  <AriaButton
                    aria-label={t("cover.svg.moreControls")}
                    className="inline-flex cursor-pointer items-center rounded-lg border border-border bg-card px-2 py-1.5 text-foreground outline-none transition-colors hover:bg-muted data-focus-visible:ring-2 data-focus-visible:ring-primary"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </AriaButton>
                  <Popover
                    placement="bottom end"
                    className="z-50 max-h-[80vh] w-60 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-lg"
                  >
                    <Dialog aria-label={t("cover.svg.moreControls")} className="outline-none">
                      <div className="flex flex-col gap-2">
                        {templatesButton}
                        {sizeSelect}
                        {exportButton}
                        {saveButton}
                      </div>
                    </Dialog>
                  </Popover>
                </DialogTrigger>
              </div>
              {/* The palette keeps its own button at every width, so a
                  touch-only author reaches it without opening the overflow. */}
              <CommandPaletteButton size="sm" />
            </>
          ),
          zoom: (
            <>
              <Tooltip content={t("cover.svg.zoomOut")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.zoomOut")}
                  onClick={() => controller?.zoomBy(1 / ZOOM_STEP)}
                >
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
              <span
                data-testid="cover-svg-zoom-percent"
                className="min-w-12 text-center text-xs tabular-nums"
              >
                {t("cover.svg.zoomPercent", { percent: zoomPercent })}
              </span>
              <Tooltip content={t("cover.svg.zoomIn")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.zoomIn")}
                  onClick={() => controller?.zoomBy(ZOOM_STEP)}
                >
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
              <Tooltip content={t("cover.svg.zoomFit")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.zoomFit")}
                  onClick={() => controller?.fit()}
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            </>
          ),
        }}
      />

      <input
        ref={insertInputRef}
        type="file"
        accept="image/*"
        data-testid="cover-insert-input"
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleInsertFile(file);
        }}
      />

      <CoverExportDialog
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        doc={doc}
        onExport={handleExport}
      />

      <CoverTemplatePicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        presetId={doc.presetId ?? DEFAULT_PRESET}
        title={currentBook.title}
        author={currentBook.authorName ?? ""}
        hasLayers={snapshot.scene.layers.length > 0}
        onApply={(scene) => dispatch({ type: "replace", scene })}
      />

      <UnsavedChangesGuard dirty={snapshot.dirty} onSave={handleSave} />
    </main>
  );
}
