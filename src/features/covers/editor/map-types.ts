/**
 * The Map declarations the pure Cover editor copies need (ADR 0044).
 * Copied from plugins/maibuk-maps/maps.ts and textures.ts; check a fix against the other copy.
 */

/** A point on the page, in millimetres from its top-left corner. */
export type MapPoint = [number, number];
/**
 * What every element shares. A kind's own fields (points, anchor, stamp, text,
 * asset) arrive with the ticket that draws it; z-order is array order.
 */
export interface MapElementBase {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
}
/** A Map Line: the points a Pencil stroke was simplified to (#745), and its line style (#746). */
export interface MapLineElement extends MapElementBase {
  kind: "line";
  points: MapPoint[];
  /** What the line is: a coast, a river, a road, a border, a ripple, or plain ink. */
  style: LineStyleId;
  /** Whether the area the line encloses takes the Fills of the Map. */
  enclosesFills: boolean;
  /** Whether the last point joins back to the first. */
  closed: boolean;
  /** One flag per segment: `true` curves it, `false` draws it straight. */
  curves: boolean[];
  /** Whether the line is drawn with the rough ink look. */
  roughened: boolean;
  /**
   * The exact Shape the line is, when it is one (#747). `points` and `curves`
   * then hold the outline its numbers draw, so render, erase, and fills read
   * them unchanged; the outline is always recomputed from here, never edited.
   */
  shape?: MapShape;
  /** The Shape kind a line was, once the Eraser or Roughen made it point by point. */
  convertedFrom?: ShapeKind;
  /** How far the line's edge fades out, in page millimetres; absent or 0 draws a sharp edge. */
  softEdge?: number;
  /**
   * The ink it draws in: a Map Style role name, which follows the Style, or a
   * `#rrggbb` override; absent uses the line's default role.
   */
  color?: string;
}
/** What covers a Fill's area: its colour, its texture, or the Stamps it scatters. */
export interface MapFillContent {
  /**
   * The flat colour, under a texture or a scatter when the Fill has one of
   * them: a Map Style role name or a `#rrggbb` override.
   */
  color?: string;
  /** The texture painted over the area, from `textures.ts`. */
  texture?: TextureId;
  /** The Stamps scattered over the area. */
  scatter?: MapFillScatter;
  /** The Custom Fill covering the area, by its id in the Library's `custom-fills`. */
  customFill?: string;
}
/** The Stamp a Fill scatters over its area, how far apart the Stamps sit, and the seed that places them. */
export interface MapFillScatter {
  /** The `stampRef` of the one kind of Stamp scattered over the area. */
  stamp: string;
  /** The smallest distance between two scattered Stamps, in page millimetres; each Stamp draws this wide. */
  spacing: number;
  /** The seed the points are sampled from, so the same Fill scatters the same way each render. */
  seed: number;
}
/**
 * An Area Fill's own outline (#750): the closed area it covers instead of the
 * face its anchor sits in. `points`, `curves`, and `roughened` read exactly as a
 * Map Line's, with one flag per segment and the closing segment included, so
 * `curves.length` is `points.length`, and the first point is not repeated.
 */
export interface MapFillOutline {
  points: MapPoint[];
  curves: boolean[];
  roughened: boolean;
}
/**
 * A Fill (#748, #750): what covers one area of the Map. It is an Area Fill when
 * it carries an `outline`, covering that outline and never stroked; otherwise it
 * is a Bucket Fill, covering the face its anchor lies in and following that face
 * when the Map Lines around it move.
 */
export interface MapFillElement extends MapElementBase {
  kind: "fill";
  /** The point the Fill sits on: a Bucket Fill's face, and an Area Fill's selection point. */
  anchor: MapPoint;
  /** The Area Fill's own outline; a Bucket Fill carries none. */
  outline?: MapFillOutline;
  /** What covers the area: a colour, a texture, scattered Stamps, or any combination. */
  content: MapFillContent;
  /** How far the Fill's edge fades out, in page millimetres; absent or 0 draws a sharp edge. */
  softEdge?: number;
}

/** Every base texture a Fill's content can take. */
export const TEXTURE_IDS = ["grass", "sand", "marsh", "hatching", "dots"] as const;
export type TextureId = (typeof TEXTURE_IDS)[number];
/** The units a scale bar reads in. */
export const STAMP_SCALE_UNITS = ["km", "mi"] as const;
export type StampScaleUnit = (typeof STAMP_SCALE_UNITS)[number];
/**
 * A scale bar's reading: the distance the Map page's full width stands for, in
 * `unit`. Only the scale bar Stamp carries one.
 */
export interface MapStampScale {
  unit: StampScaleUnit;
  span: number;
}
/** Where a Stamp sits and how big it is: its centre in page millimetres, its art box's width, and its turn in degrees. */
export interface MapStampTransform {
  x: number;
  y: number;
  size: number;
  rotation: number;
}
/**
 * A Stamp: one picture at one spot on the page (#749). Its art comes from the
 * built-in set by `stampRef`, `base:<id>`, or from a Custom Stamp's image; an
 * art part with no colour of its own draws in `color`.
 */
export interface MapStampElement extends MapElementBase {
  kind: "stamp";
  /** The art it draws, such as `base:marker`; a ref this build does not know draws nothing. */
  stampRef: string;
  transform: MapStampTransform;
  /** The ink a one-colour part of the art takes: a role name or a `#rrggbb` override. */
  color?: string;
  /** The scale bar's reading; no other Stamp carries one. */
  scale?: MapStampScale;
}
/**
 * A Map Image: an uploaded picture at one spot on the page (#756). `assetRef`
 * names the Library asset it draws, by its own id; its `transform` centres the
 * picture the way a Stamp's does, with `size` its width in page millimetres.
 * `opacity` fades it, and `exportable` decides whether an export and a Place
 * include it.
 */
export interface MapImageElement extends MapElementBase {
  kind: "image";
  /** The Library asset it draws, by the asset's own id. */
  assetRef: string;
  transform: MapStampTransform;
  /** How strongly it draws, from `MIN_IMAGE_OPACITY` to `MAX_IMAGE_OPACITY`. */
  opacity: number;
  /** Whether an export and a Place draw it; false keeps it in the editor only. */
  exportable: boolean;
}
/**
 * The bundled fonts a Map Label can take, by id (#751); every one is a SIL OFL
 * face the Plugin ships, so the Frame and an export draw the same letterforms
 * with nothing loaded from the network.
 */
export const MAP_LABEL_FONTS = [
  "im-fell-english",
  "cinzel",
  "uncial-antiqua",
  "medieval-sharp",
] as const;

/** The font ids a Map Label takes: the bundled ones, plus `pdf` for the author's PDF Font. */
export type MapLabelFont = (typeof MAP_LABEL_FONTS)[number] | "pdf";
/** The font a new Map Label takes, and the one an id this build does not know reads as. */
export const DEFAULT_LABEL_FONT: MapLabelFont = "im-fell-english";
/**
 * The baseline a new Map Label starts with, in page millimetres: wide enough
 * for its default prompt to render without either end falling off the baseline.
 */
export const DEFAULT_LABEL_WIDTH_MM = 55;
/** The cap size a new Map Label starts at, in page millimetres. */
export const DEFAULT_LABEL_SIZE_MM = 6;
/** The halo a new Map Label starts with, as a stroke width in page millimetres. */
export const DEFAULT_LABEL_HALO_MM = 0.8;
/**
 * How a Map Label's box takes its width (#800), as a design tool's text box
 * does: `auto` follows the text, so each line is as long as its words and only
 * Enter starts a new one; `fixed` keeps `width` and wraps the text inside it,
 * so the box grows down instead.
 */
export const LABEL_SIZINGS = ["auto", "fixed"] as const;
export type LabelSizing = (typeof LABEL_SIZINGS)[number];
/**
 * A Map Label (#751): a name written on the Map. Its first line runs along a
 * baseline centred on (x, y) and turned by `rotation`, and each further line
 * sits one line height below it (#800); `bend` lifts the middle of a one-line
 * label's baseline toward the top of the page, so a name can arch over the
 * land it names.
 */
export interface MapLabelElement extends MapElementBase {
  kind: "label";
  /** The name as the author wrote it; `\n` starts a new line (#800). */
  text: string;
  /** The centre of the baseline, in page millimetres. */
  x: number;
  y: number;
  /** How far the baseline turns, in degrees clockwise about (x, y). */
  rotation: number;
  /**
   * The box's width in page millimetres, which a `fixed` label wraps its text
   * inside. An `auto` label's box follows its text instead, and keeps this
   * only as the width a switch to `fixed` starts from.
   */
  width: number;
  /** Whether the box follows the text or wraps it at `width` (#800). */
  sizing: LabelSizing;
  /**
   * The signed sagitta of the baseline, in page millimetres: how far its middle
   * leaves the chord, toward the top of the page when positive.
   */
  bend: number;
  /** The font id it draws in, from `MAP_LABEL_FONTS`, or `pdf` for the PDF Font. */
  font: MapLabelFont;
  /** The cap size, which is the text's font size, in page millimetres. */
  size: number;
  /** The room each letter takes beyond its own width, in page millimetres. */
  letterSpacing: number;
  /** The ink it draws in; absent draws the map ink. */
  color?: string;
  /** The halo behind the text, as a stroke width in page millimetres; 0 draws none. */
  halo: number;
}
/** The exact Shapes a Map Line can be (#747). */
export const SHAPE_KINDS = ["ellipse", "rectangle", "polygon"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** The smallest Shape a drag draws, on either side, in page millimetres. */
export const MIN_SHAPE_SIZE_MM = 1;
/** The sides a new polygon takes, and the range a polygon keeps. */
export const DEFAULT_POLYGON_SIDES = 6;
/**
 * An exact Shape a Map Line carries (#747): its outline is drawn from these
 * numbers alone, so a resize or a turn never loses it to rounding. Points are
 * page millimetres, and the angle is degrees clockwise about (cx, cy).
 */
export interface MapShape {
  kind: ShapeKind;
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
  /** A polygon's side count, from `MIN_POLYGON_SIDES` to `MAX_POLYGON_SIDES`. */
  sides: number;
  /** A rectangle's corner radius in page millimetres, up to half its shorter side. */
  cornerRadius: number;
}
/** The line styles a Map Line can take (#746); the render primitives arrive with the Frame slice. */
export const LINE_STYLE_IDS = ["coast", "river", "road", "border", "coastRipple", "plain"] as const;
export type LineStyleId = (typeof LINE_STYLE_IDS)[number];
/** Every Element kind, each with its own geometry and fields. */
export type MapElement =
  | MapLineElement
  | MapFillElement
  | MapStampElement
  | MapLabelElement
  | MapImageElement;
/**
 * Whether an Element is a Fill that covers its own outline (#750), rather than
 * the face its anchor sits in: no move of a Map Line carries it along.
 */
export function isAreaFill(
  element: MapElement
): element is MapFillElement & { outline: MapFillOutline } {
  return element.kind === "fill" && element.outline !== undefined;
}
/** A new Map Label's fields; its id and name belong to whoever places it. */
export interface NewLabel {
  id: string;
  name: string;
  /** The name to write, in the caller's language: the model supplies no wording. */
  text: string;
  /** The centre of the baseline. */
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
/**
 * A Map Label writing `text` along a baseline centred on `point`: upright and
 * straight, its box following its text (#800), with a halo, in the bundled IM
 * Fell English. A switch to a fixed box starts it 55 mm wide.
 */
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
