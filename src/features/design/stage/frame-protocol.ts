import type { SnapBox } from "@/lib/snap";

export type StagePoint = [number, number];

export type ShapeKind = "ellipse" | "rectangle" | "polygon";

export type StageTool =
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

export type LabelSizing = "auto" | "fixed";

export interface LineShape {
  d: string;
  stroke: string | null;
  strokeWidth: number;
  dash: string | null;
  fill: string | null;
  fillRule?: "evenodd";
  opacity: number;
  transform?: string;
  clip?: string;
  hitOnly?: true;
}

export interface TextPathShape {
  id: string;
  d: string;
}

export interface TextHalo {
  color: string;
  width: number;
}

export interface TextShape {
  text: string;
  x: number;
  y: number;
  size: number;
  fill: string;
  font: string;
  anchor: "start" | "middle" | "end";
  transform?: string;
  path?: TextPathShape;
  letterSpacing?: number;
  halo?: TextHalo;
  placeholder?: true;
  opacity?: number;
  lines?: string[];
  lineHeight?: number;
  style?: string;
}

export interface MarkupShape {
  kind: "markup";
  svg: string;
  scale: number;
  offset?: [number, number];
}

export type SceneShape = LineShape | TextShape | MarkupShape;

export type ElementHandleSet = "corners" | "all" | "label";

export interface ElementTransformBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface ElementTransform {
  box: ElementTransformBox;
  handles: ElementHandleSet;
  minSize: number;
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
  align: "left" | "center" | "right";
  weight: "normal" | "bold";
  italic: boolean;
}

export interface FrameSceneElement {
  id: string;
  shapes: SceneShape[];
  filter: string | null;
  hidden: boolean;
  locked: boolean;
  selected: boolean;
  movable: boolean;
  bounds?: SnapBox;
  label?: FrameLabelLayout;
  transform?: ElementTransform;
}

export interface TransformReadout {
  size: string;
  angle: string;
  shape: string;
  label: string;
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
  tool: StageTool;
  zoom: number;
  panX: number;
  panY: number;
  penLabel: PenDraftLabel;
  readout: TransformReadout;
  labelEditor: LabelEditorStrings;
  editLabel?: string;
}

export interface FrameStrokeMessage {
  kind: "stroke";
  points: StagePoint[];
}

export interface FrameLineMessage {
  kind: "line";
  points: StagePoint[];
  curves: boolean[];
  closed: boolean;
}

export interface FrameAreaMessage {
  kind: "area";
  points: StagePoint[];
  curves: boolean[];
  freehand: boolean;
}

export interface FrameEraseMessage {
  kind: "erase";
  points: StagePoint[];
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
  start: StagePoint;
  end: StagePoint;
  constrain: boolean;
}

export interface FramePourMessage {
  kind: "pour";
  point: StagePoint;
}

export interface FrameInsertMessage {
  kind: "insert";
  point: StagePoint;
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
  point: StagePoint;
  factor: number;
}

export interface FramePanMessage {
  kind: "pan";
  dx: number;
  dy: number;
}

export type FrameToControllerMessage =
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
  | FramePanMessage;

export interface StagePort {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: FrameToControllerMessage): void;
}
