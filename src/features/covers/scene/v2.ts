// Cover scene version 2 (ADR 0044): the scene the SVG Cover Designer draws and
// edits. Version 1 (`schema.ts`) stays for the Fabric designer while the switch
// is off; `migrate-v2.ts` brings every older Cover forward on read.
//
// Coordinates are doc px at `doc.dpi`, top-left origin. A boxed Layer turns
// about its box centre, unlike v1, which Fabric turned about the top-left.

import type { Background, CoverDoc, Paint } from "@/features/covers/scene/schema";

export const COVER_V2_SCHEMA_VERSION = 2;

export interface CoverSceneV2 {
  schemaVersion: number; // = COVER_V2_SCHEMA_VERSION
  doc: CoverDoc;
  background: Background;
  layers: CoverLayer[]; // bottom-to-top paint order
}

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
  opacity: number; // 0..1
  locked: boolean;
  hidden: boolean;
}

/** A box: top-left corner and size in doc px, turned `rotation` degrees clockwise about its centre. */
export interface CoverBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/**
 * A Cover Label: text that behaves as a Canvas Label does. `x`, `y` is the
 * box's top-left; `height` is the last laid-out height, kept so the turn centre
 * is stable without measuring. An `auto` Label's box follows its text; a
 * `fixed` one wraps at `width`. `bend` is the signed sagitta of a one-line
 * Label's baseline, toward the top of the page when positive.
 */
export interface CoverLabel extends CoverLayerBase, CoverBox {
  kind: "label";
  text: string; // "\n" starts a line
  font: string; // family
  size: number; // px
  weight: "normal" | "bold";
  italic: boolean;
  align: "left" | "center" | "right";
  letterSpacing: number; // px
  lineHeight: number; // multiple of size
  sizing: "auto" | "fixed";
  bend: number;
  fill: Paint;
  stroke?: CoverStroke;
  shadow?: CoverShadow;
}

/** A Cover Picture: an image the author can move, resize, and turn. */
export interface CoverPicture extends CoverLayerBase, CoverBox {
  kind: "picture";
  src: string; // data URL
  filters?: { brightness: number; contrast: number; saturation: number; blur: number };
}

export interface CoverShape extends CoverLayerBase, CoverBox {
  kind: "shape";
  shape: "rectangle" | "ellipse";
  cornerRadius: number; // rectangle only
  fill: Paint;
  stroke?: CoverStroke;
}

/** A plain line through `points` (doc px). */
export interface CoverLine extends CoverLayerBase {
  kind: "line";
  points: [number, number][];
  stroke: CoverStroke;
}

export type CoverLayer = CoverLabel | CoverPicture | CoverShape | CoverLine;
export type CoverLayerKind = CoverLayer["kind"];
