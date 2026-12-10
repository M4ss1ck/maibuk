export type ImageAlignment = "left" | "center" | "right";

export const DEFAULT_IMAGE_ALIGNMENT: ImageAlignment = "left";

const ALIGNMENTS = new Set<string>(["left", "center", "right"]);
const PERCENT_WIDTH = /^\s*(\d+(?:\.\d+)?)%\s*$/;

export function imageAlignment(value: unknown): ImageAlignment {
  return typeof value === "string" && ALIGNMENTS.has(value)
    ? (value as ImageAlignment)
    : DEFAULT_IMAGE_ALIGNMENT;
}

export function imageWidthPercent(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(PERCENT_WIDTH);
  if (!match) return null;
  const width = Number(match[1]);
  return Number.isFinite(width) ? width : null;
}

export function imageFigureBox(attrs: { width?: unknown; alignment?: unknown }): {
  className: string;
  width: string | undefined;
} {
  const percent = imageWidthPercent(attrs.width);
  const alignment = imageAlignment(attrs.alignment);
  return percent === null
    ? { className: `editor-image-figure align-${alignment} natural-width`, width: undefined }
    : { className: `editor-image-figure align-${alignment}`, width: `${percent}%` };
}
