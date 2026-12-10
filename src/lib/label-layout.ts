export const LABEL_LINE_HEIGHT = 1.2;

export const MIN_LABEL_WIDTH = 1;

export type LabelMeasure = (line: string) => number;

export interface LabelLayoutInput {
  text: string;
  size: number;
  width: number;
  sizing: "auto" | "fixed";
}

export interface LabelLayout {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
  placeholder: boolean;
}

function collapsed(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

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

let context: CanvasRenderingContext2D | null | undefined;

function canvasContext(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  return context;
}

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

function roundedPathCoordinate(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function labelBendPath(width: number, bend: number, baseline: number): string {
  const controlX = width / 2;
  const controlY = baseline - 2 * bend;
  return `M ${roundedPathCoordinate(0)} ${roundedPathCoordinate(baseline)} Q ${roundedPathCoordinate(controlX)} ${roundedPathCoordinate(controlY)} ${roundedPathCoordinate(width)} ${roundedPathCoordinate(baseline)}`;
}

export const BEND_SNAP = 0.5;

export function bendFromPoint(
  chord: { x: number; y: number; rotation: number },
  point: [number, number]
): number {
  const angle = (chord.rotation * Math.PI) / 180;
  const dx = point[0] - chord.x;
  const dy = point[1] - chord.y;
  const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
  const rounded = Math.round(bend * 10) / 10;
  return Math.abs(rounded) < BEND_SNAP ? 0 : rounded;
}
