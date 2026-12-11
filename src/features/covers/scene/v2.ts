import type { Background, CoverDoc, Paint } from "@/features/covers/scene/schema";

export const COVER_V2_SCHEMA_VERSION = 2;

export interface CoverSceneV2 {
  schemaVersion: number;
  doc: CoverDoc;
  background: CoverBackground;
  images: Record<string, string>;
  layers: CoverLayer[];
}

export interface CoverPictureFilters {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
}

export type CoverBackground =
  | Exclude<Background, { type: "image" }>
  | {
      type: "image";
      image: string;
      fit: "cover" | "contain" | "stretch";
      opacity: number;
      filters?: CoverPictureFilters;
    };

export interface CoverStroke {
  color: string;
  width: number;
}

export interface CoverShadow {
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export interface CoverLayerBase {
  id: string;
  name: string;
  opacity: number;
  locked: boolean;
  hidden: boolean;
}

export interface CoverBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface CoverLabel extends CoverLayerBase, CoverBox {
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
  stroke?: CoverStroke;
  shadow?: CoverShadow;
}

export interface CoverPicture extends CoverLayerBase, CoverBox {
  kind: "picture";
  image: string;
  filters?: CoverPictureFilters;
}

export interface CoverShape extends CoverLayerBase, CoverBox {
  kind: "shape";
  shape: "rectangle" | "ellipse";
  cornerRadius: number;
  fill: Paint;
  stroke?: CoverStroke;
}

export interface CoverLineShape {
  kind: "ellipse" | "rectangle" | "polygon";
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
  sides: number;
  cornerRadius: number;
}

export interface CoverLine extends CoverLayerBase {
  kind: "line";
  points: [number, number][];
  closed: boolean;
  curves: boolean[];
  shape?: CoverLineShape;
  convertedFrom?: "ellipse" | "rectangle" | "polygon";
  stroke: CoverStroke;
}

export interface CoverFill extends CoverLayerBase {
  kind: "fill";
  anchor: [number, number];
  color: string;
}

export type CoverLayer = CoverLabel | CoverPicture | CoverShape | CoverLine | CoverFill;
export type CoverLayerKind = CoverLayer["kind"];
