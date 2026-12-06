import { createDefaultCanvasDocData } from "@/lib/canvas/defaultDoc";
import type { WidgetConsoleLevel } from "@/features/canvas/widgetShim";

export { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";

export type CanvasViewport = {
  x: number;
  y: number;
  zoom: number;
};

export type CanvasPosition = {
  x: number;
  y: number;
};

export type BaseCanvasNode = {
  id: string;
  position: CanvasPosition;
  /** A locked node refuses moves, resizes, turns, deletes, and edits; stored only when true */
  locked?: true;
};

export type LightweightCanvasNode = BaseCanvasNode & {
  kind: "text";
  html: string;
  textColor?: string;
  backgroundColor?: string;
  width?: number;
};

export type ReferenceCanvasNode = BaseCanvasNode & {
  kind: "reference";
  /** Where the target lives; "note" is the only source today. An unknown source is kept as is. */
  source: string;
  targetId: string;
  label?: string;
};

export type ImageCanvasNode = BaseCanvasNode & {
  kind: "image";
  /** The image embedded as a `data:image/` URL; never a hotlink. */
  src: string;
  /** Width in Canvas units. */
  width: number;
  /** Height in Canvas units. */
  height: number;
  alt?: string;
  fileName?: string;
};

/** The capabilities a Widget may ask for; all are denied unless granted. */
export type WidgetPermissions = {
  network: boolean;
  forms: boolean;
  modals: boolean;
  popups: boolean;
  downloads: boolean;
};

/** The bounds within which a Widget may be resized. */
export type WidgetFitLimits = {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
};

/** A line forwarded from a Widget's console; session-only, never part of the Canvas doc. */
export interface WidgetConsoleEntry {
  id: number;
  level: WidgetConsoleLevel;
  text: string;
}

/** A sandboxed HTML Widget drawn in a box of its stored size. */
export type WidgetCanvasNode = BaseCanvasNode & {
  kind: "widget";
  html: string;
  /** Width in Canvas units. */
  width: number;
  /** Height in Canvas units. */
  height: number;
  /** Whether the Widget's scripts run. */
  live: boolean;
  permissions: WidgetPermissions;
  fitLimits?: WidgetFitLimits;
  /** String-only key/value state owned by the Widget. */
  storage: Record<string, string>;
};

export type CanvasLabelSizing = "auto" | "fixed";

export type CanvasLabelWeight = "normal" | "bold";

export type CanvasLabelAlign = "left" | "center" | "right";

/** A Canvas Label, behaving as a Map Label does. */
export type LabelCanvasNode = BaseCanvasNode & {
  kind: "label";
  /** "\n" starts a line. */
  text: string;
  /** Font family, using the same names as the Cover Designer. */
  font: string;
  /** Font size in Canvas units; greater than 0. */
  size: number;
  color?: string;
  weight: CanvasLabelWeight;
  align: CanvasLabelAlign;
  sizing: CanvasLabelSizing;
  /** Wrap width when fixed; the starting width when auto; greater than 0. */
  width: number;
  /** Signed sagitta in Canvas units; only a one-line Label bends. */
  bend: number;
  /** Degrees clockwise about its center. */
  rotation: number;
};

export type LabelStylePatch = Partial<
  Pick<LabelCanvasNode, "font" | "size" | "color" | "weight" | "align" | "sizing" | "bend">
>;

/** Geometry a Label transform handle writes: its position, wrap width, scale, bend, or turn. */
export type LabelTransformPatch = {
  position?: CanvasPosition;
  width?: number;
  size?: number;
  bend?: number;
  rotation?: number;
};

export type CanvasNode =
  | LightweightCanvasNode
  | ReferenceCanvasNode
  | ImageCanvasNode
  | WidgetCanvasNode
  | LabelCanvasNode;

export type CanvasToolMode =
  | "select"
  | "pen"
  | "eraser"
  | "textBox"
  | "label"
  | "reference"
  | "image"
  | "widget";

/** The tools that place one item and then return to Select. */
export function isPlacementTool(mode: CanvasToolMode): boolean {
  return (
    mode === "textBox" ||
    mode === "label" ||
    mode === "reference" ||
    mode === "image" ||
    mode === "widget"
  );
}

/** A just-placed Text Box, and the revision it was placed at. */
export type PristineTextBox = { id: string; revision: number };

/** The swatches offered by the pen and Connection color pickers. */
export const CANVAS_COLOR_PRESETS = [
  "#ef4444",
  "#f59e0b",
  "#10b981",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
];

export const CONNECTION_WIDTHS = [1, 2, 4, 6] as const;

export type ConnectionWidth = (typeof CONNECTION_WIDTHS)[number];

export const DEFAULT_CONNECTION_WIDTH: ConnectionWidth = 1;

export const CONNECTION_LINE_STYLES = ["solid", "dashed", "dotted"] as const;

export type ConnectionLineStyle = (typeof CONNECTION_LINE_STYLES)[number];

/** A hovered swatch color, shown on a Connection before it is committed. */
export type EdgeColorPreview = { edgeId: string; color: string };

export type CanvasEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  label?: string;
  directed?: boolean;
  /** Stroke color; unset means the theme default. */
  color?: string;
  /** Stroke width; unset means DEFAULT_CONNECTION_WIDTH. */
  width?: ConnectionWidth;
  /** Stroke pattern; unset means solid. */
  lineStyle?: ConnectionLineStyle;
};

export type CanvasStroke = {
  id: string;
  points: CanvasPosition[];
  color: string;
  width: number;
};

export type CanvasDoc = {
  schemaVersion: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
  viewport: CanvasViewport;
};

export type Canvas = {
  id: string;
  title: string;
  doc: CanvasDoc;
  pinned: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
  contentUpdatedAt: number;
};

export type UpdateTextBoxPatch = Partial<
  Pick<LightweightCanvasNode, "html" | "textColor" | "backgroundColor" | "width">
>;

export type ResizeTextBoxInput = {
  position: CanvasPosition;
  width: number;
};

export type UpdateReferenceNodePatch = Partial<Pick<ReferenceCanvasNode, "targetId" | "label">>;

export type UpdateImageNodePatch = Partial<
  Pick<ImageCanvasNode, "src" | "width" | "height" | "alt" | "fileName" | "position">
>;

/** What the Canvas Image dialog is open for: placing an image, replacing one, or its alt text. */
export type CanvasImageDialogTarget =
  | { kind: "place"; position: CanvasPosition }
  | { kind: "replace"; nodeId: string }
  | { kind: "altText"; nodeId: string };

export type UpdateEdgePatch = Partial<
  Pick<
    CanvasEdge,
    "label" | "directed" | "sourceHandle" | "targetHandle" | "color" | "width" | "lineStyle"
  >
>;

export type CreateCanvasInput = {
  title?: string;
};

export type UpdateCanvasInput = {
  title?: string;
  pinned?: boolean;
  order?: number;
};

export type ReorderCanvasItem = {
  id: string;
  order: number;
};

export function createDefaultCanvasDoc(): CanvasDoc {
  return createDefaultCanvasDocData();
}
