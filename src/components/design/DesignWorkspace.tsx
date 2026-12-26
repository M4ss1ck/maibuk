import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from "react-aria-components";
import {
  Circle,
  Eraser,
  Hand,
  ImagePlus,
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
import { DesignChrome } from "@/components/design/DesignChrome";
import { DesignStage } from "@/components/design/DesignStage";
import { LayersCard } from "@/components/design/LayersCard";
import {
  PropertiesCard,
  type DesignToolDefaults,
  type PropertiesCardProps,
} from "@/components/design/PropertiesCard";
import { StageMenu, type StageMenuOptions } from "@/components/design/StageMenu";
import { BackIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { Tooltip } from "@/components/ui/Tooltip";
import { CanvasImageError } from "@/features/canvas/encodeCanvasImage";
import {
  type DesignAction,
  type DesignEditor,
  type DesignEditorSnapshot,
  type DesignTool,
} from "@/features/design/editor/design-editor";
import { ZOOM_STEP } from "@/features/design/editor/stage-view";
import { ingestDesignImage } from "@/features/design/image-ingest";
import { createDesignController } from "@/features/design/stage/design-controller";
import type { DesignStageView } from "@/features/design/stage/frame-scene";
import { useShortcuts } from "@/lib/shortcuts";

const BUCKET_COLOR_FALLBACK = "#4a6fa5";
const DEFAULT_STROKE_WIDTH_PX = 4;
const PAN_STEP_MM = 20;

function subscribeNoop(): () => void {
  return () => {};
}

const EMPTY_SNAPSHOT: DesignEditorSnapshot = {
  scene: {
    schemaVersion: 2,
    doc: { width: 1, height: 1, dpi: 300, bleed: 0, safeMargin: 0 },
    background: { type: "solid", color: "#ffffff" },
    images: {},
    layers: [],
  },
  selectedId: null,
  canUndo: false,
  canRedo: false,
  dirty: false,
};

function getEmptySnapshot(): DesignEditorSnapshot {
  return EMPTY_SNAPSHOT;
}

const EMPTY_VIEW: DesignStageView = {
  selectedId: null,
  tool: "select",
  zoom: 1,
  panX: 0,
  panY: 0,
};

function getEmptyView(): DesignStageView {
  return EMPTY_VIEW;
}

export type DesignSubject = "slide";

export interface DesignWorkspaceProps {
  editor: DesignEditor | null;
  readOnly: boolean;
  title: string;
  onBack: () => void;
  controls: ReactNode;
  testIdPrefix: string;
  layersTutorial?: string;
  subject?: DesignSubject;
  newLayerStyle?: { bodyFont: string; textColor: string; accent: string };
  propertiesOpen?: boolean;
  onPropertiesOpenChange?: (open: boolean) => void;
  stageMenu?: StageMenuOptions;
  insertMedia?: InsertMediaOptions;
  extraSection?: PropertiesCardProps["extraSection"];
}

export interface InsertMediaOptions {
  accept: string;
  label: string;
  insert: (file: File) => Promise<{ notice: string | null } | null>;
}

export function DesignWorkspace({
  editor,
  readOnly,
  title,
  onBack,
  controls,
  testIdPrefix,
  layersTutorial,
  subject,
  newLayerStyle,
  propertiesOpen: controlledPropertiesOpen,
  onPropertiesOpenChange,
  stageMenu,
  insertMedia,
  extraSection,
}: DesignWorkspaceProps) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<DesignTool>("select");
  const [defaults, setDefaults] = useState<DesignToolDefaults>({
    strokeColor: newLayerStyle?.textColor ?? "#000000",
    strokeWidth: DEFAULT_STROKE_WIDTH_PX,
    fillColor: newLayerStyle?.accent ?? BUCKET_COLOR_FALLBACK,
  });
  const themeStrokeColor = newLayerStyle?.textColor;
  const themeFillColor = newLayerStyle?.accent;
  useEffect(() => {
    if (themeStrokeColor === undefined || themeFillColor === undefined) return;
    setDefaults((current) => ({
      ...current,
      strokeColor: themeStrokeColor,
      fillColor: themeFillColor,
    }));
  }, [themeStrokeColor, themeFillColor]);
  const newLayerStyleRef = useRef(newLayerStyle);
  newLayerStyleRef.current = newLayerStyle;
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersFullHeight, setLayersFullHeight] = useState(false);
  const [ownPropertiesOpen, setOwnPropertiesOpen] = useState(true);
  const propertiesOpen = controlledPropertiesOpen ?? ownPropertiesOpen;
  const setPropertiesOpen = onPropertiesOpenChange ?? setOwnPropertiesOpen;
  const [propertiesFullHeight, setPropertiesFullHeight] = useState(false);
  const [insertError, setInsertError] = useState<string | null>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);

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
        : createDesignController(editor, {
            strokeColor: () => defaultsRef.current.strokeColor,
            fillColor: () => defaultsRef.current.fillColor,
            strokeWidth: () => defaultsRef.current.strokeWidth,
            labelStyle: () => {
              const style = newLayerStyleRef.current;
              return style && { font: style.bodyFont, color: style.textColor };
            },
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
  const doc = snapshot.scene.doc;
  useEffect(() => {
    controller?.setTool(tool);
  }, [controller, tool]);

  const zoomPercent = Math.round(view.zoom * 100);

  const dispatch = useCallback(
    (action: DesignAction) => {
      if (editor === null || readOnly) return;
      editor.dispatch(action);
    },
    [editor, readOnly]
  );

  const openInsertPicker = useCallback(() => {
    insertInputRef.current?.click();
  }, []);

  const selectInsertTool = useCallback(() => {
    setTool("insert");
    openInsertPicker();
  }, [openInsertPicker]);

  const handleInsertFile = useCallback(
    async (file: File) => {
      const media = await insertMedia?.insert(file);
      if (media) {
        setInsertError(media.notice);
        setTool(media.notice === null ? "select" : "insert");
        return;
      }
      try {
        const image = await ingestDesignImage(file, doc, insertMedia !== undefined);
        setInsertError(null);
        dispatch({ type: "addPicture", ...image });
        setTool("select");
      } catch (error) {
        if (!(error instanceof CanvasImageError)) throw error;
        setInsertError(t("cover.svg.insertFailed"));
      }
    },
    [dispatch, doc, insertMedia, t]
  );

  useShortcuts([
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
    { id: "insert", label: insertMedia?.label ?? t("cover.svg.toolInsert"), Icon: ImagePlus },
  ] satisfies { id: DesignTool; label: string; Icon: typeof MousePointer2 }[];

  return (
    <>
      <DesignChrome
        slots={{
          topLeft: (
            <>
              <Tooltip content={t("common.back")}>
                <Button variant="ghost" size="sm" aria-label={t("common.back")} onClick={onBack}>
                  <BackIcon className="h-5 w-5" aria-hidden="true" />
                </Button>
              </Tooltip>
              <span
                data-cover-title=""
                className="max-w-40 truncate px-1 text-sm font-medium max-sm:hidden"
              >
                {title}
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
          beltLabel: t("cover.svg.toolBelt", { context: subject }),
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
                  data-tutorial={layersTutorial}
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
                subject={subject}
                editor={editor}
                snapshot={snapshot}
                readOnly={readOnly}
                onOpenProperties={() => setPropertiesOpen(true)}
                onClose={() => setLayersOpen(false)}
                fullHeight={layersFullHeight}
                onToggleFullHeight={() => setLayersFullHeight((full) => !full)}
              />
            ) : null,
          stage:
            editor !== null && controller !== null ? (
              <StageMenu editor={editor} tool={tool} menu={readOnly ? undefined : stageMenu}>
                <DesignStage
                  subject={subject}
                  editor={editor}
                  controller={controller}
                  readOnly={readOnly}
                />
              </StageMenu>
            ) : null,
          properties:
            editor === null ? null : !propertiesOpen ? (
              <Tooltip content={t("cover.svg.restoreProperties")}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.restoreProperties")}
                  onClick={() => setPropertiesOpen(true)}
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : (
              <PropertiesCard
                listOption={subject === "slide"}
                extraSection={extraSection}
                editor={editor}
                snapshot={snapshot}
                readOnly={readOnly}
                tool={tool}
                defaults={defaults}
                onDefaultsChange={(patch) => setDefaults((current) => ({ ...current, ...patch }))}
                fullHeight={propertiesFullHeight}
                onToggleFullHeight={() => setPropertiesFullHeight((full) => !full)}
                onMinimise={() => setPropertiesOpen(false)}
              />
            ),
          topRight: (
            <>
              <div className="cover-pill-controls flex items-center gap-1">{controls}</div>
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
                      <div className="flex flex-col gap-2">{controls}</div>
                    </Dialog>
                  </Popover>
                </DialogTrigger>
              </div>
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
                data-testid={`${testIdPrefix}-svg-zoom-percent`}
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
              <Tooltip content={t("cover.svg.zoomFit", { context: subject })}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("cover.svg.zoomFit", { context: subject })}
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
        accept={insertMedia ? `image/*,${insertMedia.accept}` : "image/*"}
        data-testid={`${testIdPrefix}-insert-input`}
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleInsertFile(file);
        }}
      />
    </>
  );
}
