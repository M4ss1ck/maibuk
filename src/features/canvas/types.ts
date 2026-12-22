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
  source: string;
  targetId: string;
  label?: string;
};

export type ImageCanvasNode = BaseCanvasNode & {
  kind: "image";
  src: string;
  width: number;
  height: number;
  alt?: string;
  fileName?: string;
};

export type WidgetPermissions = {
  network: boolean;
  forms: boolean;
  modals: boolean;
  popups: boolean;
  downloads: boolean;
};

export type WidgetFitLimits = {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
};

export interface WidgetConsoleEntry {
  id: number;
  level: WidgetConsoleLevel;
  text: string;
}

export type WidgetCanvasNode = BaseCanvasNode & {
  kind: "widget";
  html: string;
  width: number;
  height: number;
  live: boolean;
  permissions: WidgetPermissions;
  fitLimits?: WidgetFitLimits;
  storage: Record<string, string>;
};

export type CanvasLabelSizing = "auto" | "fixed";

export type CanvasLabelWeight = "normal" | "bold";

export type CanvasLabelAlign = "left" | "center" | "right";

export type LabelCanvasNode = BaseCanvasNode & {
  kind: "label";
  text: string;
  font: string;
  size: number;
  color?: string;
  weight: CanvasLabelWeight;
  align: CanvasLabelAlign;
  sizing: CanvasLabelSizing;
  width: number;
  bend: number;
  rotation: number;
};

export type LabelStylePatch = Partial<
  Pick<LabelCanvasNode, "font" | "size" | "color" | "weight" | "align" | "sizing" | "bend">
>;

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

export function isPlacementTool(mode: CanvasToolMode): boolean {
  return (
    mode === "textBox" ||
    mode === "label" ||
    mode === "reference" ||
    mode === "image" ||
    mode === "widget"
  );
}

export type PristineTextBox = { id: string; revision: number };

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

export type EdgeColorPreview = { edgeId: string; color: string };

export type CanvasEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  label?: string;
  directed?: boolean;
  color?: string;
  width?: ConnectionWidth;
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

export const CANVAS_FILE_ITEM_KINDS = [
  "text",
  "label",
  "reference",
  "image",
  "widget",
  "connection",
  "drawing",
  "unknown",
] as const;

export type CanvasFileItemKind = (typeof CANVAS_FILE_ITEM_KINDS)[number];

export type CanvasFileItemCounts = Partial<Record<CanvasFileItemKind, number>>;

export type Canvas = {
  id: string;
  title: string;
  doc: CanvasDoc;
  pinned: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
  contentUpdatedAt: number;
  sizeBytes: number;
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
  doc?: CanvasDoc;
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
