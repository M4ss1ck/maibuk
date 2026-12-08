// Cover scene v2 as standalone SVG, and the canvas raster path built from it.
// The geometry and paint mirror the Fabric designer: the same stops, fills,
// strokes, filters, and Fabric's text baselines and box-centre rotations.

import type { Face } from "@/features/covers/editor/faces";
import { linePath } from "@/features/covers/editor/geometry";
import { coverFillFaces } from "@/features/covers/editor/map-bridge";
import { ensureFontsLoaded } from "@/features/covers/scene/fonts";
import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/covers/scene/migrate-v2";
import { linearGradientCoords, sortStops } from "@/features/covers/scene/paint";
import type { Paint } from "@/features/covers/scene/schema";
import {
  type CoverFill,
  type CoverLabel,
  type CoverLayer,
  type CoverPicture,
  type CoverPictureFilters,
  type CoverSceneV2,
} from "@/features/covers/scene/v2";
import { layoutLabel, labelBendPath, type LabelMeasure } from "@/lib/label-layout";

/** Fabric's line-height factor, shared with the v1 migration. */
export { FABRIC_LINE_HEIGHT_FACTOR };
/** How far below a label's box top Fabric puts its first baseline, in font sizes. */
export const FABRIC_BASELINE_FACTOR = 0.879;

/** Font metrics for one Cover Label. */
export type CoverMeasure = (label: CoverLabel) => LabelMeasure;

/** The one offscreen canvas context, created on first use and kept. */
let context: CanvasRenderingContext2D | null | undefined;

function canvasContext(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  return context;
}

/**
 * Measures a Cover Label on the browser's canvas, adding its per-character
 * letter spacing. The font names the same generic fallback the SVG draws with,
 * so a missing system font is measured in the family that is actually drawn.
 */
export const browserCoverMeasure: CoverMeasure = (label) => {
  const ctx = canvasContext();
  if (ctx === null) return (line) => line.length * (label.size * 0.5 + label.letterSpacing);
  const font = `${label.italic ? "italic " : ""}${label.weight} ${label.size}px "${label.font}", ${coverFontFallback(label.font)}`;
  return (line) => {
    ctx.font = font;
    return ctx.measureText(line).width + line.length * label.letterSpacing;
  };
};

/** A Cover Label's laid-out lines and box, with Fabric's vertical metrics. */
export function coverLabelLayout(
  label: CoverLabel,
  measure: LabelMeasure
): { lines: string[]; width: number; height: number } {
  // A bent label has one arc to follow, so its text never wraps, however narrow
  // its box is. Explicit newlines still start new lines.
  const singleBentLine = label.bend !== 0 && !label.text.includes("\n");
  const layout = layoutLabel(
    {
      text: label.text,
      size: label.size,
      width: label.width,
      sizing: singleBentLine ? "auto" : label.sizing,
    },
    measure
  );
  const step = label.size * label.lineHeight;
  return {
    lines: layout.lines,
    width: layout.width,
    height: (layout.lines.length - 1) * step + FABRIC_LINE_HEIGHT_FACTOR * label.size,
  };
}

/** Escapes a value for SVG text or an attribute. */
function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[character] as string
  );
}

/** A number for an SVG attribute, without floating-point noise. */
function num(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

/** The generic family a Cover font falls back to when the system font is absent. */
export function coverFontFallback(family: string): "serif" | "sans-serif" | "monospace" {
  switch (family) {
    case "Courier New":
      return "monospace";
    case "Arial":
    case "Helvetica":
    case "Verdana":
    case "Trebuchet MS":
    case "Impact":
      return "sans-serif";
    default:
      return "serif";
  }
}

/** A definitions id belonging to one Layer, so two Layers never share a def. */
function layerId(layer: CoverLayer, part: string): string {
  return `cover-${layer.id}-${part}`;
}

function url(id: string): string {
  return `url(#${escapeXml(id)})`;
}

interface PaintSvg {
  defs: string;
  fill: string;
}

/** A Paint as an SVG fill and, for gradients, the def the fill refers to. */
function paintSvg(paint: Paint, id: string): PaintSvg {
  if (paint.type === "solid") return { defs: "", fill: escapeXml(paint.color) };
  const stops = sortStops(paint.stops)
    .map((stop) => `<stop offset="${num(stop.offset)}" stop-color="${escapeXml(stop.color)}"/>`)
    .join("");
  if (paint.type === "linear-gradient") {
    const c = linearGradientCoords(paint.angle, 1, 1);
    return {
      defs: `<linearGradient id="${escapeXml(
        id
      )}" gradientUnits="objectBoundingBox" x1="${num(c.x1)}" y1="${num(c.y1)}" x2="${num(
        c.x2
      )}" y2="${num(c.y2)}">${stops}</linearGradient>`,
      fill: url(id),
    };
  }
  return {
    defs: `<radialGradient id="${escapeXml(
      id
    )}" gradientUnits="objectBoundingBox" cx="${num(paint.cx)}" cy="${num(
      paint.cy
    )}" r="${num(paint.r)}" fx="${num(paint.cx)}" fy="${num(paint.cy)}">${stops}</radialGradient>`,
    fill: url(id),
  };
}

function paintAttrs(paint: Paint, id: string): { defs: string[]; fill: string } {
  const result = paintSvg(paint, id);
  return { defs: result.defs === "" ? [] : [result.defs], fill: result.fill };
}

function strokeAttrs(stroke: { color: string; width: number } | undefined): string[] {
  return stroke !== undefined && stroke.width > 0
    ? [`stroke="${escapeXml(stroke.color)}"`, `stroke-width="${num(stroke.width)}"`]
    : [];
}

/** One Layer's group: its id, opacity, box-centre turn, local defs and drawing. */
function layerGroup(
  layer: CoverLayer,
  defs: string[],
  attributes: string[],
  content: string
): string {
  const attrs = [`data-layer-id="${escapeXml(layer.id)}"`];
  if (layer.opacity < 1) attrs.push(`opacity="${num(layer.opacity)}"`);
  if (layer.kind !== "line" && layer.kind !== "fill") {
    const cx = layer.x + layer.width / 2;
    const cy = layer.y + layer.height / 2;
    attrs.push(`transform="rotate(${num(layer.rotation)} ${num(cx)} ${num(cy)})"`);
  }
  const body = defs.length === 0 ? content : `<defs>${defs.join("")}</defs>${content}`;
  return `<g ${[...attrs, ...attributes].join(" ")}>${body}</g>`;
}

function labelSvg(label: CoverLabel, measure: CoverMeasure): string {
  const layout = coverLabelLayout(label, measure(label));
  const paint = paintAttrs(label.fill, layerId(label, "paint"));
  const defs = [...paint.defs];
  const style = [
    `font-family="'${escapeXml(label.font)}', ${coverFontFallback(label.font)}"`,
    `font-size="${num(label.size)}"`,
    `font-weight="${label.weight}"`,
    `font-style="${label.italic ? "italic" : "normal"}"`,
    `letter-spacing="${num(label.letterSpacing)}"`,
    `fill="${paint.fill}"`,
    ...strokeAttrs(label.stroke),
  ];
  if (label.shadow) {
    const id = layerId(label, "shadow");
    const { color, blur, offsetX, offsetY } = label.shadow;
    defs.push(
      `<filter id="${escapeXml(
        id
      )}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feDropShadow dx="${num(
        offsetX
      )}" dy="${num(offsetY)}" stdDeviation="${num(blur / 2)}" flood-color="${escapeXml(
        color
      )}"/></filter>`
    );
    style.push(`filter="${url(id)}"`);
  }

  if (label.bend !== 0) {
    const id = layerId(label, "path");
    defs.push(
      `<path id="${escapeXml(id)}" d="${escapeXml(
        labelBendPath(label.width, label.bend, label.bend + 0.35 * label.size)
      )}" transform="translate(${num(label.x)} ${num(label.y)})"/>`
    );
    style.push('text-anchor="middle"');
    const pathText = `<textPath href="#${escapeXml(
      id
    )}" startOffset="50%" text-anchor="middle">${escapeXml(layout.lines[0] ?? "")}</textPath>`;
    return layerGroup(label, defs, [], `<text ${style.join(" ")}>${pathText}</text>`);
  }

  // An auto Label's box follows its text; a fixed one keeps its stored width.
  const boxWidth = label.sizing === "auto" ? layout.width : label.width;
  const x =
    label.align === "left"
      ? label.x
      : label.align === "center"
        ? label.x + boxWidth / 2
        : label.x + boxWidth;
  const anchor = label.align === "left" ? "start" : label.align === "center" ? "middle" : "end";
  const step = label.size * label.lineHeight;
  const tspans = layout.lines
    .map(
      (line, index) =>
        `<tspan x="${num(x)}" y="${num(
          label.y + index * step + FABRIC_BASELINE_FACTOR * label.size
        )}">${escapeXml(line)}</tspan>`
    )
    .join("");
  const text = `<text x="${num(x)}" y="${num(
    label.y + FABRIC_BASELINE_FACTOR * label.size
  )}" text-anchor="${anchor}" ${style.join(" ")}>${tspans}</text>`;
  return layerGroup(label, defs, [], text);
}

/** The picture filters Fabric applies, chained in one SVG filter. `size` scales the blur. */
function filtersSvg(filters: CoverPictureFilters | undefined, id: string, size: number): string {
  if (filters === undefined) return "";
  const primitives: string[] = [];
  const channels = (body: (channel: string) => string): string =>
    `<feComponentTransfer>${["R", "G", "B"].map(body).join("")}</feComponentTransfer>`;
  if (filters.brightness) {
    primitives.push(
      channels(
        (channel) =>
          `<feFunc${channel} type="linear" slope="1" intercept="${num(filters.brightness)}"/>`
      )
    );
  }
  if (filters.contrast) {
    const c = filters.contrast * 255;
    const slope = (259 * (c + 255)) / (255 * (259 - c));
    const intercept = 0.5 - 0.5 * slope;
    primitives.push(
      channels(
        (channel) =>
          `<feFunc${channel} type="linear" slope="${num(slope)}" intercept="${num(intercept)}"/>`
      )
    );
  }
  if (filters.saturation) {
    primitives.push(`<feColorMatrix type="saturate" values="${num(1 + filters.saturation)}"/>`);
  }
  if (filters.blur) {
    const deviation = (filters.blur * size) / 20;
    primitives.push(`<feGaussianBlur stdDeviation="${num(deviation)}"/>`);
  }
  if (primitives.length === 0) return "";
  return `<filter id="${escapeXml(
    id
  )}" color-interpolation-filters="sRGB">${primitives.join("")}</filter>`;
}

function pictureSvg(picture: CoverPicture, images: CoverSceneV2["images"]): string {
  const src = images[picture.image];
  if (src === undefined || src === "") return "";
  const defs: string[] = [];
  const filter = filtersSvg(
    picture.filters,
    layerId(picture, "filter"),
    Math.max(picture.width, picture.height)
  );
  if (filter !== "") defs.push(filter);
  const attrs = [
    `href="${escapeXml(src)}"`,
    `x="${num(picture.x)}"`,
    `y="${num(picture.y)}"`,
    `width="${num(picture.width)}"`,
    `height="${num(picture.height)}"`,
    'preserveAspectRatio="none"',
  ];
  if (filter !== "") {
    attrs.push(`filter="${url(layerId(picture, "filter"))}"`);
  }
  return layerGroup(picture, defs, [], `<image ${attrs.join(" ")}/>`);
}

function shapeSvg(shape: Extract<CoverLayer, { kind: "shape" }>): string {
  const paint = paintAttrs(shape.fill, layerId(shape, "paint"));
  const attrs = [`fill="${paint.fill}"`, ...strokeAttrs(shape.stroke)];
  const geometry =
    shape.shape === "rectangle"
      ? `<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(
          shape.width
        )}" height="${num(shape.height)}" rx="${num(shape.cornerRadius)}" ry="${num(
          shape.cornerRadius
        )}" ${attrs.join(" ")}/>`
      : `<ellipse cx="${num(shape.x + shape.width / 2)}" cy="${num(
          shape.y + shape.height / 2
        )}" rx="${num(shape.width / 2)}" ry="${num(shape.height / 2)}" ${attrs.join(" ")}/>`;
  return layerGroup(shape, paint.defs, [], geometry);
}

/** A Face ring as one closed SVG subpath, in doc px. */
export function ringSvg(ring: readonly [number, number][]): string {
  if (ring.length === 0) return "";
  return `M ${ring.map(([x, y]) => `${num(x)} ${num(y)}`).join(" L ")} Z`;
}

/** A Fill's face, its holes included, in one path with the evenodd fill rule. */
function fillSvg(fill: CoverFill, face: Face): string {
  const rings = [face.outer, ...face.holes]
    .map(ringSvg)
    .filter((ring) => ring !== "")
    .join(" ");
  const path = `<path d="${escapeXml(rings)}" fill="${escapeXml(
    fill.color
  )}" fill-rule="evenodd"/>`;
  return layerGroup(fill, [], [], path);
}

/** One visible Layer as a group, with its own defs; a hidden one writes nothing. */
export function coverLayerSvg(
  layer: CoverLayer,
  measure: CoverMeasure,
  images: CoverSceneV2["images"] = {},
  faces: ReadonlyMap<string, Face> = new Map()
): string {
  if (layer.hidden) return "";
  switch (layer.kind) {
    case "label":
      return labelSvg(layer, measure);
    case "picture":
      return pictureSvg(layer, images);
    case "shape":
      return shapeSvg(layer);
    case "line": {
      const path = `<path d="${escapeXml(
        linePath(layer)
      )}" fill="none" stroke="${escapeXml(layer.stroke.color)}" stroke-width="${num(
        layer.stroke.width
      )}" stroke-linecap="round"/>`;
      return layerGroup(layer, [], [], path);
    }
    case "fill": {
      const face = faces.get(layer.id);
      return face === undefined ? "" : fillSvg(layer, face);
    }
  }
}

/** A background gradient in document pixel space, as Fabric draws canvas backgrounds. */
function backgroundGradient(
  bg: Extract<CoverSceneV2["background"], { type: "linear-gradient" | "radial-gradient" }>,
  width: number,
  height: number
): string {
  const id = "cover-background-gradient";
  const stops = sortStops(bg.stops)
    .map((stop) => `<stop offset="${num(stop.offset)}" stop-color="${escapeXml(stop.color)}"/>`)
    .join("");
  if (bg.type === "linear-gradient") {
    const c = linearGradientCoords(bg.angle, width, height);
    return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(
      c.x1
    )}" y1="${num(c.y1)}" x2="${num(c.x2)}" y2="${num(c.y2)}">${stops}</linearGradient></defs>`;
  }
  const cx = bg.cx * width;
  const cy = bg.cy * height;
  const r = bg.r * Math.max(width, height);
  return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${num(
    cx
  )}" cy="${num(cy)}" r="${num(r)}" fx="${num(cx)}" fy="${num(cy)}">${stops}</radialGradient></defs>`;
}

/** The page background, before any Layer is drawn. */
export function coverBackgroundSvg(scene: CoverSceneV2): string {
  const { width, height } = scene.doc;
  const bg = scene.background;
  const rect = (color: string): string =>
    `<rect x="0" y="0" width="${num(width)}" height="${num(height)}" fill="${escapeXml(color)}"/>`;
  if (bg.type === "solid") return rect(bg.color);
  if (bg.type === "image") {
    const src = scene.images[bg.image];
    // Fabric falls back to its default fill when an image background has no src.
    if (src === undefined || src === "") return rect("#1a1a2e");
    const ratio =
      bg.fit === "cover" ? "xMinYMin slice" : bg.fit === "contain" ? "xMinYMin meet" : "none";
    const filter = filtersSvg(bg.filters, "cover-background-filter", Math.max(width, height));
    const attrs = [
      `href="${escapeXml(src)}"`,
      'x="0"',
      'y="0"',
      `width="${num(width)}"`,
      `height="${num(height)}"`,
      `preserveAspectRatio="${ratio}"`,
      `opacity="${num(bg.opacity)}"`,
    ];
    if (filter !== "") attrs.push('filter="url(#cover-background-filter)"');
    return `${filter === "" ? "" : `<defs>${filter}</defs>`}<image ${attrs.join(" ")}/>`;
  }
  return `${backgroundGradient(bg, width, height)}${rect(url("cover-background-gradient"))}`;
}

/** One standalone SVG: the background, then every visible Layer in paint order. */
export function coverSceneSvg(scene: CoverSceneV2, measure: CoverMeasure): string {
  const { width, height } = scene.doc;
  const faces = coverFillFaces(scene);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(
      height
    )}" viewBox="0 0 ${num(width)} ${num(height)}">`,
    coverBackgroundSvg(scene),
    ...scene.layers.map((layer) => coverLayerSvg(layer, measure, scene.images, faces)),
    "</svg>",
  ].join("");
}

/** Each v2 label's font family, once each. `collectFonts` in fonts.ts takes v1 scenes. */
export function coverFontFamilies(scene: CoverSceneV2): string[] {
  const seen = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.kind === "label") seen.add(layer.font);
  }
  return [...seen];
}

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** The bare family names written into the SVG, ready for the FontFace API. */
function svgFontFamilies(svg: string): string[] {
  const seen = new Set<string>();
  for (const match of svg.matchAll(/font-family="([^"]*)"/g)) {
    const family = match[1]
      .split(",")[0]
      .trim()
      .replace(/^['"]|['"]$/g, "")
      .replace(/&(amp|lt|gt|quot|apos);/g, (_all, name: string) => entities[name]);
    if (family !== "") seen.add(family);
  }
  return [...seen];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load Cover SVG"));
    image.src = url;
  });
}

/** Rasterize a Cover SVG to an image data URL, loading its fonts before drawing. */
export async function rasterizeCoverSvg(
  svg: string,
  width: number,
  height: number,
  options: { type?: "image/png" | "image/jpeg"; quality?: number } = {}
): Promise<string> {
  await ensureFontsLoaded(svgFontFamilies(svg));
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = await loadImage(objectUrl);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx === null) throw new Error("Canvas 2D context is unavailable");
    ctx.drawImage(image, 0, 0, width, height);
    const type = options.type ?? "image/png";
    return options.quality === undefined
      ? canvas.toDataURL(type)
      : canvas.toDataURL(type, options.quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
