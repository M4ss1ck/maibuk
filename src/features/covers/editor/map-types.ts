export type MapPoint = [number, number];
export interface MapElementBase {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
}
export interface MapLineElement extends MapElementBase {
  kind: "line";
  points: MapPoint[];
  style: LineStyleId;
  enclosesFills: boolean;
  closed: boolean;
  curves: boolean[];
  roughened: boolean;
  shape?: MapShape;
  convertedFrom?: ShapeKind;
  softEdge?: number;
  color?: string;
}
export interface MapFillContent {
  color?: string;
  texture?: TextureId;
  scatter?: MapFillScatter;
  customFill?: string;
}
export interface MapFillScatter {
  stamp: string;
  spacing: number;
  seed: number;
}
export interface MapFillOutline {
  points: MapPoint[];
  curves: boolean[];
  roughened: boolean;
}
export interface MapFillElement extends MapElementBase {
  kind: "fill";
  anchor: MapPoint;
  outline?: MapFillOutline;
  content: MapFillContent;
  softEdge?: number;
}

export const TEXTURE_IDS = ["grass", "sand", "marsh", "hatching", "dots"] as const;
export type TextureId = (typeof TEXTURE_IDS)[number];
export const STAMP_SCALE_UNITS = ["km", "mi"] as const;
export type StampScaleUnit = (typeof STAMP_SCALE_UNITS)[number];
export interface MapStampScale {
  unit: StampScaleUnit;
  span: number;
}
export interface MapStampTransform {
  x: number;
  y: number;
  size: number;
  rotation: number;
}
export interface MapStampElement extends MapElementBase {
  kind: "stamp";
  stampRef: string;
  transform: MapStampTransform;
  color?: string;
  scale?: MapStampScale;
}
export interface MapImageElement extends MapElementBase {
  kind: "image";
  assetRef: string;
  transform: MapStampTransform;
  opacity: number;
  exportable: boolean;
}
export const MAP_LABEL_FONTS = [
  "im-fell-english",
  "cinzel",
  "uncial-antiqua",
  "medieval-sharp",
] as const;

export type MapLabelFont = (typeof MAP_LABEL_FONTS)[number] | "pdf";
export const DEFAULT_LABEL_FONT: MapLabelFont = "im-fell-english";
export const DEFAULT_LABEL_WIDTH_MM = 55;
export const DEFAULT_LABEL_SIZE_MM = 6;
export const DEFAULT_LABEL_HALO_MM = 0.8;
export const LABEL_SIZINGS = ["auto", "fixed"] as const;
export type LabelSizing = (typeof LABEL_SIZINGS)[number];
export interface MapLabelElement extends MapElementBase {
  kind: "label";
  text: string;
  x: number;
  y: number;
  rotation: number;
  width: number;
  sizing: LabelSizing;
  bend: number;
  font: MapLabelFont;
  size: number;
  letterSpacing: number;
  color?: string;
  halo: number;
}
export const SHAPE_KINDS = ["ellipse", "rectangle", "polygon"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const MIN_SHAPE_SIZE_MM = 1;
export const DEFAULT_POLYGON_SIDES = 6;
export interface MapShape {
  kind: ShapeKind;
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
  sides: number;
  cornerRadius: number;
}
export const LINE_STYLE_IDS = ["coast", "river", "road", "border", "coastRipple", "plain"] as const;
export type LineStyleId = (typeof LINE_STYLE_IDS)[number];
export type MapElement =
  | MapLineElement
  | MapFillElement
  | MapStampElement
  | MapLabelElement
  | MapImageElement;
export function isAreaFill(
  element: MapElement
): element is MapFillElement & { outline: MapFillOutline } {
  return element.kind === "fill" && element.outline !== undefined;
}
export interface NewLabel {
  id: string;
  name: string;
  text: string;
  point: MapPoint;
  width?: number;
  sizing?: LabelSizing;
  bend?: number;
  rotation?: number;
  font?: MapLabelFont;
  size?: number;
  letterSpacing?: number;
  color?: string;
  halo?: number;
}
export function newLabel(input: NewLabel): MapLabelElement {
  return {
    id: input.id,
    kind: "label",
    name: input.name,
    hidden: false,
    locked: false,
    text: input.text,
    x: input.point[0],
    y: input.point[1],
    rotation: input.rotation ?? 0,
    width: input.width ?? DEFAULT_LABEL_WIDTH_MM,
    sizing: input.sizing ?? "auto",
    bend: input.bend ?? 0,
    font: input.font ?? DEFAULT_LABEL_FONT,
    size: input.size ?? DEFAULT_LABEL_SIZE_MM,
    letterSpacing: input.letterSpacing ?? 0,
    halo: input.halo ?? DEFAULT_LABEL_HALO_MM,
    ...(input.color === undefined ? {} : { color: input.color }),
  };
}
