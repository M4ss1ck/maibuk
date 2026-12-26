import type { Background, DesignDoc, Paint } from "@/features/design/scene/paint-types";

export const FABRIC_LINE_HEIGHT_FACTOR = 1.13;
export const DESIGN_SCHEMA_VERSION = 2;

export interface DesignScene {
  schemaVersion: number;
  doc: DesignDoc;
  background: DesignBackground;
  images: Record<string, string>;
  layers: DesignLayer[];
}

export interface DesignPictureFilters {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
}

export type DesignBackground =
  | Exclude<Background, { type: "image" }>
  | {
      type: "image";
      image: string;
      fit: "cover" | "contain" | "stretch";
      opacity: number;
      filters?: DesignPictureFilters;
    };

export interface DesignStroke {
  color: string;
  width: number;
}

export interface DesignShadow {
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export interface DesignLayerBase {
  id: string;
  name: string;
  opacity: number;
  locked: boolean;
  hidden: boolean;
}

export interface DesignBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface DesignLabel extends DesignLayerBase, DesignBox {
  kind: "label";
  text: string;
  font: string;
  size: number;
  weight: "normal" | "bold";
  italic: boolean;
  align: "left" | "center" | "right";
  letterSpacing: number;
  lineHeight: number;
  sizing: "auto" | "fixed";
  bend: number;
  fill: Paint;
  stroke?: DesignStroke;
  shadow?: DesignShadow;
  list?: "bullet" | "number";
}

export interface DesignPicture extends DesignLayerBase, DesignBox {
  kind: "picture";
  image: string;
  filters?: DesignPictureFilters;
}

export interface DesignShape extends DesignLayerBase, DesignBox {
  kind: "shape";
  shape: "rectangle" | "ellipse";
  cornerRadius: number;
  fill: Paint;
  stroke?: DesignStroke;
}

export interface DesignLineShape {
  kind: "ellipse" | "rectangle" | "polygon";
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
  sides: number;
  cornerRadius: number;
}

export interface DesignLine extends DesignLayerBase {
  kind: "line";
  points: [number, number][];
  closed: boolean;
  curves: boolean[];
  shape?: DesignLineShape;
  convertedFrom?: "ellipse" | "rectangle" | "polygon";
  stroke: DesignStroke;
}

export interface DesignFill extends DesignLayerBase {
  kind: "fill";
  anchor: [number, number];
  color: string;
}

export interface DesignMedia extends DesignLayerBase, DesignBox {
  kind: "media";
  media: string;
  mediaType: "video" | "audio";
  mime: string;
  size: number;
  duration: number | null;
  poster: string | null;
  loop: boolean;
  muted: boolean;
  volume: number;
  trimStart: number;
  trimEnd: number | null;
  controls: boolean;
  acrossSlides: boolean;
}

export type DesignLayer =
  DesignLabel | DesignPicture | DesignShape | DesignLine | DesignFill | DesignMedia;
export type DesignLayerKind = DesignLayer["kind"];

export const DESIGN_LAYER_KINDS: readonly DesignLayerKind[] = [
  "label",
  "picture",
  "shape",
  "line",
  "fill",
  "media",
];
