import type { MapAsset, MapAssetMime } from "./assets";
import { labelFontExtent, layoutLabel } from "./label-layout";
import type { LabelSizing, MapDocument, MapLabelElement, MapPoint, ShapeKind } from "./maps";
import { isShapeKind, labelFontFamily } from "./maps";
import {
  EMPTY_MAP_LIBRARY,
  canMove,
  elementTransform,
  type ElementTransform,
  type ElementTransformBox,
  type SceneContext,
  type SceneShape,
  sceneRender,
} from "./scene";
import { type MapStyleId, resolveColor, styleOf } from "./styles";

export type MapTool =
  | "select"
  | "hand"
  | "pencil"
  | "pen"
  | "bucket"
  | "area"
  | "eraser"
  | "insert"
  | "text"
  | ShapeKind;

export interface FrameSceneElement {
  id: string;
  shapes: SceneShape[];
  filter: string | null;
  hidden: boolean;
  locked: boolean;
  selected: boolean;
  movable: boolean;
  label?: FrameLabelLayout;
  transform?: FrameElementTransform;
}

export type FrameElementTransform = ElementTransform;

export interface TransformReadout {
  size: string;
  angle: string;
  shape: string;
  label: string;
}

export interface FrameLabelLayout {
  x: number;
  y: number;
  rotation: number;
  width: number;
  bend: number;
  text: string;
  lines: number;
  sizing: LabelSizing;
  font: string;
  fill: string;
  size: number;
  letterSpacing: number;
  lineHeight: number;
  ascent: number;
  descent: number;
}

export interface LabelEditorStrings {
  label: string;
  placeholder: string;
}

export interface PenDraftLabel {
  one: string;
  other: string;
}

export interface FrameSceneMessage {
  kind: "scene";
  widthMm: number;
  heightMm: number;
  background: string;
  elements: FrameSceneElement[];
  defs: string[];
  tool: MapTool;
  zoom: number;
  panX: number;
  panY: number;
  penLabel: PenDraftLabel;
  readout: TransformReadout;
  labelEditor: LabelEditorStrings;
  editLabel?: string;
}

export interface FrameFontMessage {
  kind: "font";
  family: string;
  bytes: ArrayBuffer;
}

export interface FrameAssetMessage {
  kind: "asset";
  id: string;
  mime: MapAssetMime;
  data: string;
}

export interface IngestAssetMessage {
  kind: "ingest-asset";
  requestId: number;
  mime: MapAssetMime;
  data: string;
}

export interface AssetIngestedMessage {
  kind: "asset-ingested";
  requestId: number;
  data: string;
  width: number;
  height: number;
  recolorable: boolean;
}

export interface IngestErrorMessage {
  kind: "ingest-error";
  requestId: number;
  reason: "invalid-image";
}

export type WorkerToFrameMessage =
  | FrameSceneMessage
  | FrameFontMessage
  | FrameRasterizeMessage
  | FrameAssetMessage
  | IngestAssetMessage;

export type RasterFormat = "png" | { jpeg: number };

export interface FrameRasterizeMessage {
  kind: "rasterize";
  requestId: number;
  svg: string;
  widthPx: number;
  heightPx: number;
  format: RasterFormat;
}

export interface FrameRasterizedMessage {
  kind: "rasterized";
  requestId: number;
  bytes: ArrayBuffer;
}

export interface FrameRasterizeErrorMessage {
  kind: "rasterized";
  requestId: number;
  error: string;
}

export interface FrameStrokeMessage {
  kind: "stroke";
  points: MapPoint[];
}

export interface FrameLineMessage {
  kind: "line";
  points: MapPoint[];
  curves: boolean[];
  closed: boolean;
}

export interface FrameAreaMessage {
  kind: "area";
  points: MapPoint[];
  curves: boolean[];
  freehand: boolean;
}

export interface FrameEraseMessage {
  kind: "erase";
  points: MapPoint[];
  radiusMm: number;
}

export interface FrameSelectMessage {
  kind: "select";
  id: string | null;
}

export interface FrameEditLabelMessage {
  kind: "editLabel";
  id: string;
}

export interface FrameLabelTextMessage {
  kind: "labelText";
  id: string;
  text: string;
}

export interface FrameShapeMessage {
  kind: "shape";
  shape: ShapeKind;
  start: MapPoint;
  end: MapPoint;
  constrain: boolean;
}

export interface FramePourMessage {
  kind: "pour";
  point: MapPoint;
}

export interface FrameInsertMessage {
  kind: "insert";
  point: MapPoint;
}

export interface FrameMoveMessage {
  kind: "move";
  id: string;
  dx: number;
  dy: number;
}

export interface FrameBendMessage {
  kind: "bendLabel";
  id: string;
  bend: number;
}

export interface FrameTransformMessage {
  kind: "transformElement";
  id: string;
  box: ElementTransformBox;
  size?: number;
}

export interface FrameZoomMessage {
  kind: "zoom";
  point: MapPoint;
  factor: number;
}

export interface FramePanMessage {
  kind: "pan";
  dx: number;
  dy: number;
}

export type FrameToWorkerMessage =
  | FrameStrokeMessage
  | FrameLineMessage
  | FrameAreaMessage
  | FrameEraseMessage
  | FrameSelectMessage
  | FrameEditLabelMessage
  | FrameLabelTextMessage
  | FrameShapeMessage
  | FramePourMessage
  | FrameInsertMessage
  | FrameMoveMessage
  | FrameBendMessage
  | FrameTransformMessage
  | FrameZoomMessage
  | FramePanMessage
  | FrameRasterizedMessage
  | FrameRasterizeErrorMessage
  | AssetIngestedMessage
  | IngestErrorMessage;

function isPoint(value: unknown): value is MapPoint {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    Number.isFinite(value[0]) &&
    typeof value[1] === "number" &&
    Number.isFinite(value[1])
  );
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isTransformBox(value: unknown): value is ElementTransformBox {
  if (typeof value !== "object" || value === null) return false;
  const box = value as Record<string, unknown>;
  return (
    typeof box.x === "number" &&
    Number.isFinite(box.x) &&
    typeof box.y === "number" &&
    Number.isFinite(box.y) &&
    isPositiveNumber(box.width) &&
    isPositiveNumber(box.height) &&
    typeof box.rotation === "number" &&
    Number.isFinite(box.rotation)
  );
}

export function parseFrameMessage(data: unknown): FrameToWorkerMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const message = data as Record<string, unknown>;
  if (message.kind === "stroke") {
    if (!Array.isArray(message.points) || !message.points.every(isPoint)) return null;
    return { kind: "stroke", points: message.points.map(([x, y]) => [x, y]) };
  }
  if (message.kind === "line") {
    if (!Array.isArray(message.points) || message.points.length < 2) return null;
    if (!message.points.every(isPoint)) return null;
    if (typeof message.closed !== "boolean") return null;
    const segments = message.points.length - 1 + (message.closed ? 1 : 0);
    if (
      !Array.isArray(message.curves) ||
      message.curves.length !== segments ||
      !message.curves.every((flag) => typeof flag === "boolean")
    ) {
      return null;
    }
    return {
      kind: "line",
      points: message.points.map(([x, y]) => [x, y]),
      curves: message.curves.map((flag) => flag === true),
      closed: message.closed,
    };
  }
  if (message.kind === "area") {
    if (!Array.isArray(message.points) || message.points.length < 2) return null;
    if (!message.points.every(isPoint)) return null;
    if (typeof message.freehand !== "boolean") return null;
    if (!Array.isArray(message.curves)) return null;
    const segments = message.freehand ? 0 : message.points.length;
    if (
      message.curves.length !== segments ||
      !message.curves.every((flag) => typeof flag === "boolean")
    ) {
      return null;
    }
    return {
      kind: "area",
      points: message.points.map(([x, y]) => [x, y]),
      curves: message.curves.map((flag) => flag === true),
      freehand: message.freehand,
    };
  }
  if (message.kind === "erase") {
    if (!Array.isArray(message.points) || message.points.length === 0) return null;
    if (!message.points.every(isPoint)) return null;
    if (
      typeof message.radiusMm !== "number" ||
      !Number.isFinite(message.radiusMm) ||
      message.radiusMm < 0
    ) {
      return null;
    }
    return {
      kind: "erase",
      points: message.points.map(([x, y]) => [x, y]),
      radiusMm: message.radiusMm,
    };
  }
  if (message.kind === "select") {
    if (message.id !== null && typeof message.id !== "string") return null;
    return { kind: "select", id: message.id };
  }
  if (message.kind === "editLabel") {
    if (typeof message.id !== "string") return null;
    return { kind: "editLabel", id: message.id };
  }
  if (message.kind === "labelText") {
    if (typeof message.id !== "string" || message.id === "") return null;
    if (typeof message.text !== "string") return null;
    return { kind: "labelText", id: message.id, text: message.text };
  }
  if (message.kind === "shape") {
    if (!isShapeKind(message.shape)) return null;
    if (!isPoint(message.start) || !isPoint(message.end)) return null;
    if (typeof message.constrain !== "boolean") return null;
    return {
      kind: "shape",
      shape: message.shape,
      start: [message.start[0], message.start[1]],
      end: [message.end[0], message.end[1]],
      constrain: message.constrain,
    };
  }
  if (message.kind === "pour") {
    if (!isPoint(message.point)) return null;
    return { kind: "pour", point: [message.point[0], message.point[1]] };
  }
  if (message.kind === "insert") {
    if (!isPoint(message.point)) return null;
    return { kind: "insert", point: [message.point[0], message.point[1]] };
  }
  if (message.kind === "move") {
    if (typeof message.id !== "string" || message.id === "") return null;
    if (typeof message.dx !== "number" || !Number.isFinite(message.dx)) return null;
    if (typeof message.dy !== "number" || !Number.isFinite(message.dy)) return null;
    return { kind: "move", id: message.id, dx: message.dx, dy: message.dy };
  }
  if (message.kind === "bendLabel") {
    if (typeof message.id !== "string" || message.id === "") return null;
    if (typeof message.bend !== "number" || !Number.isFinite(message.bend)) return null;
    return { kind: "bendLabel", id: message.id, bend: message.bend };
  }
  if (message.kind === "transformElement") {
    if (typeof message.id !== "string" || message.id === "") return null;
    if (!isTransformBox(message.box)) return null;
    if (message.size !== undefined && !isPositiveNumber(message.size)) return null;
    const box = {
      x: message.box.x,
      y: message.box.y,
      width: message.box.width,
      height: message.box.height,
      rotation: message.box.rotation,
    };
    return message.size === undefined
      ? { kind: "transformElement", id: message.id, box }
      : { kind: "transformElement", id: message.id, box, size: message.size };
  }
  if (message.kind === "zoom") {
    if (!isPoint(message.point)) return null;
    if (!isPositiveNumber(message.factor)) return null;
    return { kind: "zoom", point: [message.point[0], message.point[1]], factor: message.factor };
  }
  if (message.kind === "pan") {
    if (typeof message.dx !== "number" || !Number.isFinite(message.dx)) return null;
    if (typeof message.dy !== "number" || !Number.isFinite(message.dy)) return null;
    return { kind: "pan", dx: message.dx, dy: message.dy };
  }
  if (message.kind === "rasterized") {
    if (typeof message.requestId !== "number" || !Number.isFinite(message.requestId)) return null;
    if (message.bytes !== undefined) {
      if (!(message.bytes instanceof ArrayBuffer)) return null;
      if (message.error !== undefined) return null;
      return { kind: "rasterized", requestId: message.requestId, bytes: message.bytes };
    }
    if (typeof message.error === "string" && message.error !== "") {
      return { kind: "rasterized", requestId: message.requestId, error: message.error };
    }
    return null;
  }
  if (message.kind === "asset-ingested") {
    if (typeof message.requestId !== "number" || !Number.isFinite(message.requestId)) return null;
    if (typeof message.data !== "string" || message.data === "") return null;
    if (!isPositiveNumber(message.width) || !isPositiveNumber(message.height)) return null;
    if (typeof message.recolorable !== "boolean") return null;
    return {
      kind: "asset-ingested",
      requestId: message.requestId,
      data: message.data,
      width: message.width,
      height: message.height,
      recolorable: message.recolorable,
    };
  }
  if (message.kind === "ingest-error") {
    if (typeof message.requestId !== "number" || !Number.isFinite(message.requestId)) return null;
    if (message.reason !== "invalid-image") return null;
    return { kind: "ingest-error", requestId: message.requestId, reason: "invalid-image" };
  }
  return null;
}

export function assetMessage(asset: MapAsset): FrameAssetMessage {
  return { kind: "asset", id: asset.id, mime: asset.mime, data: asset.data };
}

export function rasterizeMessage(
  requestId: number,
  svg: string,
  size: { widthPx: number; heightPx: number },
  format: RasterFormat
): FrameRasterizeMessage {
  return {
    kind: "rasterize",
    requestId,
    svg,
    widthPx: size.widthPx,
    heightPx: size.heightPx,
    format,
  };
}

export function sceneMessage(
  map: Pick<MapDocument, "page" | "elements"> & { styleId?: string },
  view: {
    selectedId: string | null;
    tool: MapTool;
    zoom: number;
    panX: number;
    panY: number;
    penLabel: PenDraftLabel;
    readout: TransformReadout;
    labelEditor?: LabelEditorStrings;
    editLabel?: string | null;
  },
  context: SceneContext = {}
): FrameSceneMessage {
  const style = styleOf(map.styleId);
  const library = context.library ?? EMPTY_MAP_LIBRARY;
  const render = sceneRender(map.elements, map.page.widthMm, map.page.heightMm, style, context);
  return {
    kind: "scene",
    widthMm: map.page.widthMm,
    heightMm: map.page.heightMm,
    background: resolveColor(style, undefined, "water"),
    elements: map.elements.map((element, index) => {
      const transform =
        element.id === view.selectedId
          ? elementTransform(element, library, context.labelPlaceholder)
          : null;
      return {
        id: element.id,
        shapes: render.shapes[index],
        filter: render.filters[index],
        hidden: element.hidden,
        locked: element.locked,
        selected: element.id === view.selectedId,
        movable: !element.hidden && canMove(element),
        ...(element.kind === "label"
          ? { label: frameLabelLayout(element, style, context.labelPlaceholder) }
          : {}),
        ...(transform === null ? {} : { transform }),
      };
    }),
    defs: render.defs,
    tool: view.tool,
    zoom: view.zoom,
    panX: view.panX,
    panY: view.panY,
    penLabel: view.penLabel,
    readout: view.readout,
    labelEditor: view.labelEditor ?? { label: "", placeholder: "" },
    ...(view.editLabel === undefined || view.editLabel === null
      ? {}
      : { editLabel: view.editLabel }),
  };
}

function frameLabelLayout(
  element: MapLabelElement,
  style: MapStyleId,
  placeholder: string | undefined
): FrameLabelLayout {
  const layout = layoutLabel(element, placeholder);
  const extent = labelFontExtent(element.font);
  return {
    x: element.x,
    y: element.y,
    rotation: element.rotation,
    width: layout.width,
    bend: element.bend,
    text: element.text,
    lines: layout.lines.length,
    sizing: element.sizing,
    font: labelFontFamily(element.font),
    fill: resolveColor(style, element.color, "label"),
    size: element.size,
    letterSpacing: element.letterSpacing,
    lineHeight: layout.lineHeight,
    ascent: extent.ascent,
    descent: extent.descent,
  };
}
