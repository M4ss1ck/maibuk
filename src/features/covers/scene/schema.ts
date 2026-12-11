export const COVER_SCHEMA_VERSION = 1;

export interface CoverScene {
  schemaVersion: number;
  doc: CoverDoc;
  background: Background;
  layers: Layer[];
}

export interface CoverDoc {
  width: number;
  height: number;
  dpi: number;
  bleed: number;
  safeMargin: number;
  presetId?: string;
}

export type GradientStop = { offset: number; color: string };

export type Paint =
  | { type: "solid"; color: string }
  | { type: "linear-gradient"; angle: number; stops: GradientStop[] }
  | { type: "radial-gradient"; cx: number; cy: number; r: number; stops: GradientStop[] };

export type Background =
  | { type: "solid"; color: string }
  | { type: "linear-gradient"; angle: number; stops: GradientStop[] }
  | { type: "radial-gradient"; cx: number; cy: number; r: number; stops: GradientStop[] }
  | { type: "image"; src: string; fit: "cover" | "contain" | "stretch"; opacity: number };

export interface LayerBase {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
}

export interface TextLayer extends LayerBase {
  type: "text";
  role: "title" | "subtitle" | "author" | "custom";
  text: string;
  font: {
    family: string;
    size: number;
    weight: "normal" | "bold";
    style: "normal" | "italic";
    letterSpacing: number;
    lineHeight: number;
  };
  align: "left" | "center" | "right";
  fill: Paint;
  stroke?: { color: string; width: number };
  shadow?: { color: string; blur: number; offsetX: number; offsetY: number };
  curve?: { type: "arc"; spread: number };
}

export interface ImageLayer extends LayerBase {
  type: "image";
  src: string;
  crop?: { x: number; y: number; width: number; height: number };
  filters?: { brightness: number; contrast: number; saturation: number; blur: number };
}

export interface ShapeLayer extends LayerBase {
  type: "shape";
  shape: "rect" | "ellipse" | "line";
  fill: Paint;
  stroke?: { color: string; width: number };
  radius?: number;
}

export type Layer = TextLayer | ImageLayer | ShapeLayer;

export const isTextLayer = (l: Layer): l is TextLayer => l.type === "text";
export const isImageLayer = (l: Layer): l is ImageLayer => l.type === "image";
export const isShapeLayer = (l: Layer): l is ShapeLayer => l.type === "shape";
