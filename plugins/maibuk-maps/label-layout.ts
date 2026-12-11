import { bundledFontBytes } from "./font-bytes";
import {
  type LabelSizing,
  type MapLabelElement,
  type MapLabelFont,
  MIN_LABEL_WIDTH_MM,
  MAP_LABEL_FONT_FAMILIES,
} from "./maps";
import { type FontMetrics, readFontMetrics } from "./ttf-metrics";

export const LABEL_LINE_HEIGHT = 1.2;

export const LABEL_TEXT_STYLE = "font-kerning:none;font-variant-ligatures:none";

const PDF_FONT_ADVANCE_EM = 0.5;
const PDF_FONT_ASCENT_EM = 0.8;
const PDF_FONT_DESCENT_EM = 0.2;

const metricsByFont = new Map<MapLabelFont, FontMetrics | null>();

function fontMetrics(font: MapLabelFont): FontMetrics | null {
  if (font === "pdf") return null;
  const known = metricsByFont.get(font);
  if (known !== undefined) return known;
  const bytes = bundledFontBytes(MAP_LABEL_FONT_FAMILIES[font]);
  const metrics = bytes === null ? null : readFontMetrics(bytes);
  metricsByFont.set(font, metrics);
  return metrics;
}

export interface LabelFontExtent {
  ascent: number;
  descent: number;
}

export function labelFontExtent(font: MapLabelFont): LabelFontExtent {
  const metrics = fontMetrics(font);
  if (metrics === null) return { ascent: PDF_FONT_ASCENT_EM, descent: PDF_FONT_DESCENT_EM };
  return {
    ascent: metrics.ascender / metrics.unitsPerEm,
    descent: -metrics.descender / metrics.unitsPerEm,
  };
}

export type LabelType = Pick<MapLabelElement, "font" | "size" | "letterSpacing">;

export function lineWidth(line: string, type: LabelType): number {
  const metrics = fontMetrics(type.font);
  let width = 0;
  for (const character of line) {
    const advance =
      metrics === null
        ? PDF_FONT_ADVANCE_EM
        : metrics.advance(character.codePointAt(0) ?? 0) / metrics.unitsPerEm;
    width += advance * type.size + type.letterSpacing;
  }
  return width;
}

function collapsed(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function wrapParagraph(paragraph: string, width: number, type: LabelType): string[] {
  if (paragraph === "") return [""];
  const lines: string[] = [];
  let line = "";
  const push = (word: string) => {
    const joined = line === "" ? word : `${line} ${word}`;
    if (line === "" || lineWidth(joined, type) <= width) {
      line = joined;
      return;
    }
    lines.push(line);
    line = word;
  };
  for (const word of paragraph.split(" ")) {
    if (lineWidth(word, type) <= width) {
      push(word);
      continue;
    }
    if (line !== "") lines.push(line);
    line = "";
    for (const character of word) {
      if (line !== "" && lineWidth(line + character, type) > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

export interface LabelLayout {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
  placeholder: boolean;
}

export type LabelLayoutInput = Pick<
  MapLabelElement,
  "text" | "font" | "size" | "letterSpacing" | "width"
> & { sizing: LabelSizing };

export function layoutLabel(label: LabelLayoutInput, placeholder?: string): LabelLayout {
  const isPlaceholder = label.text === "" && placeholder !== undefined && placeholder !== "";
  const source = isPlaceholder ? (placeholder ?? "") : label.text;
  const paragraphs = source.split("\n").map(collapsed);
  const lines =
    label.sizing === "fixed"
      ? paragraphs.flatMap((paragraph) => wrapParagraph(paragraph, label.width, label))
      : paragraphs;
  const width =
    label.sizing === "fixed"
      ? label.width
      : Math.max(MIN_LABEL_WIDTH_MM, ...lines.map((line) => lineWidth(line, label)));
  const lineHeight = label.size * LABEL_LINE_HEIGHT;
  return {
    lines,
    width,
    height: label.size + (lines.length - 1) * lineHeight,
    lineHeight,
    placeholder: isPlaceholder,
  };
}
