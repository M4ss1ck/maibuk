/** How far apart a Label's lines sit, as a multiple of its cap size. */
export const LABEL_LINE_HEIGHT = 1.2;

/** The narrowest box a Label can have. */
export const MIN_LABEL_WIDTH = 1;

/** One line's drawn width, in the box's units. */
export type LabelMeasure = (line: string) => number;

/** What a Label is laid out from. */
export interface LabelLayoutInput {
  text: string;
  size: number;
  width: number;
  sizing: "auto" | "fixed";
}

/** A Label's lines and its box. */
export interface LabelLayout {
  /** The lines as drawn, first to last; an empty one draws nothing but keeps its place. */
  lines: string[];
  /** The box's width: the longest line for `auto`, the stored width for `fixed`. */
  width: number;
  /** The box's height: one cap size, and one line height for each line after the first. */
  height: number;
  /** How far apart the lines' baselines sit. */
  lineHeight: number;
  /** Whether the lines are the placeholder's, because the label has no text. */
  placeholder: boolean;
}

/** A line as the browser draws it: runs of whitespace as one space, none at either end. */
function collapsed(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

/**
 * One paragraph broken into lines no wider than `width`: words go on a line
 * while they fit, and a word wider than the box breaks between its letters,
 * so no line ever leaves the box. Every line keeps at least one character.
 */
function wrapParagraph(paragraph: string, width: number, measure: LabelMeasure): string[] {
  if (paragraph === "") return [""];
  const lines: string[] = [];
  let line = "";
  const push = (word: string) => {
    const joined = line === "" ? word : `${line} ${word}`;
    if (line === "" || measure(joined) <= width) {
      line = joined;
      return;
    }
    lines.push(line);
    line = word;
  };
  for (const word of paragraph.split(" ")) {
    if (measure(word) <= width) {
      push(word);
      continue;
    }
    // A word the box cannot hold starts its own lines and breaks by letter.
    if (line !== "") lines.push(line);
    line = "";
    for (const character of word) {
      if (line !== "" && measure(line + character) > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Lays one Label out. An `auto` label breaks only where the author pressed
 * Enter and is as wide as its longest line; a `fixed` one also wraps each
 * paragraph at its stored width. A label with no text lays out its
 * `placeholder` instead, when the caller gives one; with none, it is one empty
 * line.
 */
export function layoutLabel(
  label: LabelLayoutInput,
  measure: LabelMeasure,
  placeholder?: string
): LabelLayout {
  const isPlaceholder = label.text === "" && placeholder !== undefined && placeholder !== "";
  const source = isPlaceholder ? (placeholder ?? "") : label.text;
  const paragraphs = source.split("\n").map(collapsed);
  const lines =
    label.sizing === "fixed"
      ? paragraphs.flatMap((paragraph) => wrapParagraph(paragraph, label.width, measure))
      : paragraphs;
  const width =
    label.sizing === "fixed"
      ? label.width
      : Math.max(MIN_LABEL_WIDTH, ...lines.map((line) => measure(line)));
  const lineHeight = label.size * LABEL_LINE_HEIGHT;
  return {
    lines,
    width,
    height: label.size + (lines.length - 1) * lineHeight,
    lineHeight,
    placeholder: isPlaceholder,
  };
}

/** The one offscreen canvas context, created on first use and kept. */
let context: CanvasRenderingContext2D | null | undefined;

/** The shared canvas context, or null when there is no DOM or no 2d context. */
function canvasContext(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  return context;
}

/** Measures drawn lines on one cached offscreen canvas, or half an em per character without one. */
export function browserLabelMeasure(type: {
  font: string;
  size: number;
  weight: "normal" | "bold";
}): LabelMeasure {
  const ctx = canvasContext();
  if (ctx === null) return (line) => line.length * type.size * 0.5;
  return (line) => {
    ctx.font = `${type.weight} ${type.size}px "${type.font}"`;
    return ctx.measureText(line).width;
  };
}

/** A coordinate for an SVG path, with two decimals at most. */
function roundedPathCoordinate(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * The baseline a Canvas Label's text follows, as one quadratic SVG path in the
 * Label box's own coordinates: no rotation is applied, because the node is
 * turned by CSS. A quadratic reaches only half way to its control point, so the
 * control sits twice the bend off the chord and the apex sits `bend` units
 * above it. A positive bend bows toward the top; a bend of 0 leaves the control
 * on the chord, which draws straight.
 */
export function labelBendPath(width: number, bend: number, baseline: number): string {
  const controlX = width / 2;
  const controlY = baseline - 2 * bend;
  return `M ${roundedPathCoordinate(0)} ${roundedPathCoordinate(baseline)} Q ${roundedPathCoordinate(controlX)} ${roundedPathCoordinate(controlY)} ${roundedPathCoordinate(width)} ${roundedPathCoordinate(baseline)}`;
}

/** Under this bend, a dragged bend snaps straight. */
export const BEND_SNAP = 0.5;

/**
 * The inverse of `labelBendPath`: the bend a pointer at `point` asks for, as
 * the distance from the chord's line toward the Label's top. `(x, y)` is the
 * middle of the chord in Canvas coordinates, `rotation` is in degrees clockwise,
 * and the bend is rounded to a tenth, snapping under `BEND_SNAP` to straight.
 */
export function bendFromPoint(
  chord: { x: number; y: number; rotation: number },
  point: [number, number]
): number {
  const angle = (chord.rotation * Math.PI) / 180;
  const dx = point[0] - chord.x;
  const dy = point[1] - chord.y;
  // The Label's own frame turns clockwise with the page, so the distance toward
  // its top is the page offset projected on that turned normal.
  const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
  const rounded = Math.round(bend * 10) / 10;
  return Math.abs(rounded) < BEND_SNAP ? 0 : rounded;
}
