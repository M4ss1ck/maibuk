// The messages between the Cover stage's drawing surface (`surface.tsx`) and
// its controller (`cover-controller.ts`), copied from the Maps Built-in
// Plugin's `plugins/maibuk-maps/frame-protocol.ts` (and the shape types it takes
// from `scene.ts`) under ADR 0044: the Cover ports the Map editor, and the host
// may not import a Plugin, so the two copies can drift; a fix in one should be
// checked against the other.
//
// What differs from the Maps copy, all of it the data layer:
// - Both ends run in one document, so the "port" is an in-process channel, and
//   the Maps-only messages are gone: fonts (Cover fonts are page fonts),
//   rasterize (Cover export rasterizes itself), and asset ingest and delivery
//   (a Cover Picture's bytes travel inside its markup).
// - A shape may be `markup`: a Cover Layer's own SVG as the export writes it
//   (`scene/svg.ts`), so the stage paints exactly what an export paints.
// - A label layout carries its alignment, since a Cover Label may sit left or
//   right of its point, where a Map Label is always centred.
//
// Every length is in page millimetres, as in Maps, so each constant the
// surface keeps (drag threshold, eraser reach, crosshair step) means the same
// thing on a Cover; `cover-frame-scene.ts` converts doc px at the boundary.

/** The box a move snaps to, in page millimetres, shared with the Maps editor. */
import type { SnapBox } from "@/lib/snap";

/** A point on the page, in millimetres. */
export type StagePoint = [number, number];

export type ShapeKind = "ellipse" | "rectangle" | "polygon";

/** The tool the surface honours. */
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

/** One path the surface strokes or fills, in page millimetres. */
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
  /** The shape only marks where its Layer can be picked, and paints no ink. */
  hitOnly?: true;
}

/** The path a piece of text follows, and the definitions id it is drawn under. */
export interface TextPathShape {
  id: string;
  d: string;
}

export interface TextHalo {
  color: string;
  width: number;
}

/** One piece of text the surface draws itself. The Cover draws its text as markup. */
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

/**
 * A Cover Layer's art as the export writes it, in doc px, with the scale that
 * puts it in page millimetres. The surface sets it once per change of `svg`,
 * so a drag that only moves the Layer's group never rebuilds its picture.
 */
export interface MarkupShape {
  kind: "markup";
  svg: string;
  /** Page millimetres per doc px. */
  scale: number;
  /**
   * A box Layer's doc-px translation, applied inside the scale: the surface
   * draws the markup at `scale(k) translate(dx dy)`. A box Layer's markup is
   * written with the Layer at the origin and placed by this offset, so a move
   * changes only the offset and never the markup string, which would make the
   * surface re-create its `<image>` (#1113). Lines, Fills and the background
   * keep absolute markup and send no offset.
   */
  offset?: [number, number];
}

export type SceneShape = LineShape | TextShape | MarkupShape;

/** Which grips a selection draws: four corners, all eight, or a Label's own set. */
export type ElementHandleSet = "corners" | "all" | "label";

/** The box a grip resizes or turns: its centre, size, and turn, in page millimetres. */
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
  /** The smallest width the controller keeps, in page millimetres. */
  minSize: number;
}

/** What the surface needs of a Cover Label: its baseline, its bend, and the type its text box edits in. */
export interface FrameLabelLayout {
  /** The first line's baseline point the text box seats on: the box's centre, or its left or right edge as `align` says. */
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
  /** The font's ascent and descent as fractions of `size` (per em), as in Maps. */
  ascent: number;
  descent: number;
  /** Where the lines sit against `x`: a Cover Label may align left or right. */
  align: "left" | "center" | "right";
  /** CSS font weight and style the text box types in. */
  weight: "normal" | "bold";
  italic: boolean;
}

/** One Cover Layer as the surface draws it. */
export interface FrameSceneElement {
  id: string;
  shapes: SceneShape[];
  filter: string | null;
  hidden: boolean;
  locked: boolean;
  selected: boolean;
  movable: boolean;
  /**
   * The axis-aligned box the Layer draws in, in page millimetres, with any
   * turn already flattened: the target and the moving box the surface snaps a
   * Select drag to. A Layer with nothing to align (a Fill, an empty Line)
   * sends none.
   */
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

/** Controller -> surface: the whole scene to draw, and the view. */
export interface FrameSceneMessage {
  kind: "scene";
  widthMm: number;
  heightMm: number;
  /** The page's solid colour; a gradient or picture background is the first markup element. */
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

/**
 * The in-process channel standing in for the Frame's MessagePort: the surface
 * posts with `postMessage` and the controller delivers scenes through
 * `onmessage`, the same two members the Maps surface uses, so its tests port
 * with a fake of the same shape.
 */
export interface StagePort {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: FrameToControllerMessage): void;
}
