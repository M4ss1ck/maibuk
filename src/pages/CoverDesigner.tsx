import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Circle,
  Download,
  Eraser,
  Hand,
  ImagePlus,
  LayoutTemplate,
  Maximize2,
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
import { CoverExportDialog } from "@/components/cover-designer/CoverExportDialog";
import { CoverStage } from "@/components/cover-designer/CoverStage";
import { CoverTemplatePicker } from "@/components/cover-designer/CoverTemplatePicker";
import { LayersCard } from "@/components/cover-designer/LayersCard";
import { PropertiesCard } from "@/components/cover-designer/PropertiesCard";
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
import { ingestCoverImage, pruneImages } from "@/features/covers/image-ingest";
import {
  PAN_STEP_PX,
  ZOOM_STEP,
  fitView,
  fitZoom,
  panBy,
  zoomBy,
  type StageView,
  type Viewport,
} from "@/features/covers/editor/stage-view";
import { createDefaultScene, PRESETS } from "@/features/covers/scene/defaults";
import { isNewerSceneV2, loadSceneV2 } from "@/features/covers/scene/migrate-v2";
import { withCoverPreset } from "@/features/covers/scene/templates";
import { browserCoverMeasure, coverSceneSvg, rasterizeCoverSvg } from "@/features/covers/scene/svg";
import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";
import { useShortcuts } from "@/lib/shortcuts";

const DEFAULT_PRESET = "6x9";
const FALLBACK_DOC = createDefaultScene(DEFAULT_PRESET).doc;
const EMPTY_SNAPSHOT = createCoverEditor(loadSceneV2(null, FALLBACK_DOC)).getSnapshot();

function subscribeNoop(): () => void {
  return () => {};
}

function getEmptySnapshot(): CoverEditorSnapshot {
  return EMPTY_SNAPSHOT;
}

export function CoverDesigner() {
  const { t } = useTranslation();
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();

  const { currentBook: storeBook, loadBook, updateBook } = useBookStore();
  // The store can still hold the Book opened before this route until loadBook resolves.
  const currentBook = storeBook?.id === bookId ? storeBook : null;
  const bookLoaded = currentBook !== null;
  const [editor, setEditor] = useState<CoverEditor | null>(null);
  const [view, setView] = useState<StageView>({ zoom: 1, panX: 0, panY: 0 });
  const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0 });
  const [tool, setTool] = useState<CoverTool>("select");
  const [bucketColor, setBucketColor] = useState("#4a6fa5");
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [insertError, setInsertError] = useState<string | null>(null);
  const stageAreaRef = useRef<HTMLDivElement>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);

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
    const scene = loadSceneV2(currentBook.coverData, FALLBACK_DOC);
    if (scene.layers.length === 0 && !isNewerSceneV2(scene)) setPickerOpen(true);
    setEditor(createCoverEditor(scene));
  }, [currentBook, editor]);

  useEffect(() => {
    const element = stageAreaRef.current;
    if (element === null) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[entries.length - 1]?.contentRect;
      if (rect !== undefined && rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
    // The stage area mounts only after the loading screen, so measure again once the Book is in.
  }, [bookLoaded]);

  const doc = snapshot.scene.doc;
  const fit = viewport.width > 0 && viewport.height > 0 ? fitZoom(doc, viewport) : 0;
  const zoomPercent = fit > 0 ? Math.round((view.zoom / fit) * 100) : Math.round(view.zoom * 100);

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

  const changeView = useCallback((next: StageView) => setView(next), []);

  const openInsertPicker = useCallback(() => {
    insertInputRef.current?.click();
  }, []);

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
      onTrigger: () => setView((current) => zoomBy(current, ZOOM_STEP, doc, viewport)),
    },
    {
      id: "common.zoomOut",
      onTrigger: () => setView((current) => zoomBy(current, 1 / ZOOM_STEP, doc, viewport)),
    },
    {
      id: "coverDesigner.zoomFit",
      onTrigger: () => setView(fitView(doc, viewport)),
    },
    {
      id: "coverDesigner.panLeft",
      onTrigger: () => setView((current) => panBy(current, PAN_STEP_PX, 0)),
    },
    {
      id: "coverDesigner.panRight",
      onTrigger: () => setView((current) => panBy(current, -PAN_STEP_PX, 0)),
    },
    {
      id: "coverDesigner.panUp",
      onTrigger: () => setView((current) => panBy(current, 0, PAN_STEP_PX)),
    },
    {
      id: "coverDesigner.panDown",
      onTrigger: () => setView((current) => panBy(current, 0, -PAN_STEP_PX)),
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
      onTrigger: openInsertPicker,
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

  return (
    <main data-owns-arrows className="relative h-full min-h-0 w-full overflow-hidden @container">
      <h1 data-route-heading className="sr-only">
        {t("cover.title")}
      </h1>
      <div ref={stageAreaRef} className="absolute inset-0">
        {/* The stage fits the page on its first measure, so it waits for the real Cover. */}
        {editor !== null && (
          <CoverStage
            editor={editor}
            snapshot={snapshot}
            view={view}
            onViewChange={changeView}
            tool={tool}
            readOnly={readOnly}
            bucketColor={bucketColor}
          />
        )}
      </div>

      {readOnly && (
        <div
          role="status"
          className="absolute left-1/2 top-14 z-20 max-w-[calc(100%-6rem)] -translate-x-1/2 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground shadow-lg"
        >
          {t("cover.newerVersionReadOnly")}
        </div>
      )}

      {insertError !== null && (
        <div
          role="alert"
          className="absolute left-1/2 top-14 z-20 max-w-[calc(100%-6rem)] -translate-x-1/2 rounded-lg border border-destructive bg-card px-3 py-2 text-sm text-destructive shadow-lg"
        >
          {insertError}
        </div>
      )}

      {/* On a phone the bar is wider than the screen: it scrolls sideways (Tab
          scrolls the focused button into view) rather than clipping Save. */}
      <div className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1 shadow-lg *:shrink-0">
        <Button variant="ghost" size="sm" aria-label={t("common.back")} onClick={handleBack}>
          <BackIcon className="h-5 w-5" aria-hidden="true" />
        </Button>
        <span className="max-w-40 truncate px-1 text-sm font-medium max-sm:hidden">
          {currentBook.title}
        </span>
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
        <div data-tutorial="cover-designer.size">
          <Select
            variant="chip"
            ariaLabel={t("cover.sizePreset")}
            value={doc.presetId ?? DEFAULT_PRESET}
            onChange={(id) =>
              dispatch({ type: "replace", scene: withCoverPreset(snapshot.scene, id) })
            }
            options={PRESETS.map((preset) => ({ value: preset.id, label: preset.name }))}
            isDisabled={readOnly}
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.undo")}
          disabled={!snapshot.canUndo || readOnly}
          onClick={() => dispatch({ type: "undo" })}
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.redo")}
          disabled={!snapshot.canRedo || readOnly}
          onClick={() => dispatch({ type: "redo" })}
        >
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.export")}
          onClick={openExport}
          data-tutorial="cover-designer.export"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!snapshot.dirty || isSaving || readOnly}
          onClick={() => void handleSave()}
        >
          {isSaving
            ? t("common.loading")
            : snapshot.dirty
              ? t("cover.saveCover")
              : t("cover.saved")}
        </Button>
        <CommandPaletteButton size="sm" />
      </div>

      <fieldset
        aria-label={t("cover.svg.toolBelt")}
        className="absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-lg border border-border bg-card p-1 shadow-lg max-sm:top-auto max-sm:bottom-3 max-sm:max-w-[calc(100%-1.5rem)] max-sm:min-w-0 max-sm:flex-row max-sm:translate-y-0 max-sm:overflow-x-auto max-sm:*:shrink-0"
      >
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolSelect")}
          aria-pressed={tool === "select"}
          onClick={() => setTool("select")}
        >
          <MousePointer2 className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolHand")}
          aria-pressed={tool === "hand"}
          onClick={() => setTool("hand")}
        >
          <Hand className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolText")}
          aria-pressed={tool === "text"}
          onClick={() => setTool("text")}
        >
          <Type className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolPencil")}
          aria-pressed={tool === "pencil"}
          onClick={() => setTool("pencil")}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolPen")}
          aria-pressed={tool === "pen"}
          onClick={() => setTool("pen")}
        >
          <PenLine className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolEllipse")}
          aria-pressed={tool === "ellipse"}
          onClick={() => setTool("ellipse")}
        >
          <Circle className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolRectangle")}
          aria-pressed={tool === "rectangle"}
          onClick={() => setTool("rectangle")}
        >
          <Square className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolPolygon")}
          aria-pressed={tool === "polygon"}
          onClick={() => setTool("polygon")}
        >
          <Pentagon className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolEraser")}
          aria-pressed={tool === "eraser"}
          onClick={() => setTool("eraser")}
        >
          <Eraser className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolBucket")}
          aria-pressed={tool === "bucket"}
          onClick={() => setTool("bucket")}
        >
          <PaintBucket className="h-4 w-4" aria-hidden="true" />
        </Button>
        {tool === "bucket" && (
          <input
            type="color"
            aria-label={t("cover.svg.bucketColor")}
            value={bucketColor}
            onChange={(event) => setBucketColor(event.target.value)}
            className="h-7 w-8 cursor-pointer rounded-lg border border-border bg-card p-0.5"
          />
        )}
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.toolInsert")}
          aria-pressed={false}
          onClick={openInsertPicker}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
        </Button>
      </fieldset>

      <input
        ref={insertInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleInsertFile(file);
        }}
      />

      <div className="absolute right-3 top-14 z-20 flex max-h-[calc(100%-7rem)] w-64 flex-col gap-2 overflow-y-auto max-sm:left-2 max-sm:right-2 max-sm:max-h-[calc(100%-10rem)] max-sm:w-auto">
        {editor !== null && (
          <LayersCard
            editor={editor}
            snapshot={snapshot}
            readOnly={readOnly}
            onOpenProperties={() => setPropertiesOpen(true)}
          />
        )}
        {editor !== null && propertiesOpen && (
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-1 shadow-lg">
            <Button
              variant="ghost"
              size="sm"
              aria-label={t("cover.svg.closeProperties")}
              onClick={() => setPropertiesOpen(false)}
              className="self-end"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs">{t("cover.svg.closeProperties")}</span>
            </Button>
            <PropertiesCard editor={editor} snapshot={snapshot} readOnly={readOnly} />
          </div>
        )}
      </div>

      {/* On a phone the tool belt runs along the bottom, so zoom sits above it. */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-lg max-sm:bottom-16">
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.zoomOut")}
          onClick={() => setView((current) => zoomBy(current, 1 / ZOOM_STEP, doc, viewport))}
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span
          data-testid="cover-svg-zoom-percent"
          className="min-w-12 text-center text-xs tabular-nums"
        >
          {t("cover.svg.zoomPercent", { percent: zoomPercent })}
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.zoomIn")}
          onClick={() => setView((current) => zoomBy(current, ZOOM_STEP, doc, viewport))}
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("cover.svg.zoomFit")}
          onClick={() => setView(fitView(doc, viewport))}
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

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
