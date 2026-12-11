import {
  Fragment,
  memo,
  type ReactElement,
  type ReactNode,
  type RefCallback,
  useMemo,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type {
  ElementHandleSet,
  ElementTransformBox,
  FrameLabelLayout,
  FrameSceneElement,
  FrameSceneMessage,
  FrameToControllerMessage,
  LabelEditorStrings,
  LineShape,
  MarkupShape,
  PenDraftLabel,
  ShapeKind,
  StagePoint,
  StagePort,
  StageTool,
  TextHalo,
  TextPathShape,
  TextShape,
  TransformReadout,
} from "@/features/covers/stage/frame-protocol";
import { snapBox, type SnapBox } from "@/lib/snap";

type SurfaceTextShape = Omit<TextShape, "font"> & { font?: string };
type SurfaceShape = LineShape | SurfaceTextShape | MarkupShape;
interface SurfaceTransform {
  box: ElementTransformBox;
  handles: ElementHandleSet;
  minSize?: number;
}
type SurfaceElement = Omit<FrameSceneElement, "shapes" | "transform"> & {
  shapes: SurfaceShape[];
  transform?: SurfaceTransform;
};
type SurfaceScene = Omit<FrameSceneMessage, "defs" | "elements"> & {
  defs: string;
  elements: SurfaceElement[];
};
interface LabelEdit {
  id: string;
  field: HTMLTextAreaElement;
  original: string;
}
interface Drawing {
  pointerId: number;
  points: StagePoint[];
}
interface PenDraft {
  points: StagePoint[];
  curves: boolean[];
}
interface ShapeDraft {
  pointerId: number;
  kind: ShapeKind;
  start: StagePoint;
  end: StagePoint;
  constrain: boolean;
}
export interface ClientPoint {
  clientX: number;
  clientY: number;
}
interface MoveDrag {
  pointerId: number;
  id: string;
  press: ClientPoint;
  client: ClientPoint;
  travel: StagePoint;
  constrain: boolean;
  moved: boolean;
  offset: StagePoint;
  guideX: number | null;
  guideY: number | null;
}
interface PendingMove {
  id: string;
  offset: StagePoint;
}
interface BendDrag {
  pointerId: number;
  id: string;
  press: ClientPoint;
  label: FrameLabelLayout;
  moved: boolean;
  bend: number;
}
interface PendingBend {
  id: string;
  bend: number;
}
export interface TransformGesture {
  box: ElementTransformBox;
  handle: string;
  start: StagePoint;
  point: StagePoint;
  aspect?: boolean;
  fromCentre?: boolean;
  snap?: boolean;
  minWidth?: number;
  minHeight?: number;
}
interface TransformDrag {
  pointerId: number;
  id: string;
  handle: string;
  handles: ElementHandleSet;
  press: ClientPoint;
  start: StagePoint;
  point: StagePoint;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  minSize: number;
  snap: boolean;
  moved: boolean;
}
interface PendingTransform {
  id: string;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  holdArt?: boolean;
}
interface HoverGrip {
  id: string;
  handle: string;
}
interface PinchDrag {
  pointers: number[];
  id: string;
  handles: ElementHandleSet;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  minSize: number;
  startDistance: number;
  startAngle: number;
  startMid: StagePoint;
  mid: StagePoint;
  moved: boolean;
}
interface PinchCandidate {
  pointerId: number;
  id: string;
}
interface PanDrag {
  pointers: number[];
  client: ClientPoint;
  offset: StagePoint;
  spread: number | null;
  startSpread: number | null;
  pinching: boolean;
}
interface PointerPlace {
  clientX: number;
  clientY: number;
  touch: boolean;
}
interface BendGeometry {
  start: StagePoint;
  control: StagePoint;
  apex: StagePoint;
  end: StagePoint;
}

export interface StageSurfaceHooks {
  pagePoint?(event: ClientPoint): StagePoint | null;
  pxPerMm?(): number | null;
  onTransformBox?(resolve: (gesture: TransformGesture) => ElementTransformBox): void;
}

function n6(value: number): string {
  return String(Math.round(value * 1_000_000) / 1_000_000);
}

const MarkupArt = memo(function MarkupArt({
  svg,
  scale,
  offset,
}: {
  svg: string;
  scale: number;
  offset?: [number, number];
}) {
  const html = useMemo(() => ({ __html: svg }), [svg]);
  const transform =
    offset === undefined
      ? `scale(${n6(scale)})`
      : `scale(${n6(scale)}) translate(${n6(offset[0])} ${n6(offset[1])})`;
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: the controller writes this markup with the export's own serializer (`scene/svg.ts`), never from raw input.
    <g className="cover-markup" transform={transform} dangerouslySetInnerHTML={html} />
  );
});

const SceneDefs = memo(function SceneDefs({ markup }: { markup: string }) {
  const html = useMemo(() => ({ __html: markup }), [markup]);
  // biome-ignore lint/security/noDangerouslySetInnerHtml: the controller writes the definitions with the export's own serializer.
  return <defs dangerouslySetInnerHTML={html} />;
});

function styleAttribute(css: string | undefined): RefCallback<SVGTextElement> {
  return (node) => {
    if (node === null) return;
    if (css === undefined) node.removeAttribute("style");
    else node.setAttribute("style", css);
  };
}

export function createStageSurface(
  surface: HTMLElement,
  port: StagePort,
  hooks?: StageSurfaceHooks
): () => void {
  let root: Root | null = createRoot(surface);
  const hostLabel = surface.getAttribute("aria-label");

  const MIN_POINT_STEP_MM = 0.05;

  const CLOSE_DISTANCE_MM = 2;

  const CROSSHAIR_STEP_MM = 1;
  const CROSSHAIR_FAR_STEP_MM = 10;

  const ERASER_RADIUS_MM = 2;

  const CROSSHAIR_ARM_MM = 1.5;

  const PREVIEW_ELLIPSE_SAMPLES = 64;
  const PREVIEW_POLYGON_SIDES = 6;

  const DRAG_THRESHOLD_PX = 4;

  const SNAP_THRESHOLD_PX = 8;

  const SNAP_GUIDE_PX = 1;

  const MIN_SHAPE_SIZE_MM = 1;

  const BEND_HANDLE_RADIUS_MM = 2;
  const BEND_SNAP_MM = 0.5;

  const HANDLE_PX = 9;
  const HANDLE_HIT_PX = 24;
  const TURN_HANDLE_PX = 12;
  const TURN_STALK_PX = 20;
  const COARSE_HANDLE_PX = 13;
  const COARSE_HANDLE_HIT_PX = 44;
  const COARSE_TURN_HANDLE_PX = 18;
  const COARSE_TURN_STALK_PX = 26;
  const HOVER_GROW = 1.4;

  const LOCK_BADGE_PX = 14;

  const CHIP_FONT_PX = 12;
  const CHIP_PAD_X_PX = 6;
  const CHIP_PAD_Y_PX = 4;
  const CHIP_GAP_PX = 14;
  const CHIP_RADIUS_PX = 3;
  const CHIP_ADVANCE = 0.6;
  const TURN_TICK_PX = 5;
  const TURN_TICK_GAP_PX = 8;

  const RIGHT_ANGLE_STICK_DEGREES = 2;
  const TURN_SNAP_DEGREES = 15;
  const MIN_TRANSFORM_SIZE_MM = 0.01;

  const TURN_STEPS = Array.from(
    { length: 360 / TURN_SNAP_DEGREES },
    (_step, index) => index * TURN_SNAP_DEGREES
  );

  const TURN_CURSOR = "grab";

  const RESIZE_CURSORS = [
    "e-resize",
    "nwse-resize",
    "s-resize",
    "nesw-resize",
    "w-resize",
    "nwse-resize",
    "n-resize",
    "nesw-resize",
  ];

  const CORNER_HANDLES: Array<[string, number, number]> = [
    ["nw", -1, -1],
    ["ne", 1, -1],
    ["se", 1, 1],
    ["sw", -1, 1],
  ];

  const SIDE_HANDLES: Array<[string, number, number]> = [
    ["n", 0, -1],
    ["e", 1, 0],
    ["s", 0, 1],
    ["w", -1, 0],
  ];

  const LABEL_SIDE_HANDLES: Array<[string, number, number]> = [
    ["e", 1, 0],
    ["w", -1, 0],
  ];

  const FILTER_ID = /^[A-Za-z0-9_-]+$/;

  const PAGE_CLIP_ID = "cover-page-clip";

  const WHEEL_ZOOM_RATE = 0.002;
  const PINCH_ZOOM_EPSILON = 0.01;
  const PINCH_START = 0.08;
  const MAX_WHEEL_FACTOR = 2;
  const WHEEL_LINE_PX = 16;
  const PAN_EPSILON_MM = 1e-6;

  const SHAPE_KINDS: readonly string[] = ["ellipse", "rectangle", "polygon"];

  const PREVIEW_CORNER_SIGNS: StagePoint[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  let scene: SurfaceScene | null = null;
  let drawing: Drawing | null = null;
  let penDraft: PenDraft | null = null;
  let crosshair: StagePoint | null = null;
  let penPointer: StagePoint | null = null;
  let erasing: Drawing | null = null;
  let shapeDraft: ShapeDraft | null = null;
  let moveDrag: MoveDrag | null = null;
  let pendingMove: PendingMove | null = null;
  let bendDrag: BendDrag | null = null;
  let pendingBend: PendingBend | null = null;
  let transformDrag: TransformDrag | null = null;
  let pendingTransform: PendingTransform | null = null;
  let labelEdit: LabelEdit | null = null;
  let pendingLabelText: string | null = null;
  let hoverGrip: HoverGrip | null = null;

  let pinchDrag: PinchDrag | null = null;
  let pinchCandidate: PinchCandidate | null = null;

  let panDrag: PanDrag | null = null;
  const unansweredPans: StagePoint[] = [];
  let spacePan = false;
  const pointerClients = new Map<number, PointerPlace>();

  function svgElement(): SVGSVGElement | null {
    const svg = surface.querySelector("svg");
    return svg instanceof SVGSVGElement ? svg : null;
  }

  function isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  function isShapeKind(value: unknown): value is ShapeKind {
    return typeof value === "string" && SHAPE_KINDS.includes(value);
  }

  function readTool(raw: unknown): StageTool {
    if (
      raw === "hand" ||
      raw === "pencil" ||
      raw === "pen" ||
      raw === "bucket" ||
      raw === "area" ||
      raw === "eraser" ||
      raw === "insert" ||
      raw === "text"
    ) {
      return raw;
    }
    if (isShapeKind(raw)) return raw;
    return "select";
  }

  function n(value: number): string {
    return String(Math.round(value * 100) / 100);
  }

  function isTextShape(shape: SurfaceShape): shape is SurfaceTextShape {
    return typeof (shape as SurfaceTextShape).text === "string";
  }

  function isMarkupShape(shape: SurfaceShape): shape is MarkupShape {
    return (shape as MarkupShape).kind === "markup";
  }

  function readTextPath(raw: unknown): TextPathShape | null {
    if (typeof raw !== "object" || raw === null) return null;
    const path = raw as Record<string, unknown>;
    if (typeof path.id !== "string" || !FILTER_ID.test(path.id)) return null;
    if (typeof path.d !== "string" || path.d === "") return null;
    return { id: path.id, d: path.d };
  }

  function readTextHalo(raw: unknown): TextHalo | null {
    if (typeof raw !== "object" || raw === null) return null;
    const halo = raw as Record<string, unknown>;
    if (typeof halo.color !== "string" || halo.color === "") return null;
    if (!isNumber(halo.width) || halo.width <= 0) return null;
    return { color: halo.color, width: halo.width };
  }

  function readTextShape(shape: Record<string, unknown>): SurfaceTextShape | null {
    if (!isNumber(shape.x) || !isNumber(shape.y)) return null;
    if (!isNumber(shape.size) || shape.size <= 0) return null;
    if (typeof shape.fill !== "string") return null;
    const anchor =
      shape.anchor === "start" || shape.anchor === "middle" || shape.anchor === "end"
        ? shape.anchor
        : "start";
    const path = readTextPath(shape.path);
    const halo = readTextHalo(shape.halo);
    return {
      text: String(shape.text),
      x: shape.x,
      y: shape.y,
      size: shape.size,
      fill: shape.fill,
      ...(typeof shape.font === "string" && shape.font !== "" ? { font: shape.font } : {}),
      ...(isNumber(shape.letterSpacing) ? { letterSpacing: shape.letterSpacing } : {}),
      ...(path === null ? {} : { path }),
      ...(halo === null ? {} : { halo }),
      anchor,
      ...(typeof shape.transform === "string" ? { transform: shape.transform } : {}),
      ...(shape.placeholder === true ? { placeholder: true as const } : {}),
      ...(isNumber(shape.opacity) && shape.opacity >= 0 && shape.opacity < 1
        ? { opacity: shape.opacity }
        : {}),
      ...(Array.isArray(shape.lines) &&
      shape.lines.length > 0 &&
      shape.lines.every((line) => typeof line === "string") &&
      isNumber(shape.lineHeight) &&
      shape.lineHeight > 0
        ? { lines: shape.lines as string[], lineHeight: shape.lineHeight }
        : {}),
      ...(typeof shape.style === "string" && shape.style !== "" ? { style: shape.style } : {}),
    };
  }

  function readMarkupShape(shape: Record<string, unknown>): MarkupShape | null {
    if (typeof shape.svg !== "string" || shape.svg === "") return null;
    if (!isNumber(shape.scale) || shape.scale <= 0) return null;
    const raw = shape.offset;
    const offset =
      Array.isArray(raw) && raw.length === 2 && raw.every(isNumber)
        ? ([raw[0], raw[1]] as [number, number])
        : undefined;
    return {
      kind: "markup",
      svg: shape.svg,
      scale: shape.scale,
      ...(offset === undefined ? {} : { offset }),
    };
  }

  function readShape(raw: unknown): SurfaceShape | null {
    if (typeof raw !== "object" || raw === null) return null;
    const shape = raw as Record<string, unknown>;
    if (typeof shape.text === "string") return readTextShape(shape);
    if (shape.kind === "markup") return readMarkupShape(shape);
    if (typeof shape.d !== "string" || shape.d === "") return null;
    if (!isNumber(shape.strokeWidth) || shape.strokeWidth < 0) return null;
    return {
      d: shape.d,
      stroke: typeof shape.stroke === "string" ? shape.stroke : null,
      strokeWidth: shape.strokeWidth,
      dash: typeof shape.dash === "string" ? shape.dash : null,
      fill: typeof shape.fill === "string" ? shape.fill : null,
      ...(shape.fillRule === "evenodd" ? { fillRule: "evenodd" as const } : {}),
      opacity: isNumber(shape.opacity) ? Math.max(0, Math.min(1, shape.opacity)) : 1,
      ...(typeof shape.transform === "string" ? { transform: shape.transform } : {}),
      ...(typeof shape.clip === "string" && FILTER_ID.test(shape.clip) ? { clip: shape.clip } : {}),
      ...(shape.hitOnly === true ? { hitOnly: true as const } : {}),
    };
  }

  function readLabel(raw: unknown): PenDraftLabel {
    const label = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      one: typeof label.one === "string" ? label.one : "",
      other: typeof label.other === "string" ? label.other : "",
    };
  }

  function readReadout(raw: unknown): TransformReadout {
    const readout = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      size: typeof readout.size === "string" ? readout.size : "",
      angle: typeof readout.angle === "string" ? readout.angle : "",
      shape: typeof readout.shape === "string" ? readout.shape : "",
      label: typeof readout.label === "string" ? readout.label : "",
    };
  }

  function readDefs(raw: unknown): string {
    if (!Array.isArray(raw)) return "";
    return raw.filter((entry) => typeof entry === "string" && entry !== "").join("");
  }

  function readLabelLayout(raw: unknown): FrameLabelLayout | null {
    if (typeof raw !== "object" || raw === null) return null;
    const label = raw as Record<string, unknown>;
    if (!isNumber(label.x) || !isNumber(label.y) || !isNumber(label.rotation)) return null;
    if (!isNumber(label.width) || label.width <= 0) return null;
    if (!isNumber(label.bend)) return null;
    const size = isNumber(label.size) && label.size > 0 ? label.size : 1;
    return {
      x: label.x,
      y: label.y,
      rotation: label.rotation,
      width: label.width,
      bend: label.bend,
      text: typeof label.text === "string" ? label.text : "",
      lines: isNumber(label.lines) && label.lines >= 1 ? Math.floor(label.lines) : 1,
      sizing: label.sizing === "auto" ? "auto" : "fixed",
      font: typeof label.font === "string" ? label.font : "",
      fill: typeof label.fill === "string" ? label.fill : "currentColor",
      size,
      letterSpacing: isNumber(label.letterSpacing) ? label.letterSpacing : 0,
      lineHeight:
        isNumber(label.lineHeight) && label.lineHeight > 0 ? label.lineHeight : size * 1.2,
      ascent: isNumber(label.ascent) && label.ascent > 0 ? label.ascent : 0.8,
      descent: isNumber(label.descent) && label.descent >= 0 ? label.descent : 0.2,
      align: label.align === "left" || label.align === "right" ? label.align : "center",
      weight: label.weight === "bold" ? "bold" : "normal",
      italic: label.italic === true,
    };
  }

  function readLabelEditor(raw: unknown): LabelEditorStrings {
    const strings = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      label: typeof strings.label === "string" ? strings.label : "",
      placeholder: typeof strings.placeholder === "string" ? strings.placeholder : "",
    };
  }

  function readTransform(raw: unknown): SurfaceTransform | null {
    if (typeof raw !== "object" || raw === null) return null;
    const transform = raw as Record<string, unknown>;
    const handles = transform.handles;
    if (handles !== "corners" && handles !== "all" && handles !== "label") return null;
    if (typeof transform.box !== "object" || transform.box === null) return null;
    const box = transform.box as Record<string, unknown>;
    if (!isNumber(box.x) || !isNumber(box.y)) return null;
    if (!isNumber(box.width) || box.width <= 0) return null;
    if (!isNumber(box.height) || box.height <= 0) return null;
    if (!isNumber(box.rotation)) return null;
    return {
      box: { x: box.x, y: box.y, width: box.width, height: box.height, rotation: box.rotation },
      handles,
      ...(isNumber(transform.minSize) && transform.minSize > 0
        ? { minSize: transform.minSize }
        : {}),
    };
  }

  function readBounds(raw: unknown): SnapBox | null {
    if (typeof raw !== "object" || raw === null) return null;
    const box = raw as Record<string, unknown>;
    if (!isNumber(box.x) || !isNumber(box.y)) return null;
    if (!isNumber(box.width) || !isNumber(box.height)) return null;
    if (box.width < 0 || box.height < 0) return null;
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  }

  function readScene(data: unknown): SurfaceScene | null {
    if (typeof data !== "object" || data === null) return null;
    const message = data as Record<string, unknown>;
    if (message.kind !== "scene") return null;
    if (!isNumber(message.widthMm) || message.widthMm <= 0) return null;
    if (!isNumber(message.heightMm) || message.heightMm <= 0) return null;

    const elements: SurfaceElement[] = [];
    if (Array.isArray(message.elements)) {
      for (const raw of message.elements) {
        if (typeof raw !== "object" || raw === null) continue;
        const element = raw as Record<string, unknown>;
        if (typeof element.id !== "string" || !Array.isArray(element.shapes)) continue;
        const shapes: SurfaceShape[] = [];
        for (const rawShape of element.shapes) {
          const shape = readShape(rawShape);
          if (shape !== null) shapes.push(shape);
        }
        const label = readLabelLayout(element.label);
        const transform = readTransform(element.transform);
        const bounds = readBounds(element.bounds);
        elements.push({
          id: element.id,
          shapes,
          filter:
            typeof element.filter === "string" && FILTER_ID.test(element.filter)
              ? element.filter
              : null,
          hidden: element.hidden === true,
          locked: element.locked === true,
          selected: element.selected === true,
          movable: element.movable === true && element.locked !== true,
          ...(bounds === null ? {} : { bounds }),
          ...(label === null ? {} : { label }),
          ...(transform === null ? {} : { transform }),
        });
      }
    }

    return {
      kind: "scene",
      widthMm: message.widthMm,
      heightMm: message.heightMm,
      background: typeof message.background === "string" ? message.background : "transparent",
      elements,
      defs: readDefs(message.defs),
      tool: readTool(message.tool),
      zoom: isNumber(message.zoom) && message.zoom > 0 ? message.zoom : 1,
      panX: isNumber(message.panX) ? message.panX : 0,
      panY: isNumber(message.panY) ? message.panY : 0,
      penLabel: readLabel(message.penLabel),
      readout: readReadout(message.readout),
      labelEditor: readLabelEditor(message.labelEditor),
      ...(typeof message.editLabel === "string" && message.editLabel !== ""
        ? { editLabel: message.editLabel }
        : {}),
    };
  }

  function localPan(): StagePoint {
    let x = panDrag === null ? 0 : panDrag.offset[0];
    let y = panDrag === null ? 0 : panDrag.offset[1];
    for (const [dx, dy] of unansweredPans) {
      x += dx;
      y += dy;
    }
    return [x, y];
  }

  function viewRect(current: SurfaceScene) {
    const width = current.widthMm / current.zoom;
    const height = current.heightMm / current.zoom;
    const [slideX, slideY] = localPan();
    return {
      x: (current.widthMm - width) / 2 + current.panX + slideX,
      y: (current.heightMm - height) / 2 + current.panY + slideY,
      width,
      height,
    };
  }

  function polyline(points: readonly StagePoint[]): string {
    if (points.length === 0) return "";
    let d = `M ${n(points[0][0])} ${n(points[0][1])}`;
    for (let index = 1; index < points.length; index += 1) {
      d += ` L ${n(points[index][0])} ${n(points[index][1])}`;
    }
    return d;
  }

  function near(a: StagePoint, b: StagePoint): boolean {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) <= CLOSE_DISTANCE_MM;
  }

  function penDraftPath(): string {
    if (penDraft === null) return "";
    const points = [...penDraft.points];
    const preview = penPointer ?? crosshair;
    if (preview !== null && !near(preview, points[points.length - 1])) points.push(preview);
    return polyline(points);
  }

  function crosshairPath(): string {
    if (crosshair === null) return "";
    const [x, y] = crosshair;
    return `M ${n(x - CROSSHAIR_ARM_MM)} ${n(y)} L ${n(x + CROSSHAIR_ARM_MM)} ${n(y)} M ${n(
      x
    )} ${n(y - CROSSHAIR_ARM_MM)} L ${n(x)} ${n(y + CROSSHAIR_ARM_MM)}`;
  }

  function shapeBox(
    start: StagePoint,
    end: StagePoint,
    constrain: boolean
  ): { cx: number; cy: number; width: number; height: number } {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    const width = constrain ? side : Math.abs(dx);
    const height = constrain ? side : Math.abs(dy);
    return {
      cx: constrain ? start[0] + (dx < 0 ? -width : width) / 2 : start[0] + dx / 2,
      cy: constrain ? start[1] + (dy < 0 ? -height : height) / 2 : start[1] + dy / 2,
      width,
      height,
    };
  }

  function shapePreviewPath(): string {
    if (shapeDraft === null) return "";
    const { kind, start, end, constrain } = shapeDraft;
    const { cx, cy, width, height } = shapeBox(start, end, constrain);
    if (width <= 0 || height <= 0) return "";
    const radiusX = width / 2;
    const radiusY = height / 2;
    const points: StagePoint[] = [];
    if (kind === "rectangle") {
      for (const [signX, signY] of PREVIEW_CORNER_SIGNS) {
        points.push([cx + signX * radiusX, cy + signY * radiusY]);
      }
    } else {
      const sides = kind === "ellipse" ? PREVIEW_ELLIPSE_SAMPLES : PREVIEW_POLYGON_SIDES;
      for (let index = 0; index < sides; index += 1) {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / sides;
        points.push([cx + radiusX * Math.cos(angle), cy + radiusY * Math.sin(angle)]);
      }
    }
    return `${polyline(points)} Z`;
  }

  function clearLabel(): void {
    if (hostLabel === null) surface.removeAttribute("aria-label");
    else surface.setAttribute("aria-label", hostLabel);
  }

  function updateLabel(): void {
    if (penDraft === null || scene === null || scene.tool !== "pen") {
      clearLabel();
      return;
    }
    const count = penDraft.points.length;
    const label = count === 1 ? scene.penLabel.one : scene.penLabel.other;
    if (label === "") {
      clearLabel();
      return;
    }
    surface.setAttribute("aria-label", label.replace("{{count}}", String(count)));
  }

  function resetGestures(): void {
    drawing = null;
    penDraft = null;
    penPointer = null;
    crosshair = null;
    erasing = null;
    shapeDraft = null;
    moveDrag = null;
    pendingMove = null;
    bendDrag = null;
    pendingBend = null;
    transformDrag = null;
    pendingTransform = null;
    pinchDrag = null;
    pinchCandidate = null;
    commitPan();
    panDrag = null;
  }

  function syncCrosshair(): void {
    if (
      scene === null ||
      (scene.tool !== "pen" && scene.tool !== "bucket" && scene.tool !== "area")
    ) {
      crosshair = null;
      return;
    }
    if (crosshair === null) crosshair = [scene.widthMm / 2, scene.heightMm / 2];
  }

  function clippedArt(
    shapes: readonly SurfaceShape[],
    draw: (shape: SurfaceShape) => ReactNode
  ): ReactNode[] {
    const nodes: ReactNode[] = [];
    let run: ReactNode[] = [];
    let runStart = 0;
    let clip: string | undefined;
    const flush = () => {
      if (run.length === 0) return;
      if (clip === undefined) nodes.push(...run);
      else
        nodes.push(
          <g key={`clip-${runStart}`} clipPath={`url(#${clip})`}>
            {run}
          </g>
        );
      run = [];
    };
    for (const [index, shape] of shapes.entries()) {
      const next = isTextShape(shape) || isMarkupShape(shape) ? undefined : shape.clip;
      if (next !== clip) {
        flush();
        clip = next;
        runStart = index;
      }
      run.push(<Fragment key={`shape-${index}`}>{draw(shape)}</Fragment>);
    }
    flush();
    return nodes;
  }

  function textNodes(shape: SurfaceTextShape): ReactNode[] {
    const { lines, lineHeight } = shape;
    const content = (): ReactNode => {
      if (lines !== undefined && lineHeight !== undefined) {
        return lines.map((line, index) => (
          <tspan key={index} x={n(shape.x)} y={n(shape.y + index * lineHeight)}>
            {line}
          </tspan>
        ));
      }
      return shape.path === undefined ? (
        shape.text
      ) : (
        <textPath href={`#${shape.path.id}`} startOffset="50%">
          {shape.text}
        </textPath>
      );
    };
    const point = shape.path === undefined ? n(shape.x) : undefined;
    const baseline = shape.path === undefined ? n(shape.y) : undefined;
    const node = (halo: TextHalo | undefined): ReactElement => (
      <text
        className="cover-line"
        x={point}
        y={baseline}
        fontSize={n(shape.size)}
        fontFamily={shape.font ?? undefined}
        letterSpacing={shape.letterSpacing === undefined ? undefined : n(shape.letterSpacing)}
        fill={halo === undefined ? shape.fill : "none"}
        stroke={halo === undefined ? undefined : halo.color}
        strokeWidth={halo === undefined ? undefined : n(halo.width)}
        strokeLinejoin={halo === undefined ? undefined : "round"}
        textAnchor={shape.anchor}
        transform={shape.transform ?? undefined}
        fontStyle={shape.placeholder === true ? "italic" : undefined}
        opacity={shape.opacity === undefined ? undefined : n(shape.opacity)}
        ref={styleAttribute(shape.style)}
      >
        {content()}
      </text>
    );
    if (shape.halo === undefined) return [<Fragment key="ink">{node(undefined)}</Fragment>];
    return [
      <Fragment key="halo">{node(shape.halo)}</Fragment>,
      <Fragment key="ink">{node(undefined)}</Fragment>,
    ];
  }

  function elementArt(element: SurfaceElement): ReactNode {
    const art = [
      <Fragment key="hit">
        {clippedArt(
          element.shapes.filter((shape) => !isTextShape(shape) && !isMarkupShape(shape)),
          (shape) =>
            isTextShape(shape) || isMarkupShape(shape) ? null : (
              <path
                className="cover-hit"
                d={shape.d}
                fillRule={shape.fillRule ?? undefined}
                data-fill={shape.fill === null ? undefined : "true"}
                transform={shape.transform ?? undefined}
              />
            )
        )}
      </Fragment>,
      <Fragment key="ink">
        {clippedArt(
          element.shapes.filter(
            (shape) => isTextShape(shape) || isMarkupShape(shape) || !shape.hitOnly
          ),
          (shape) => {
            if (isTextShape(shape)) return textNodes(shape);
            if (isMarkupShape(shape))
              return <MarkupArt svg={shape.svg} scale={shape.scale} offset={shape.offset} />;
            return (
              <path
                className="cover-line"
                d={shape.d}
                stroke={shape.stroke ?? "none"}
                strokeWidth={shape.stroke === null ? undefined : n(shape.strokeWidth)}
                fill={shape.fill ?? "none"}
                fillRule={shape.fillRule ?? undefined}
                strokeDasharray={shape.dash ?? undefined}
                opacity={shape.opacity === 1 ? undefined : n(shape.opacity)}
                transform={shape.transform ?? undefined}
              />
            );
          }
        )}
      </Fragment>,
    ];
    if (element.filter === null) return art;
    return <g filter={`url(#${element.filter})`}>{art}</g>;
  }

  function highlightShapes(element: SurfaceElement): Array<{ d: string; transform?: string }> {
    const seen = new Set<string>();
    const shapes: Array<{ d: string; transform?: string }> = [];
    for (const shape of element.shapes) {
      if (isTextShape(shape) || isMarkupShape(shape) || shape.clip !== undefined) continue;
      const traced = {
        d: shape.d,
        ...(shape.transform === undefined ? {} : { transform: shape.transform }),
      };
      const key = `${traced.transform ?? ""}\n${traced.d}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shapes.push(traced);
    }
    return shapes;
  }

  function bendGeometry(label: FrameLabelLayout, bend: number): BendGeometry {
    const angle = (label.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const half = label.width / 2;
    return {
      start: [label.x - half * cos, label.y - half * sin],
      control: [label.x + 2 * bend * sin, label.y - 2 * bend * cos],
      apex: [label.x + bend * sin, label.y - bend * cos],
      end: [label.x + half * cos, label.y + half * sin],
    };
  }

  function bendAt(label: FrameLabelLayout, point: StagePoint): number {
    const angle = (label.rotation * Math.PI) / 180;
    const dx = point[0] - label.x;
    const dy = point[1] - label.y;
    const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
    const rounded = Math.round(bend * 10) / 10;
    return Math.abs(rounded) < BEND_SNAP_MM ? 0 : rounded;
  }

  function quadraticPath(geometry: BendGeometry): string {
    const { start, control, end } = geometry;
    return `M ${n(start[0])} ${n(start[1])} Q ${n(control[0])} ${n(control[1])} ${n(end[0])} ${n(
      end[1]
    )}`;
  }

  function bendTarget(): SurfaceElement | null {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.label === undefined) return null;
    if (selected.hidden || selected.locked) return null;
    if (selected.label.lines > 1 || isEditingLabel(selected.id)) return null;
    return selected;
  }

  function liveBend(element: SurfaceElement): number {
    if (bendDrag !== null && bendDrag.id === element.id) return bendDrag.bend;
    if (pendingBend !== null && pendingBend.id === element.id) return pendingBend.bend;
    return element.label === undefined ? 0 : element.label.bend;
  }

  function bendOverlay(): ReactNode {
    const target = bendTarget();
    if (target === null || target.label === undefined) return null;
    if (isDragging(target.id)) return null;
    const label = target.label;
    const bend = liveBend(target);
    const geometry = bendGeometry(label, bend);
    return (
      <g transform={dragTransform(target.id)}>
        {bend === label.bend ? null : (
          <path className="cover-bend-preview" d={quadraticPath(geometry)} />
        )}
        <circle
          className="cover-bend-handle"
          data-bend-handle={target.id}
          data-testid="cover-handle-bend"
          cx={n(geometry.apex[0])}
          cy={n(geometry.apex[1])}
          r={n(BEND_HANDLE_RADIUS_MM)}
        />
      </g>
    );
  }

  function screenScale(): number | null {
    if (hooks && typeof hooks.pxPerMm === "function") {
      const scale = hooks.pxPerMm();
      return isNumber(scale) && scale > 0 ? scale : null;
    }
    if (scene === null) return null;
    const view = viewRect(scene);
    const scale = Math.min(surface.clientWidth / view.width, surface.clientHeight / view.height);
    return isNumber(scale) && scale > 0 ? scale : null;
  }

  function isCoarsePointer(): boolean {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches === true
    );
  }

  function handleSizes(scale: number) {
    const coarse = isCoarsePointer();
    return {
      drawn: (coarse ? COARSE_HANDLE_PX : HANDLE_PX) / scale,
      hit: (coarse ? COARSE_HANDLE_HIT_PX : HANDLE_HIT_PX) / scale,
      turn: (coarse ? COARSE_TURN_HANDLE_PX : TURN_HANDLE_PX) / scale,
      stalk: (coarse ? COARSE_TURN_STALK_PX : TURN_STALK_PX) / scale,
    };
  }

  function resizeCursor(rotation: number, signX: number, signY: number): string {
    const degrees = (Math.atan2(signY, signX) * 180) / Math.PI + rotation;
    const step = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
    return RESIZE_CURSORS[step];
  }

  function normalizeDegrees(degrees: number): number {
    return ((degrees % 360) + 360) % 360;
  }

  function turnedBy(from: number, to: number): number {
    return ((to - from + 540) % 360) - 180;
  }

  function angleAt(point: StagePoint, center: StagePoint): number {
    return (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
  }

  function turnBox(gesture: TransformGesture): ElementTransformBox {
    const { box } = gesture;
    const center: StagePoint = [box.x, box.y];
    let rotation = normalizeDegrees(
      box.rotation + turnedBy(angleAt(gesture.start, center), angleAt(gesture.point, center))
    );
    if (gesture.snap === true) {
      rotation = normalizeDegrees(Math.round(rotation / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES);
    } else {
      const right = Math.round(rotation / 90) * 90;
      if (Math.abs(turnedBy(rotation, right)) <= RIGHT_ANGLE_STICK_DEGREES) {
        rotation = normalizeDegrees(right);
      }
    }
    return { ...box, rotation };
  }

  function resizeBox(gesture: TransformGesture): ElementTransformBox {
    const { box, handle } = gesture;
    const angle = (box.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toLocal = (point: StagePoint): StagePoint => [
      (point[0] - box.x) * cos + (point[1] - box.y) * sin,
      -(point[0] - box.x) * sin + (point[1] - box.y) * cos,
    ];
    const signX = handle.includes("w") ? -1 : handle.includes("e") ? 1 : 0;
    const signY = handle.includes("n") ? -1 : handle.includes("s") ? 1 : 0;
    const halfWidth = Math.max(MIN_TRANSFORM_SIZE_MM, box.width) / 2;
    const halfHeight = Math.max(MIN_TRANSFORM_SIZE_MM, box.height) / 2;
    const startLocal = toLocal(gesture.start);
    const pointLocal = toLocal(gesture.point);
    const grabbed: StagePoint = [signX * halfWidth, signY * halfHeight];
    const reached: StagePoint = [
      grabbed[0] + pointLocal[0] - startLocal[0],
      grabbed[1] + pointLocal[1] - startLocal[1],
    ];
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minWidth ?? MIN_TRANSFORM_SIZE_MM);
    const minHeight = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minHeight ?? MIN_TRANSFORM_SIZE_MM);
    const anchor: StagePoint = [-signX * halfWidth, -signY * halfHeight];
    let width =
      signX === 0
        ? halfWidth * 2
        : Math.max(
            minWidth,
            gesture.fromCentre === true
              ? 2 * Math.abs(reached[0])
              : signX * (reached[0] - anchor[0])
          );
    let height =
      signY === 0
        ? halfHeight * 2
        : Math.max(
            minHeight,
            gesture.fromCentre === true
              ? 2 * Math.abs(reached[1])
              : signY * (reached[1] - anchor[1])
          );
    if (gesture.aspect === true) {
      const widthScale = width / (halfWidth * 2);
      const heightScale = height / (halfHeight * 2);
      const scale =
        signX === 0 ? heightScale : signY === 0 ? widthScale : Math.max(widthScale, heightScale);
      width = halfWidth * 2 * scale;
      height = halfHeight * 2 * scale;
    }
    const center: StagePoint =
      gesture.fromCentre === true
        ? [0, 0]
        : [anchor[0] + (signX * width) / 2, anchor[1] + (signY * height) / 2];
    return {
      x: box.x + center[0] * cos - center[1] * sin,
      y: box.y + center[0] * sin + center[1] * cos,
      width,
      height,
      rotation: box.rotation,
    };
  }

  function transformBox(gesture: TransformGesture): ElementTransformBox {
    if (gesture.handle === "rotate") return turnBox(gesture);
    return resizeBox(gesture);
  }

  function transformTarget(): SurfaceElement | null {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.transform === undefined || selected.hidden) return null;
    if (isEditingLabel(selected.id)) return null;
    return selected;
  }

  function liveTransformBox(target: SurfaceElement): ElementTransformBox {
    if (target.transform === undefined) return { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
    if (transformDrag !== null && transformDrag.id === target.id) return transformDrag.box;
    if (pinchDrag !== null && pinchDrag.id === target.id) return pinchDrag.box;
    if (pendingTransform !== null && pendingTransform.id === target.id) return pendingTransform.box;
    return target.transform.box;
  }

  function lockBadge(scale: number, x: number, y: number): ReactNode {
    const size = LOCK_BADGE_PX / scale;
    const width = size * 0.7;
    const height = size * 0.45;
    const shackle = size * 0.22;
    const top = y + shackle * 0.5;
    return (
      <g className="cover-transform-lock" data-transform-lock="true">
        <path
          className="cover-transform-lock-shackle"
          d={`M ${n(x - shackle)} ${n(top)} A ${n(shackle)} ${n(shackle)} 0 0 1 ${n(x + shackle)} ${n(top)}`}
        />
        <rect
          className="cover-transform-lock-body"
          x={n(x - width / 2)}
          y={n(top)}
          width={n(width)}
          height={n(height)}
          rx={n(size * 0.08)}
        />
      </g>
    );
  }

  function transformOverlay(): ReactNode {
    const target = transformTarget();
    if (target === null || target.transform === undefined) return null;
    if (isDragging(target.id)) return null;
    const box = liveTransformBox(target);
    const scale = screenScale();
    const sizes = scale === null ? null : handleSizes(scale);
    const halfWidth = box.width / 2;
    const halfHeight = box.height / 2;
    const locked = target.locked;
    const hovered = hoverGrip !== null && hoverGrip.id === target.id ? hoverGrip.handle : null;
    const corners = scale === null ? [] : CORNER_HANDLES;
    const full = sizes !== null && !locked && corners.length > 0;
    const sides = !full
      ? []
      : target.transform.handles === "all"
        ? SIDE_HANDLES
        : target.transform.handles === "label"
          ? LABEL_SIDE_HANDLES
          : [];
    const grips =
      sizes === null || locked
        ? []
        : [...sides, ...corners].map(([id, signX, signY]) => ({
            id,
            x: signX * halfWidth,
            y: signY * halfHeight,
            drawn: hovered === id ? sizes.drawn * HOVER_GROW : sizes.drawn,
            hit: sizes.hit,
            hitHeight:
              target.transform?.handles === "label" && signY !== 0
                ? Math.min(sizes.hit, box.height * 0.6)
                : sizes.hit,
            cursor: resizeCursor(box.rotation, signX, signY),
            hovered: hovered === id,
          }));
    const turn =
      sizes === null || locked
        ? null
        : {
            y: -halfHeight - sizes.stalk,
            radius: (hovered === "rotate" ? sizes.turn * HOVER_GROW : sizes.turn) / 2,
            hit: sizes.hit / 2,
            hovered: hovered === "rotate",
          };
    const frame = `translate(${n(box.x)} ${n(box.y)})${
      box.rotation === 0 ? "" : ` rotate(${n(box.rotation)})`
    }`;
    return (
      <g
        className="cover-transform"
        data-transform={target.id}
        data-locked={locked ? "true" : undefined}
        transform={frame}
      >
        <rect
          className="cover-transform-box"
          data-testid="cover-selection"
          x={n(-halfWidth)}
          y={n(-halfHeight)}
          width={n(box.width)}
          height={n(box.height)}
        />
        {locked && scale !== null ? lockBadge(scale, -halfWidth, -halfHeight) : null}
        {turn === null ? null : (
          <>
            <path className="cover-transform-stalk" d={`M 0 ${n(-halfHeight)} L 0 ${n(turn.y)}`} />
            <circle
              className="cover-transform-handle"
              data-cover-handle="rotate"
              data-testid="cover-handle-rotate"
              data-hovered={turn.hovered ? "true" : undefined}
              cx="0"
              cy={n(turn.y)}
              r={n(turn.radius)}
            />
            <circle
              className="cover-transform-hit"
              data-cover-handle-hit="rotate"
              cx="0"
              cy={n(turn.y)}
              r={n(turn.hit)}
              style={{ cursor: TURN_CURSOR }}
            />
          </>
        )}
        {grips.map((grip) => (
          <rect
            key={grip.id}
            className="cover-transform-handle"
            data-cover-handle={grip.id}
            data-testid={`cover-handle-${grip.id}`}
            data-hovered={grip.hovered ? "true" : undefined}
            x={n(grip.x - grip.drawn / 2)}
            y={n(grip.y - grip.drawn / 2)}
            width={n(grip.drawn)}
            height={n(grip.drawn)}
          />
        ))}
        {grips.map((grip) => (
          <rect
            key={grip.id}
            className="cover-transform-hit"
            data-cover-handle-hit={grip.id}
            x={n(grip.x - grip.hit / 2)}
            y={n(grip.y - grip.hitHeight / 2)}
            width={n(grip.hit)}
            height={n(grip.hitHeight)}
            style={{ cursor: grip.cursor }}
          />
        ))}
      </g>
    );
  }

  function transformGhost(): ReactNode {
    const start =
      transformDrag !== null && transformDrag.moved && transformDrag.handle !== "rotate"
        ? transformDrag.startBox
        : pinchDrag !== null && pinchDrag.moved
          ? pinchDrag.startBox
          : null;
    if (start === null) return null;
    const startBox = start;
    const frame = `translate(${n(startBox.x)} ${n(startBox.y)})${
      startBox.rotation === 0 ? "" : ` rotate(${n(startBox.rotation)})`
    }`;
    return (
      <rect
        className="cover-transform-ghost"
        transform={frame}
        x={n(-startBox.width / 2)}
        y={n(-startBox.height / 2)}
        width={n(startBox.width)}
        height={n(startBox.height)}
      />
    );
  }

  function transformTicks(): ReactNode {
    if (transformDrag === null || !transformDrag.moved) return null;
    if (transformDrag.handle !== "rotate" || !transformDrag.snap) return null;
    const scale = screenScale();
    if (scale === null) return null;
    const { box } = transformDrag;
    const outer = Math.hypot(box.width, box.height) / 2 + TURN_TICK_GAP_PX / scale;
    const inner = outer - TURN_TICK_PX / scale;
    return (
      <g className="cover-transform-ticks">
        {TURN_STEPS.map((degrees) => {
          const angle = (degrees * Math.PI) / 180;
          const dx = Math.sin(angle);
          const dy = -Math.cos(angle);
          return (
            <line
              key={degrees}
              className="cover-transform-tick"
              x1={n(box.x + inner * dx)}
              y1={n(box.y + inner * dy)}
              x2={n(box.x + outer * dx)}
              y2={n(box.y + outer * dy)}
            />
          );
        })}
      </g>
    );
  }

  function readoutNumber(value: number): string {
    return String(Math.round(value * 10) / 10);
  }

  function transformReadout(): ReactNode {
    const active =
      transformDrag !== null && transformDrag.moved
        ? {
            box: transformDrag.box,
            handles: transformDrag.handles,
            handle: transformDrag.handle,
            point: transformDrag.point,
          }
        : pinchDrag !== null && pinchDrag.moved
          ? {
              box: pinchDrag.box,
              handles: pinchDrag.handles,
              handle: "pinch",
              point: pinchDrag.mid,
            }
          : null;
    if (active === null || scene === null) return null;
    const turning = active.handle === "rotate";
    const shape = active.handles === "all";
    const label = active.handles === "label";
    const template = turning
      ? scene.readout.angle
      : shape
        ? scene.readout.shape
        : label
          ? scene.readout.label
          : scene.readout.size;
    if (template === "") return null;
    const scale = screenScale();
    if (scale === null) return null;
    const text = template
      .replace("{{value}}", readoutNumber(turning ? active.box.rotation : active.box.width))
      .replace("{{width}}", readoutNumber(active.box.width))
      .replace("{{height}}", readoutNumber(active.box.height))
      .replace("{{size}}", readoutNumber(active.box.height));
    const font = CHIP_FONT_PX / scale;
    const padX = CHIP_PAD_X_PX / scale;
    const padY = CHIP_PAD_Y_PX / scale;
    const width = text.length * font * CHIP_ADVANCE + padX * 2;
    const height = font + padY * 2;
    const [x, y] = active.point;
    return (
      <g
        className="cover-readout"
        transform={`translate(${n(x + CHIP_GAP_PX / scale)} ${n(y + CHIP_GAP_PX / scale)})`}
      >
        <rect
          className="cover-readout-chip"
          width={n(width)}
          height={n(height)}
          rx={n(CHIP_RADIUS_PX / scale)}
        />
        <text
          className="cover-readout-text"
          x={n(padX)}
          y={n(padY + font * 0.8)}
          fontSize={n(font)}
        >
          {text}
        </text>
      </g>
    );
  }

  function draw(): void {
    const current = scene;
    const target = root;
    if (target === null) return;
    updateLabel();
    if (current === null) {
      flushSync(() => target.render(null));
      return;
    }
    const view = viewRect(current);
    const outlined = transformTarget();
    const tree = (
      <svg
        viewBox={`${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}`}
        preserveAspectRatio="xMidYMid meet"
        data-tool={current.tool}
        data-panning={panDrag === null ? "false" : "true"}
        aria-hidden="true"
      >
        <rect
          data-testid="cover-page"
          x="0"
          y="0"
          width={n(current.widthMm)}
          height={n(current.heightMm)}
          fill={current.background}
        />
        <clipPath id={PAGE_CLIP_ID}>
          <rect x="0" y="0" width={n(current.widthMm)} height={n(current.heightMm)} />
        </clipPath>
        {current.defs === "" ? null : <SceneDefs markup={current.defs} />}
        <g clipPath={`url(#${PAGE_CLIP_ID})`}>
          {current.elements
            .filter((element) => !element.hidden && element.shapes.length > 0)
            .map((element) => (
              <g
                key={element.id}
                data-layer-id={element.id}
                data-selected={element.selected ? "true" : undefined}
                data-movable={element.movable ? "true" : undefined}
                data-dragging={isDragging(element.id) ? "true" : undefined}
                data-editing={isEditingLabel(element.id) ? "true" : undefined}
                transform={dragTransform(element.id)}
              >
                {elementArt(element)}
                {element.selected && element.id !== outlined?.id
                  ? highlightShapes(element).map((shape) => (
                      <path
                        key={`${shape.transform ?? ""}\n${shape.d}`}
                        className="cover-selection"
                        data-testid="cover-selection"
                        d={shape.d}
                        transform={shape.transform ?? undefined}
                      />
                    ))
                  : null}
              </g>
            ))}
        </g>
        {transformGhost()}
        {transformOverlay()}
        {bendOverlay()}
        {transformTicks()}
        {transformReadout()}
        {drawing === null ? null : <path className="cover-live" d={polyline(drawing.points)} />}
        {penDraft === null ? null : <path className="cover-live" d={penDraftPath()} />}
        {crosshair === null ? null : (
          <path className="cover-crosshair" data-testid="cover-crosshair" d={crosshairPath()} />
        )}
        {erasing === null ? null : <path className="cover-live" d={polyline(erasing.points)} />}
        {shapeDraft === null ? null : (
          <path className="cover-shape-preview" d={shapePreviewPath()} />
        )}
        {snapGuides()}
      </svg>
    );
    flushSync(() => target.render(tree));
    positionLabelEditor();
  }

  function snapGuides(): ReactNode {
    const drag = moveDrag;
    if (drag === null || !drag.moved || scene === null) return null;
    if (drag.guideX === null && drag.guideY === null) return null;
    const scale = screenScale();
    if (scale === null || scale <= 0) return null;
    const strokeWidth = n(SNAP_GUIDE_PX / scale);
    return (
      <g>
        {drag.guideX === null ? null : (
          <line
            className="cover-snap-guide"
            data-testid="cover-snap-guide"
            x1={n(drag.guideX)}
            y1={0}
            x2={n(drag.guideX)}
            y2={n(scene.heightMm)}
            strokeWidth={strokeWidth}
          />
        )}
        {drag.guideY === null ? null : (
          <line
            className="cover-snap-guide"
            data-testid="cover-snap-guide"
            x1={0}
            y1={n(drag.guideY)}
            x2={n(scene.widthMm)}
            y2={n(drag.guideY)}
            strokeWidth={strokeWidth}
          />
        )}
      </g>
    );
  }

  function isDragging(id: string): boolean {
    return moveDrag !== null && moveDrag.moved && moveDrag.id === id;
  }

  function n3(value: number): string {
    return String(Math.round(value * 1000) / 1000);
  }

  function transformPreview(id: string): string | undefined {
    let preview: (PendingTransform | TransformDrag | PinchDrag) | null = null;
    if (transformDrag !== null && transformDrag.id === id) preview = transformDrag;
    else if (pinchDrag !== null && pinchDrag.id === id) preview = pinchDrag;
    else if (pendingTransform !== null && pendingTransform.id === id) preview = pendingTransform;
    if (preview === null) return undefined;
    if (holdsArt(preview)) return undefined;
    const { startBox, box } = preview;
    const scaleX = startBox.width === 0 ? 1 : box.width / startBox.width;
    const scaleY = startBox.height === 0 ? 1 : box.height / startBox.height;
    const turn = box.rotation - startBox.rotation;
    const zoom =
      scaleX === scaleY
        ? scaleX === 1
          ? ""
          : ` scale(${n3(scaleX)})`
        : ` scale(${n3(scaleX)} ${n3(scaleY)})`;
    return `translate(${n(box.x)} ${n(box.y)})${
      turn === 0 ? "" : ` rotate(${n(turn)})`
    }${zoom} translate(${n(-startBox.x)} ${n(-startBox.y)})`;
  }

  function holdsArt(preview: { handle?: string; handles?: string; holdArt?: boolean }): boolean {
    if (preview.holdArt === true) return true;
    return preview.handles === "label" && LABEL_SIDE_HANDLES.some(([id]) => id === preview.handle);
  }

  function labelDragSize(
    id: string,
    handle: string,
    startBox: ElementTransformBox,
    box: ElementTransformBox
  ): { size?: number } {
    if (LABEL_SIDE_HANDLES.some(([side]) => side === handle)) return {};
    const element = scene === null ? undefined : scene.elements.find((one) => one.id === id);
    const size = element?.label?.size;
    if (size === undefined || !(startBox.height > 0)) return { size: box.height };
    return { size: (size * box.height) / startBox.height };
  }

  function dragTransform(id: string): string | undefined {
    const preview = transformPreview(id);
    if (preview !== undefined) return preview;
    let offset: StagePoint | null = null;
    if (isDragging(id) && moveDrag !== null) offset = moveDrag.offset;
    else if (pendingMove !== null && pendingMove.id === id) offset = pendingMove.offset;
    if (offset === null) return undefined;
    return `translate(${n(offset[0])} ${n(offset[1])})`;
  }

  function dragOffset(drag: MoveDrag): StagePoint {
    const [dx, dy] = drag.travel;
    if (!drag.constrain) return [dx, dy];
    return Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy];
  }

  function snapTargets(excludeId: string): SnapBox[] {
    if (scene === null) return [];
    const targets: SnapBox[] = [{ x: 0, y: 0, width: scene.widthMm, height: scene.heightMm }];
    for (const element of scene.elements) {
      if (element.id === excludeId || element.hidden || element.bounds === undefined) continue;
      targets.push(element.bounds);
    }
    return targets;
  }

  function snapDrag(drag: MoveDrag, altHeld: boolean): void {
    drag.guideX = null;
    drag.guideY = null;
    drag.offset = dragOffset(drag);
    if (altHeld || scene === null) return;
    const bounds = scene.elements.find((element) => element.id === drag.id)?.bounds;
    const scale = screenScale();
    if (bounds === undefined || scale === null || scale <= 0) return;
    const [dx, dy] = drag.offset;
    const horizontal = Math.abs(drag.travel[0]) >= Math.abs(drag.travel[1]);
    const snapped = snapBox(
      { x: bounds.x + dx, y: bounds.y + dy, width: bounds.width, height: bounds.height },
      snapTargets(drag.id),
      {
        thresholdPx: SNAP_THRESHOLD_PX,
        zoom: scale,
        ...(drag.constrain ? (horizontal ? { edgesY: [] } : { edgesX: [] }) : {}),
      }
    );
    drag.offset = [dx + snapped.dx, dy + snapped.dy];
    drag.guideX = snapped.guideX;
    drag.guideY = snapped.guideY;
  }

  function followDrag(event: PointerEvent): void {
    if (moveDrag === null || scene === null) return;
    const from = pagePoint(moveDrag.client);
    const to = pagePoint(event);
    if (from === null || to === null) return;
    moveDrag.client = { clientX: event.clientX, clientY: event.clientY };
    moveDrag.travel = [moveDrag.travel[0] + to[0] - from[0], moveDrag.travel[1] + to[1] - from[1]];
    moveDrag.constrain = event.shiftKey === true;
    if (!moveDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - moveDrag.press.clientX,
        event.clientY - moveDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      moveDrag.moved = true;
    }
    snapDrag(moveDrag, event.altKey === true);
    draw();
  }

  function constrainDrag(constrain: boolean, altHeld = false): void {
    if (moveDrag === null || !moveDrag.moved || moveDrag.constrain === constrain) return;
    moveDrag.constrain = constrain;
    snapDrag(moveDrag, altHeld);
    draw();
  }

  function endMove(event: PointerEvent, send: boolean): void {
    if (moveDrag === null || event.pointerId !== moveDrag.pointerId) return;
    const drag = moveDrag;
    moveDrag = null;
    releasePointer(event);
    const [dx, dy] = drag.offset;
    if (send && drag.moved && (dx !== 0 || dy !== 0)) {
      pendingMove = { id: drag.id, offset: drag.offset };
      draw();
      post({ kind: "move", id: drag.id, dx, dy });
      return;
    }
    draw();
  }

  function cancelMove(): void {
    if (moveDrag === null) return;
    const pointerId = moveDrag.pointerId;
    moveDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function startBend(event: PointerEvent): boolean {
    const handle =
      event.target instanceof Element ? event.target.closest("[data-bend-handle]") : null;
    if (handle === null || scene === null) return false;
    const id = handle.getAttribute("data-bend-handle");
    const target = id === null ? undefined : scene.elements.find((element) => element.id === id);
    if (target === undefined || target.label === undefined) return false;
    const point = pagePoint(event);
    if (point === null) return false;
    event.preventDefault();
    bendDrag = {
      pointerId: event.pointerId,
      id: target.id,
      press: { clientX: event.clientX, clientY: event.clientY },
      label: target.label,
      moved: false,
      bend: target.label.bend,
    };
    capturePointer(event);
    draw();
    return true;
  }

  function followBend(event: PointerEvent): void {
    if (bendDrag === null) return;
    const point = pagePoint(event);
    if (point === null) return;
    if (!bendDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - bendDrag.press.clientX,
        event.clientY - bendDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      bendDrag.moved = true;
    }
    bendDrag.bend = bendAt(bendDrag.label, point);
    draw();
  }

  function endBend(event: PointerEvent, send: boolean): void {
    if (bendDrag === null || event.pointerId !== bendDrag.pointerId) return;
    const drag = bendDrag;
    bendDrag = null;
    releasePointer(event);
    if (!send || !drag.moved || drag.bend === drag.label.bend) {
      draw();
      return;
    }
    pendingBend = { id: drag.id, bend: drag.bend };
    draw();
    post({ kind: "bendLabel", id: drag.id, bend: drag.bend });
  }

  function cancelBend(): void {
    if (bendDrag === null) return;
    const pointerId = bendDrag.pointerId;
    bendDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function hoveredGrip(event: PointerEvent): HoverGrip | null {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-cover-handle-hit]") : null;
    const handle = hit === null ? null : hit.getAttribute("data-cover-handle-hit");
    const overlay = hit === null ? null : hit.closest("[data-transform]");
    const id = overlay === null ? null : overlay.getAttribute("data-transform");
    return handle === null || id === null ? null : { id, handle };
  }

  function setHoverGrip(grip: HoverGrip | null): void {
    if (hoverGrip?.id === grip?.id && hoverGrip?.handle === grip?.handle) return;
    hoverGrip = grip;
    draw();
  }

  function startTransform(event: PointerEvent): boolean {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-cover-handle-hit]") : null;
    if (hit === null || scene === null) return false;
    const handle = hit.getAttribute("data-cover-handle-hit");
    const overlay = hit.closest("[data-transform]");
    const id = overlay === null ? null : overlay.getAttribute("data-transform");
    if (handle === null || id === null) return false;
    const target = scene.elements.find((element) => element.id === id);
    if (target === undefined || target.transform === undefined || target.locked || target.hidden) {
      return false;
    }
    const point = pagePoint(event);
    if (point === null) return false;
    event.preventDefault();
    transformDrag = {
      pointerId: event.pointerId,
      id: target.id,
      handle,
      handles: target.transform.handles,
      press: { clientX: event.clientX, clientY: event.clientY },
      start: point,
      point,
      startBox: { ...target.transform.box },
      box: { ...target.transform.box },
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      snap: false,
      moved: false,
    };
    capturePointer(event);
    return true;
  }

  function followTransform(event: PointerEvent): void {
    if (transformDrag === null) return;
    const point = pagePoint(event);
    if (point === null) return;
    if (!transformDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - transformDrag.press.clientX,
        event.clientY - transformDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      transformDrag.moved = true;
    }
    transformDrag.point = point;
    transformDrag.snap = event.shiftKey === true;
    const shape = transformDrag.handles === "all";
    const label = transformDrag.handles === "label";
    const grabbed = transformDrag.handle;
    const corner = CORNER_HANDLES.some(([id]) => id === grabbed);
    transformDrag.box = transformBox({
      box: transformDrag.startBox,
      handle: transformDrag.handle,
      start: transformDrag.start,
      point,
      aspect: shape ? event.shiftKey === true : !label || corner,
      fromCentre: event.altKey === true,
      snap: transformDrag.snap,
      minWidth: transformDrag.minSize,
      ...(shape || label ? { minHeight: transformDrag.minSize } : {}),
    });
    draw();
  }

  function endTransform(event: PointerEvent, send: boolean): void {
    if (transformDrag === null || event.pointerId !== transformDrag.pointerId) return;
    const drag = transformDrag;
    transformDrag = null;
    releasePointer(event);
    if (!send || !drag.moved || sameBox(drag.box, drag.startBox)) {
      draw();
      return;
    }
    pendingTransform = {
      id: drag.id,
      startBox: drag.startBox,
      box: drag.box,
      holdArt: holdsArt(drag),
    };
    draw();
    post({
      kind: "transformElement",
      id: drag.id,
      box: drag.box,
      ...(drag.handles === "label"
        ? labelDragSize(drag.id, drag.handle, drag.startBox, drag.box)
        : {}),
    });
  }

  function cancelTransform(): void {
    if (transformDrag === null) return;
    const pointerId = transformDrag.pointerId;
    transformDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function sameBox(one: ElementTransformBox, two: ElementTransformBox): boolean {
    return (
      one.x === two.x &&
      one.y === two.y &&
      one.width === two.width &&
      one.height === two.height &&
      one.rotation === two.rotation
    );
  }

  function pinchElement(event: PointerEvent): PinchCandidate | null {
    if (scene === null || scene.tool !== "select") return null;
    const pressed = event.target instanceof Element ? event.target : null;
    const onGrip =
      pressed?.closest('.cover-transform-hit:not([data-cover-handle-hit="rotate"])') ?? null;
    const target = pressed === null ? null : pressed.closest("[data-layer-id]");
    const id =
      onGrip !== null
        ? (scene.elements.find((candidate) => candidate.selected)?.id ?? null)
        : target === null
          ? null
          : target.getAttribute("data-layer-id");
    if (id === null) return null;
    const element = scene.elements.find((candidate) => candidate.id === id);
    if (
      element === undefined ||
      !element.selected ||
      element.locked ||
      element.hidden ||
      element.transform === undefined
    ) {
      return null;
    }
    return { pointerId: event.pointerId, id: element.id };
  }

  function pinchBox(
    startBox: ElementTransformBox,
    startMid: StagePoint,
    startDistance: number,
    startAngle: number,
    minSize: number,
    handles: ElementHandleSet,
    mid: StagePoint,
    distance: number,
    angle: number
  ): ElementTransformBox {
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, minSize);
    const minHeight =
      handles === "all" || handles === "label"
        ? Math.max(MIN_TRANSFORM_SIZE_MM, minSize)
        : MIN_TRANSFORM_SIZE_MM;
    const scale = startDistance > 1e-6 ? distance / startDistance : 1;
    const floor = Math.max(
      minWidth / Math.max(MIN_TRANSFORM_SIZE_MM, startBox.width),
      minHeight / Math.max(MIN_TRANSFORM_SIZE_MM, startBox.height)
    );
    const grown = Math.max(scale, floor);
    const delta = turnedBy(startAngle, angle);
    const radians = (delta * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const dx = startBox.x - startMid[0];
    const dy = startBox.y - startMid[1];
    return {
      x: mid[0] + (dx * cos - dy * sin) * grown,
      y: mid[1] + (dx * sin + dy * cos) * grown,
      width: startBox.width * grown,
      height: startBox.height * grown,
      rotation: normalizeDegrees(startBox.rotation + delta),
    };
  }

  function startPinch(event: PointerEvent, fingers: number[]): boolean {
    if (pinchCandidate === null || fingers.length !== 2) {
      pinchCandidate = null;
      return false;
    }
    if (!fingers.includes(event.pointerId) || !fingers.includes(pinchCandidate.pointerId)) {
      pinchCandidate = null;
      return false;
    }
    const other = fingers[0] === event.pointerId ? fingers[1] : fingers[0];
    if (other !== pinchCandidate.pointerId || scene === null) {
      pinchCandidate = null;
      return false;
    }
    const candidateId = pinchCandidate.id;
    const target = scene.elements.find((element) => element.id === candidateId);
    const otherClient = pointerClients.get(other);
    if (
      target === undefined ||
      !target.selected ||
      target.locked ||
      target.hidden ||
      target.transform === undefined ||
      otherClient === undefined ||
      otherClient.touch !== true
    ) {
      pinchCandidate = null;
      return false;
    }
    const first = pagePoint(otherClient);
    const second = pagePoint(event);
    if (first === null || second === null) return false;
    const startDistance = Math.hypot(second[0] - first[0], second[1] - first[1]);
    if (!(startDistance > 1e-6)) return false;
    const candidate = pinchCandidate;
    pinchCandidate = null;
    resetGestures();
    const startMid: StagePoint = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
    const pinch: PinchDrag = {
      pointers: [candidate.pointerId, event.pointerId],
      id: target.id,
      handles: target.transform.handles,
      startBox: { ...target.transform.box },
      box: { ...target.transform.box },
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      startDistance,
      startAngle: (Math.atan2(second[1] - first[1], second[0] - first[0]) * 180) / Math.PI,
      startMid,
      mid: startMid,
      moved: false,
    };
    pinchDrag = pinch;
    for (const pointerId of pinch.pointers) capturePointerId(pointerId);
    event.preventDefault();
    draw();
    return true;
  }

  function followPinch(event: PointerEvent): void {
    if (pinchDrag === null || !pinchDrag.pointers.includes(event.pointerId)) return;
    const firstClient = pointerClients.get(pinchDrag.pointers[0]);
    const secondClient = pointerClients.get(pinchDrag.pointers[1]);
    if (firstClient === undefined || secondClient === undefined) return;
    const first = pagePoint(firstClient);
    const second = pagePoint(secondClient);
    if (first === null || second === null) return;
    pinchDrag.moved = true;
    pinchDrag.mid = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
    pinchDrag.box = pinchBox(
      pinchDrag.startBox,
      pinchDrag.startMid,
      pinchDrag.startDistance,
      pinchDrag.startAngle,
      pinchDrag.minSize,
      pinchDrag.handles,
      pinchDrag.mid,
      Math.hypot(second[0] - first[0], second[1] - first[1]),
      (Math.atan2(second[1] - first[1], second[0] - first[0]) * 180) / Math.PI
    );
    event.preventDefault();
    draw();
  }

  function endPinch(event: PointerEvent, send: boolean): void {
    if (pinchDrag === null || !pinchDrag.pointers.includes(event.pointerId)) return;
    const drag = pinchDrag;
    pinchDrag = null;
    for (const pointerId of drag.pointers) releasePointerId(pointerId);
    if (!send || !drag.moved || sameBox(drag.box, drag.startBox)) {
      draw();
      return;
    }
    pendingTransform = { id: drag.id, startBox: drag.startBox, box: drag.box };
    draw();
    post({
      kind: "transformElement",
      id: drag.id,
      box: drag.box,
      ...(drag.handles === "label" ? labelDragSize(drag.id, "pinch", drag.startBox, drag.box) : {}),
    });
  }

  function cancelPinch(): void {
    if (pinchDrag === null) return;
    const drag = pinchDrag;
    pinchDrag = null;
    for (const pointerId of drag.pointers) releasePointerId(pointerId);
    draw();
  }

  function gestureClient(pointers: number[]): ClientPoint | null {
    let x = 0;
    let y = 0;
    let seen = 0;
    for (const id of pointers) {
      const client = pointerClients.get(id);
      if (client === undefined) continue;
      x += client.clientX;
      y += client.clientY;
      seen += 1;
    }
    if (seen === 0) return null;
    return { clientX: x / seen, clientY: y / seen };
  }

  function beginPan(event: PointerEvent, pointers: number[]): void {
    resetGestures();
    panDrag = {
      pointers,
      client: gestureClient(pointers) ?? { clientX: event.clientX, clientY: event.clientY },
      offset: [0, 0],
      spread: fingerSpread(pointers),
      startSpread: fingerSpread(pointers),
      pinching: false,
    };
    for (const id of pointers) capturePointerId(id);
    event.preventDefault();
    draw();
  }

  function followPan(event: PointerEvent): void {
    if (panDrag === null || !panDrag.pointers.includes(event.pointerId)) return;
    const next = gestureClient(panDrag.pointers);
    if (next === null) return;
    followSpread(event, next);
    const from = pagePoint(panDrag.client);
    const to = pagePoint(next);
    panDrag.client = next;
    if (from === null || to === null) return;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (dx === 0 && dy === 0) return;
    event.preventDefault();
    panDrag.offset = [panDrag.offset[0] - dx, panDrag.offset[1] - dy];
    showView();
  }

  function fingerSpread(pointers: number[]): number | null {
    if (pointers.length !== 2) return null;
    const a = pointerClients.get(pointers[0] as number);
    const b = pointerClients.get(pointers[1] as number);
    if (a === undefined || b === undefined) return null;
    const spread = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    return spread > 0 ? spread : null;
  }

  function followSpread(event: PointerEvent, mid: ClientPoint): void {
    if (panDrag === null || panDrag.spread === null) return;
    const spread = fingerSpread(panDrag.pointers);
    if (spread === null) return;
    if (!panDrag.pinching) {
      const start = panDrag.startSpread ?? spread;
      if (Math.abs(spread / start - 1) < PINCH_START) return;
      panDrag.pinching = true;
    }
    const factor = spread / panDrag.spread;
    if (!isNumber(factor) || Math.abs(factor - 1) < PINCH_ZOOM_EPSILON) return;
    const point = pagePoint(mid);
    if (point === null) return;
    panDrag.spread = spread;
    event.preventDefault();
    commitPan();
    post({ kind: "zoom", point, factor });
  }

  function showView(): void {
    if (scene === null) return;
    const svg = surface.querySelector("svg");
    if (svg === null) return;
    const view = viewRect(scene);
    svg.setAttribute("viewBox", `${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}`);
  }

  function commitPan(): void {
    if (panDrag === null) return;
    const [dx, dy] = panDrag.offset;
    panDrag.offset = [0, 0];
    if (Math.abs(dx) < PAN_EPSILON_MM && Math.abs(dy) < PAN_EPSILON_MM) return;
    unansweredPans.push([dx, dy]);
    post({ kind: "pan", dx: dx === 0 ? 0 : dx, dy: dy === 0 ? 0 : dy });
  }

  function endPan(event: PointerEvent | null): void {
    if (panDrag === null) return;
    const pointers = panDrag.pointers;
    if (event !== null && !pointers.includes(event.pointerId)) return;
    commitPan();
    panDrag = null;
    for (const id of pointers) releasePointerId(id);
    syncCrosshair();
    draw();
  }

  function post(message: FrameToControllerMessage): void {
    port.postMessage(message);
  }

  function pagePoint(event: ClientPoint): StagePoint | null {
    if (hooks && typeof hooks.pagePoint === "function") {
      return hooks.pagePoint(event);
    }
    const svg = svgElement();
    if (svg === null || typeof svg.getScreenCTM !== "function") return null;
    const matrix = svg.getScreenCTM();
    if (matrix === null) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (!isNumber(point.x) || !isNumber(point.y)) return null;
    return [point.x, point.y];
  }

  function capturePointer(event: PointerEvent): void {
    capturePointerId(event.pointerId);
  }

  function capturePointerId(pointerId: number): void {
    const svg = svgElement();
    if (svg === null || typeof svg.setPointerCapture !== "function") return;
    try {
      svg.setPointerCapture(pointerId);
    } catch {}
  }

  function releasePointer(event: PointerEvent): void {
    releasePointerId(event.pointerId);
  }

  function releasePointerId(pointerId: number): void {
    const svg = svgElement();
    if (svg === null || typeof svg.releasePointerCapture !== "function") return;
    try {
      svg.releasePointerCapture(pointerId);
    } catch {}
  }

  function addPenPoint(point: StagePoint, curved: boolean): void {
    if (penDraft === null) {
      penDraft = { points: [point], curves: [] };
      draw();
      return;
    }
    if (penDraft.points.length >= 3 && near(point, penDraft.points[0])) {
      finishPen(true);
      return;
    }
    penDraft.points.push(point);
    penDraft.curves.push(curved);
    draw();
  }

  function finishPen(closed: boolean): void {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (closed && draft.points.length >= 2) draft.curves.push(false);
    draw();
    if (draft.points.length < 2) return;
    post({ kind: "line", points: draft.points, curves: draft.curves, closed });
  }

  function addAreaPoint(point: StagePoint, curved: boolean): void {
    if (penDraft === null) {
      penDraft = { points: [point], curves: [] };
      draw();
      return;
    }
    if (penDraft.points.length >= 3 && near(point, penDraft.points[0])) {
      finishArea();
      return;
    }
    penDraft.points.push(point);
    penDraft.curves.push(curved);
    draw();
  }

  function finishArea(): void {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (draft.points.length >= 3) draft.curves.push(false);
    draw();
    if (draft.points.length < 3) return;
    post({ kind: "area", points: draft.points, curves: draft.curves, freehand: false });
  }

  function isEditingLabel(id: string): boolean {
    return (labelEdit !== null && labelEdit.id === id) || pendingLabelText === id;
  }

  function fromLabelEditor(event: Event): boolean {
    return (
      labelEdit !== null && event.target instanceof Node && labelEdit.field.contains(event.target)
    );
  }

  function openLabelEditor(id: string): void {
    if (scene === null) return;
    if (labelEdit !== null) commitLabelEditor();
    const element = scene.elements.find((candidate) => candidate.id === id);
    if (element === undefined || element.label === undefined) return;
    if (element.locked || element.hidden) return;
    const field = document.createElement("textarea");
    field.className = "cover-label-editor";
    field.setAttribute("data-label-editor", id);
    if (scene.labelEditor.label !== "") field.setAttribute("aria-label", scene.labelEditor.label);
    field.placeholder = scene.labelEditor.placeholder;
    field.value = element.label.text;
    field.rows = 1;
    field.addEventListener("keydown", onLabelEditorKey);
    field.addEventListener("input", positionLabelEditor);
    field.addEventListener("blur", onLabelEditorBlur);
    window.addEventListener("blur", onLabelEditorBlur);
    surface.append(field);
    labelEdit = { id, field, original: element.label.text };
    draw();
    if (!document.hasFocus()) window.focus();
    field.focus({ preventScroll: true });
    if (document.activeElement !== field) {
      closeLabelEditor();
      return;
    }
    field.select();
  }

  function promptWidth(field: HTMLTextAreaElement, fontPx: number): number {
    const slant = field.style.fontStyle;
    field.value = field.placeholder;
    field.style.fontStyle = "italic";
    const width = field.scrollWidth + fontPx / 4;
    field.style.fontStyle = slant;
    field.value = "";
    return width;
  }

  function positionLabelEditor(): void {
    if (labelEdit === null || scene === null) return;
    const { field, id } = labelEdit;
    const element = scene.elements.find((candidate) => candidate.id === id);
    const label = element?.label;
    if (label === undefined) return;
    const svg = surface.querySelector("svg");
    const matrix =
      svg !== null && typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
    const scale = matrix === null ? (screenScale() ?? 1) : Math.hypot(matrix.a, matrix.b);
    const origin =
      matrix === null
        ? { x: 0, y: 0 }
        : {
            x: matrix.a * label.x + matrix.c * label.y + matrix.e,
            y: matrix.b * label.x + matrix.d * label.y + matrix.f,
          };
    const fontPx = label.size * scale;
    const linePx = label.lineHeight * scale;
    const style = field.style;
    style.fontFamily = label.font === "" ? "serif" : `"${label.font}", serif`;
    style.fontSize = `${fontPx}px`;
    style.lineHeight = `${linePx}px`;
    style.letterSpacing = `${label.letterSpacing * scale}px`;
    style.fontWeight = label.weight;
    style.fontStyle = label.italic ? "italic" : "";
    style.textAlign = label.align;
    style.color = label.fill;
    field.wrap = label.sizing === "auto" ? "off" : "soft";
    style.whiteSpace = label.sizing === "auto" ? "pre" : "pre-wrap";
    if (label.sizing === "auto") {
      style.width = "0px";
      const textWidth = field.value === "" ? promptWidth(field, fontPx) : field.scrollWidth;
      style.width = `${Math.max(textWidth, fontPx / 2) + 2}px`;
    } else {
      style.width = `${label.width * scale}px`;
    }
    style.height = "0px";
    const height = Math.max(field.scrollHeight, linePx);
    style.height = `${height}px`;
    const width = field.getBoundingClientRect().width || Number.parseFloat(style.width) || 0;
    const baseline = (linePx - (label.ascent + label.descent) * fontPx) / 2 + label.ascent * fontPx;
    const hang = label.align === "left" ? 0 : label.align === "right" ? -width : -width / 2;
    style.left = `${origin.x}px`;
    style.top = `${origin.y}px`;
    style.transform = `rotate(${label.rotation}deg) translate(${hang}px, ${-baseline}px)`;
  }

  function onLabelEditorKey(event: KeyboardEvent): void {
    event.stopPropagation();
    // deprecated-api: Safari's IME-commit Enter has isComposing false; keyCode 229 is its only tell.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      commitLabelEditor();
      return;
    }
    if (event.key === "Tab") commitLabelEditor();
  }

  function onLabelEditorBlur(): void {
    commitLabelEditor();
  }

  function closeLabelEditor(): void {
    if (labelEdit === null) return;
    const { field } = labelEdit;
    labelEdit = null;
    field.removeEventListener("keydown", onLabelEditorKey);
    field.removeEventListener("input", positionLabelEditor);
    field.removeEventListener("blur", onLabelEditorBlur);
    window.removeEventListener("blur", onLabelEditorBlur);
    field.remove();
    draw();
  }

  function commitLabelEditor(): void {
    if (labelEdit === null) return;
    const { id, field, original } = labelEdit;
    const text = field.value;
    if (text !== original) pendingLabelText = id;
    closeLabelEditor();
    if (text !== original) post({ kind: "labelText", id, text });
  }

  function onPointerDown(event: PointerEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene === null) return;
    if (labelEdit !== null) commitLabelEditor();
    pointerClients.set(event.pointerId, {
      clientX: event.clientX,
      clientY: event.clientY,
      touch: event.pointerType === "touch",
    });
    if (pinchDrag !== null) return;
    if (spacePan) {
      beginPan(event, [event.pointerId]);
      return;
    }
    if (event.button === 1) {
      beginPan(event, [event.pointerId]);
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const fingers = [...pointerClients.entries()]
      .filter(([, place]) => place.touch)
      .map(([id]) => id);
    if (event.pointerType === "touch" && fingers.length > 1) {
      if (startPinch(event, fingers)) return;
      beginPan(event, fingers);
      return;
    }
    if (event.pointerType === "touch" && fingers.length === 1) {
      pinchCandidate = pinchElement(event);
    } else {
      pinchCandidate = null;
    }
    if (scene.tool === "hand") {
      beginPan(event, [event.pointerId]);
      return;
    }

    if (scene.tool === "pencil" || scene.tool === "area") {
      if (drawing !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      drawing = { pointerId: event.pointerId, points: [point] };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    if (scene.tool === "pen") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      penPointer = point;
      addPenPoint(point, event.shiftKey === true);
      return;
    }

    if (scene.tool === "bucket") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      post({ kind: "pour", point });
      return;
    }

    if (scene.tool === "insert" || scene.tool === "text") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      post({ kind: "insert", point });
      return;
    }

    if (scene.tool === "eraser") {
      if (erasing !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      erasing = { pointerId: event.pointerId, points: [point] };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    if (isShapeKind(scene.tool)) {
      if (shapeDraft !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      shapeDraft = {
        pointerId: event.pointerId,
        kind: scene.tool,
        start: point,
        end: point,
        constrain: event.shiftKey === true,
      };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    if (moveDrag !== null || bendDrag !== null || transformDrag !== null) return;
    if (startBend(event)) return;
    if (startTransform(event)) return;
    const target = event.target instanceof Element ? event.target.closest("[data-layer-id]") : null;
    const id = target === null ? null : target.getAttribute("data-layer-id");
    post({ kind: "select", id });
    const pressed = id === null ? undefined : scene.elements.find((element) => element.id === id);
    if (pressed === undefined || !pressed.movable) return;
    moveDrag = {
      pointerId: event.pointerId,
      id: pressed.id,
      press: { clientX: event.clientX, clientY: event.clientY },
      client: { clientX: event.clientX, clientY: event.clientY },
      travel: [0, 0],
      constrain: event.shiftKey === true,
      moved: false,
      offset: [0, 0],
      guideX: null,
      guideY: null,
    };
    capturePointer(event);
  }

  function onWheel(event: WheelEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene === null) return;
    if (!event.ctrlKey && !event.metaKey) return;
    const delta = event.deltaMode === 1 ? event.deltaY * WHEEL_LINE_PX : event.deltaY;
    const zoom = Math.exp(-delta * WHEEL_ZOOM_RATE);
    if (!isNumber(zoom) || zoom === 1) return;
    const point = pagePoint(event);
    if (point === null) return;
    event.preventDefault();
    commitPan();
    post({
      kind: "zoom",
      point,
      factor: Math.min(MAX_WHEEL_FACTOR, Math.max(1 / MAX_WHEEL_FACTOR, zoom)),
    });
  }

  function onDoubleClick(event: MouseEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene !== null && scene.tool === "select") {
      const ownerOf = (node: unknown) =>
        node instanceof Element ? node.closest("[data-layer-id], [data-bend-handle]") : null;
      const hit =
        typeof document.elementFromPoint === "function"
          ? document.elementFromPoint(event.clientX, event.clientY)
          : null;
      const owner = ownerOf(hit) ?? ownerOf(event.target);
      const id =
        owner === null
          ? null
          : (owner.getAttribute("data-layer-id") ?? owner.getAttribute("data-bend-handle"));
      const element =
        id === null ? undefined : scene.elements.find((candidate) => candidate.id === id);
      if (
        element !== undefined &&
        element.label !== undefined &&
        !element.locked &&
        !element.hidden
      ) {
        event.preventDefault();
        post({ kind: "editLabel", id: element.id });
      }
      return;
    }
    if (scene === null || scene.tool !== "pen" || penDraft === null) return;
    event.preventDefault();
    const points = penDraft.points;
    if (points.length >= 2 && near(points[points.length - 1], points[points.length - 2])) {
      penDraft.points.pop();
      penDraft.curves.pop();
    }
    finishPen(false);
  }

  function onPointerMove(event: PointerEvent): void {
    if (fromLabelEditor(event)) return;
    if (pointerClients.has(event.pointerId)) {
      pointerClients.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
        touch: event.pointerType === "touch",
      });
    }

    if (panDrag !== null && panDrag.pointers.includes(event.pointerId)) {
      followPan(event);
      return;
    }

    if (pinchDrag !== null && pinchDrag.pointers.includes(event.pointerId)) {
      followPinch(event);
      return;
    }

    if (bendDrag !== null && event.pointerId === bendDrag.pointerId) {
      followBend(event);
      return;
    }

    if (transformDrag !== null && event.pointerId === transformDrag.pointerId) {
      followTransform(event);
      return;
    }

    if (moveDrag !== null && event.pointerId === moveDrag.pointerId) {
      followDrag(event);
      return;
    }

    if (scene !== null && scene.tool === "select") setHoverGrip(hoveredGrip(event));

    if (scene !== null && scene.tool === "pen") {
      const hovered = pagePoint(event);
      if (hovered === null) return;
      penPointer = hovered;
      if (penDraft !== null) draw();
      return;
    }

    if (shapeDraft !== null && event.pointerId === shapeDraft.pointerId) {
      const point = pagePoint(event);
      if (point === null) return;
      shapeDraft.end = point;
      shapeDraft.constrain = event.shiftKey === true;
      draw();
      return;
    }

    if (erasing !== null && event.pointerId === erasing.pointerId) {
      const point = pagePoint(event);
      if (point === null) return;
      const last = erasing.points[erasing.points.length - 1];
      if (
        Math.abs(point[0] - last[0]) < MIN_POINT_STEP_MM &&
        Math.abs(point[1] - last[1]) < MIN_POINT_STEP_MM
      ) {
        return;
      }
      erasing.points.push(point);
      draw();
      return;
    }

    if (drawing === null || event.pointerId !== drawing.pointerId) return;
    const point = pagePoint(event);
    if (point === null) return;
    const last = drawing.points[drawing.points.length - 1];
    if (
      Math.abs(point[0] - last[0]) < MIN_POINT_STEP_MM &&
      Math.abs(point[1] - last[1]) < MIN_POINT_STEP_MM
    ) {
      return;
    }
    drawing.points.push(point);
    draw();
  }

  function endStroke(event: PointerEvent, send: boolean): void {
    if (drawing === null || event.pointerId !== drawing.pointerId) return;
    const points = drawing.points;
    const tool = scene === null ? "pencil" : scene.tool;
    drawing = null;
    releasePointer(event);
    draw();
    if (!send || points.length < 2) return;
    if (tool === "area") {
      post({ kind: "area", points, curves: [], freehand: true });
      return;
    }
    post({ kind: "stroke", points });
  }

  function endErase(event: PointerEvent, send: boolean): void {
    if (erasing === null || event.pointerId !== erasing.pointerId) return;
    const points = erasing.points;
    erasing = null;
    releasePointer(event);
    draw();
    if (send && points.length >= 1 && scene !== null) {
      post({ kind: "erase", points, radiusMm: ERASER_RADIUS_MM / scene.zoom });
    }
  }

  function endShape(event: PointerEvent, send: boolean): void {
    if (shapeDraft === null || event.pointerId !== shapeDraft.pointerId) return;
    const draft = shapeDraft;
    shapeDraft = null;
    releasePointer(event);
    draw();
    const constrain = draft.constrain;
    if (!send) return;
    const { width, height } = shapeBox(draft.start, draft.end, constrain);
    if (width < MIN_SHAPE_SIZE_MM || height < MIN_SHAPE_SIZE_MM) return;
    post({
      kind: "shape",
      shape: draft.kind,
      start: draft.start,
      end: draft.end,
      constrain,
    });
  }

  function cancelShape(): void {
    if (shapeDraft === null) return;
    shapeDraft = null;
    draw();
  }

  function moveCrosshair(dx: number, dy: number): void {
    if (crosshair === null) return;
    crosshair = [crosshair[0] + dx, crosshair[1] + dy];
    penPointer = null;
    draw();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === " ") {
      spacePan = true;
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && shapeDraft !== null) {
      event.preventDefault();
      cancelShape();
      return;
    }
    if (event.key === "Escape" && moveDrag !== null) {
      event.preventDefault();
      cancelMove();
      return;
    }
    if (event.key === "Escape" && transformDrag !== null) {
      event.preventDefault();
      cancelTransform();
      return;
    }
    if (event.key === "Escape" && pinchDrag !== null) {
      event.preventDefault();
      cancelPinch();
      return;
    }
    if (event.key === "Shift") constrainDrag(true, event.altKey === true);
    if (
      scene === null ||
      (scene.tool !== "pen" && scene.tool !== "bucket" && scene.tool !== "area")
    ) {
      return;
    }
    if (crosshair === null) return;
    const step = event.shiftKey ? CROSSHAIR_FAR_STEP_MM : CROSSHAIR_STEP_MM;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveCrosshair(-step, 0);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveCrosshair(step, 0);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveCrosshair(0, -step);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveCrosshair(0, step);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (scene.tool === "bucket") {
        post({ kind: "pour", point: crosshair });
        return;
      }
      penPointer = null;
      if (scene.tool === "area") {
        addAreaPoint(crosshair, event.shiftKey === true);
        return;
      }
      addPenPoint(crosshair, event.shiftKey === true);
      return;
    }
    if (scene.tool !== "pen" && scene.tool !== "area") return;
    if (event.key === "Backspace") {
      event.preventDefault();
      if (penDraft === null || penDraft.points.length === 0) return;
      penDraft.points.pop();
      penDraft.curves.pop();
      if (penDraft.points.length === 0) penDraft = null;
      draw();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (scene.tool === "area") finishArea();
      else finishPen(false);
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === "Shift") constrainDrag(false);
    if (event.key === " ") {
      spacePan = false;
      endPan(null);
    }
  }

  function releaseSpace(): void {
    if (!spacePan) return;
    spacePan = false;
    endPan(null);
  }

  function onWindowBlur(): void {
    releaseSpace();
  }

  function onSurfaceFocusOut(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && surface.contains(event.relatedTarget)) return;
    releaseSpace();
  }

  function onMessage(event: { data: unknown }): void {
    const next = readScene(event.data);
    if (next === null) return;
    const previousTool = scene === null ? null : scene.tool;
    if (
      scene !== null &&
      unansweredPans.length > 0 &&
      (next.panX !== scene.panX || next.panY !== scene.panY)
    ) {
      unansweredPans.shift();
    }
    scene = next;
    pendingMove = null;
    pendingBend = null;
    pendingTransform = null;
    pendingLabelText = null;
    if (next.tool !== previousTool) resetGestures();
    if (labelEdit !== null) {
      const editing = labelEdit.id;
      const still = next.elements.find((element) => element.id === editing);
      if (still === undefined || still.label === undefined || still.locked || still.hidden) {
        closeLabelEditor();
      }
    }
    if (moveDrag !== null) {
      const dragged = moveDrag.id;
      if (!next.elements.some((element) => element.id === dragged && element.movable)) {
        cancelMove();
        return;
      }
    }
    if (bendDrag !== null) {
      const bent = bendDrag.id;
      const bentBy = next.elements.find((element) => element.id === bent);
      if (bentBy === undefined || bentBy.label === undefined || bentBy.locked || bentBy.hidden) {
        cancelBend();
        return;
      }
    }
    if (transformDrag !== null) {
      const dragged = transformDrag.id;
      const still = next.elements.find((element) => element.id === dragged);
      if (still === undefined || still.transform === undefined || still.locked || still.hidden) {
        cancelTransform();
        return;
      }
    }
    if (pinchDrag !== null) {
      const pinched = pinchDrag.id;
      const still = next.elements.find((element) => element.id === pinched);
      if (still === undefined || still.transform === undefined || still.locked || still.hidden) {
        cancelPinch();
        return;
      }
    }
    syncCrosshair();
    draw();
    if (next.editLabel !== undefined) openLabelEditor(next.editLabel);
  }

  function cleanup(): void {
    closeLabelEditor();
    surface.removeEventListener("keydown", onKeyDown);
    surface.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("pointerup", forgetPointer);
    window.removeEventListener("pointercancel", forgetPointer);
    window.removeEventListener("blur", onWindowBlur);
    surface.removeEventListener("pointerdown", onPointerDown);
    surface.removeEventListener("pointermove", onPointerMove);
    surface.removeEventListener("pointerup", onPointerUp);
    surface.removeEventListener("pointerleave", onPointerLeave);
    surface.removeEventListener("pointercancel", onPointerCancel);
    surface.removeEventListener("lostpointercapture", onLostPointerCapture);
    surface.removeEventListener("dblclick", onDoubleClick);
    surface.removeEventListener("wheel", onWheel);
    surface.removeEventListener("focusout", onSurfaceFocusOut);
    if (port.onmessage === onMessage) port.onmessage = null;
    clearLabel();
    const mounted = root;
    root = null;
    mounted?.unmount();
  }

  function onPointerLeave(): void {
    setHoverGrip(null);
  }

  function onPointerUp(event: PointerEvent): void {
    endPan(event);
    pointerClients.delete(event.pointerId);
    if (pinchCandidate !== null && pinchCandidate.pointerId === event.pointerId) {
      pinchCandidate = null;
    }
    endStroke(event, true);
    endErase(event, true);
    endShape(event, true);
    endMove(event, true);
    endBend(event, true);
    endTransform(event, true);
    endPinch(event, true);
  }

  function onPointerCancel(event: PointerEvent): void {
    endPan(event);
    pointerClients.delete(event.pointerId);
    if (pinchCandidate !== null && pinchCandidate.pointerId === event.pointerId) {
      pinchCandidate = null;
    }
    endStroke(event, false);
    endErase(event, false);
    endShape(event, false);
    endMove(event, false);
    endBend(event, false);
    endTransform(event, false);
    endPinch(event, false);
  }

  function onLostPointerCapture(event: PointerEvent): void {
    pointerClients.delete(event.pointerId);
    endMove(event, false);
    endBend(event, false);
    endTransform(event, false);
    endPinch(event, false);
    endPan(event);
  }

  function forgetPointer(event: PointerEvent): void {
    if (pinchDrag !== null && pinchDrag.pointers.includes(event.pointerId)) {
      endPinch(event, true);
    }
    pointerClients.delete(event.pointerId);
  }

  draw();

  surface.addEventListener("keydown", onKeyDown);
  surface.addEventListener("keyup", onKeyUp);

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointermove", onPointerMove);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("pointerleave", onPointerLeave);
  surface.addEventListener("pointercancel", onPointerCancel);
  surface.addEventListener("lostpointercapture", onLostPointerCapture);
  surface.addEventListener("dblclick", onDoubleClick);
  surface.addEventListener("wheel", onWheel, { passive: false });
  surface.addEventListener("focusout", onSurfaceFocusOut);

  window.addEventListener("pointerup", forgetPointer);
  window.addEventListener("pointercancel", forgetPointer);
  window.addEventListener("blur", onWindowBlur);

  port.onmessage = onMessage;

  if (hooks && typeof hooks.onTransformBox === "function") {
    hooks.onTransformBox(transformBox);
  }

  return cleanup;
}

export const STAGE_CSS = `
/* The stage element: map.html's body and #surface in one. It fills its
   positioned container, and its surround is the muted host colour. */
[data-cover-surface] {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--color-muted);
  color: var(--color-foreground);
  font-family: var(--font-sans);
}

/* The svg covers the stage and owns every pointer gesture the surface
   accepts: touch scrolling and pinch-zoom must never take over a stroke. */
[data-cover-surface] svg {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

/* Every drawing tool shows a crosshair; Select shows the pointer. */
[data-cover-surface] svg[data-tool="pencil"],
[data-cover-surface] svg[data-tool="pen"],
[data-cover-surface] svg[data-tool="bucket"],
[data-cover-surface] svg[data-tool="area"],
[data-cover-surface] svg[data-tool="insert"],
[data-cover-surface] svg[data-tool="text"],
[data-cover-surface] svg[data-tool="eraser"],
[data-cover-surface] svg[data-tool="ellipse"],
[data-cover-surface] svg[data-tool="rectangle"],
[data-cover-surface] svg[data-tool="polygon"] {
  cursor: crosshair;
}

[data-cover-surface] svg[data-tool="select"] {
  cursor: default;
}
/* The Hand shows the open hand, and every pan in progress, whatever
   started it, shows the closed one. */
[data-cover-surface] svg[data-tool="hand"] {
  cursor: grab;
}
[data-cover-surface] svg[data-panning="true"],
[data-cover-surface] svg[data-panning="true"] * {
  cursor: grabbing;
}
/* With Select, a Layer a drag can move shows the move cursor (#766),
   and the one being dragged keeps it while it follows the pointer. A
   drag never selects the art's text. */
[data-cover-surface] svg[data-tool="select"] g[data-movable="true"],
[data-cover-surface] svg[data-tool="select"] g[data-dragging="true"] {
  cursor: move;
}
[data-cover-surface] svg {
  user-select: none;
  -webkit-user-select: none;
}

/* The label being written in its on-stage text box (#800) hides its
   ink, so the box's own letters are the only ones on the page. */
[data-cover-surface] g[data-editing="true"] {
  visibility: hidden;
}

/* The on-stage text box (#800): a bare textarea seated over its label,
   typing in the label's own face, size, spacing, alignment, and ink, which
   the surface sets on it. It draws no frame of its own beyond a dashed edge,
   turns from its top-left corner, and shapes its text as the drawn label
   does: kerning and ligatures stay on, since the layout measures with them. */
.cover-label-editor {
  position: fixed;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  outline: 1px dashed var(--color-primary);
  outline-offset: 2px;
  background: transparent;
  resize: none;
  overflow: hidden;
  text-align: center;
  overflow-wrap: anywhere;
  transform-origin: 0 0;
  z-index: 1;
}
.cover-label-editor::placeholder {
  color: inherit;
  font-style: italic;
  opacity: 0.5;
}

/* A line is page ink: its width is page millimetres, so zooming in shows a
   thicker line, as an export does. Each shape's own stroke and fill arrive
   with the scene; the theme's foreground would draw near-white ink on a
   light page in the dark theme. */
.cover-line {
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The live snap guides: the page-spanning lines a dragged Layer's edge or
   centre lands on. The theme's primary ink, the width of a hairline on screen
   whatever the zoom, and never a target for the pointer. */
.cover-snap-guide {
  stroke: var(--color-primary);
  pointer-events: none;
}

/* A Layer's export markup (#1113) is ink only: the hit-only path the
   controller sends beside it is where the Layer is picked, as map.js picks by
   its hit paths. Markup can paint past that path (a full-page background, a
   shadow, a clip's spare box), so its own nodes never take the pointer. */
.cover-markup,
.cover-markup * {
  pointer-events: none;
}

/* The selection outline sits under the ink, wider and in the accent, so
   it reads in both themes without hiding the stroke it marks. */
.cover-selection {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-opacity: 0.55;
}

/* An invisible, wide, constant-pixel target: a 0.6 mm line is too thin to
   hit with a finger or a mouse at page scale. A filled shape is picked by
   its area instead of only by its outline. */
.cover-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 12px;
  vector-effect: non-scaling-stroke;
  pointer-events: stroke;
}

.cover-hit[data-fill="true"] {
  pointer-events: fill;
}

/* The stroke being drawn, before the controller answers with the line it
   keeps: an accent darker than the paper in both themes. */
.cover-live {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The keyboard Pen's crosshair, where the next point lands: the same
   accent, thin enough to read as a guide rather than ink. */
.cover-crosshair {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.4;
  stroke-linecap: round;
  opacity: 0.8;
}

/* A Shape tool's drag preview: the outline the drag would draw, dashed so
   it reads as a guide rather than ink until the controller keeps the Shape. */
.cover-shape-preview {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.6;
  stroke-dasharray: 1.5 1;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

/* A selected label's bend handle (#751): the pointer's grip on the curve,
   at the apex of its baseline, in the same accent as the selection it
   belongs to. It is a pointer affordance only; the panel's Bend field is the
   keyboard path. */
.cover-bend-handle {
  fill: var(--color-primary);
  fill-opacity: 0.2;
  stroke: var(--color-primary);
  stroke-width: 0.5;
  pointer-events: all;
  cursor: grab;
}

/* The curve a bend drag would draw, until the controller keeps it. */
.cover-bend-preview {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.4;
  stroke-dasharray: 1.5 1;
  stroke-linecap: round;
  pointer-events: none;
}

/* A selected Layer's transform handles (#795): its box, the grips, and the
   turn grip on its stalk. Their geometry is sized in page millimetres from
   the screen scale, so they keep their size on screen at every zoom; the
   strokes stay a pixel wide by not scaling, so a grip's edge is as crisp
   when zoomed in as the selection outline is. They mark and grip the Layer
   rather than paint it, so only the wider, invisible targets under them take
   a pointer. */
.cover-transform-box,
.cover-transform-stalk,
.cover-transform-handle {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

.cover-transform-handle {
  fill: var(--color-primary);
  fill-opacity: 0.2;
}

/* The grip under the pointer (#795) is the one a press would take, so it
   fills solid; the surface draws it larger too, in page millimetres. */
.cover-transform-handle[data-hovered="true"] {
  fill-opacity: 1;
}

/* A locked Layer cannot be resized or turned: its box is dashed, and a
   small padlock badge hangs on its corner instead of grips. */
.cover-transform[data-locked="true"] .cover-transform-box {
  stroke-dasharray: 4 3;
}

.cover-transform-lock {
  pointer-events: none;
}

.cover-transform-lock-body {
  fill: var(--color-primary);
}

.cover-transform-lock-shackle {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.cover-transform-hit {
  fill: transparent;
  stroke: none;
  pointer-events: all;
}

/* The box a resize started from (#795): dashed, so the author compares
   the old size with the live one. It guides rather than grips, so it
   never takes a pointer. */
.cover-transform-ghost {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  vector-effect: non-scaling-stroke;
  opacity: 0.6;
  pointer-events: none;
}

/* One tick at every 15° step while a Shift turn runs (#795), so the
   author sees where the snap will land. */
.cover-transform-tick {
  stroke: var(--color-primary);
  stroke-width: 1.5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

/* The readout chip beside the pointer during a drag (#795): the host's
   foreground as its surface and the page colour as its ink, so it reads
   in both themes over the Cover's own page. Its geometry is sized in page
   millimetres from the screen scale, like the handles. */
.cover-readout {
  pointer-events: none;
}

.cover-readout-chip {
  fill: var(--color-foreground);
  fill-opacity: 0.85;
}

.cover-readout-text {
  fill: var(--color-background);
}
`;
