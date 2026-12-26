import type { Face } from "@/features/design/editor/faces";
import { linePath } from "@/features/design/editor/geometry";
import { designFillFaces } from "@/features/design/editor/map-bridge";
import { ensureFontsLoaded } from "@/features/design/scene/fonts";
import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/design/scene/model";
import { linearGradientCoords, sortStops } from "@/features/design/scene/paint";
import type { Paint } from "@/features/design/scene/paint-types";
import {
  type DesignFill,
  type DesignLabel,
  type DesignLayer,
  type DesignMedia,
  type DesignPicture,
  type DesignPictureFilters,
  type DesignScene,
} from "@/features/design/scene/model";
import { layoutLabel, labelBendPath, type LabelMeasure } from "@/lib/label-layout";

export { FABRIC_LINE_HEIGHT_FACTOR };
export const FABRIC_BASELINE_FACTOR = 0.879;

export type DesignMeasure = (label: DesignLabel) => LabelMeasure;

let context: CanvasRenderingContext2D | null | undefined;

function canvasContext(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  return context;
}

export const browserDesignMeasure: DesignMeasure = (label) => {
  const ctx = canvasContext();
  if (ctx === null) return (line) => line.length * (label.size * 0.5 + label.letterSpacing);
  const font = `${label.italic ? "italic " : ""}${label.weight} ${label.size}px "${label.font}", ${designFontFallback(label.font)}`;
  return (line) => {
    ctx.font = font;
    return ctx.measureText(line).width + line.length * label.letterSpacing;
  };
};

function listPrefix(list: "bullet" | "number", index: number): string {
  return list === "bullet" ? "• " : `${index + 1}. `;
}

export function designLabelLayout(
  label: DesignLabel,
  measure: LabelMeasure
): { lines: string[]; width: number; height: number; items: number[] } {
  const singleBentLine = label.bend !== 0 && !label.text.includes("\n");
  const sizing = singleBentLine ? "auto" : label.sizing;
  const texts =
    label.list === undefined
      ? [label.text]
      : label.text
          .split("\n")
          .map((item, index) => listPrefix(label.list ?? "bullet", index) + item);
  const lines: string[] = [];
  const items: number[] = [];
  let width = 0;
  for (const [index, text] of texts.entries()) {
    const layout = layoutLabel({ text, size: label.size, width: label.width, sizing }, measure);
    for (const line of layout.lines) {
      lines.push(line);
      items.push(index);
    }
    width = Math.max(width, layout.width);
  }
  const step = label.size * label.lineHeight;
  return {
    lines,
    width,
    height: (lines.length - 1) * step + FABRIC_LINE_HEIGHT_FACTOR * label.size,
    items,
  };
}

export interface DesignReveal {
  hidden: ReadonlySet<string>;
  items: ReadonlyMap<string, number>;
  only?: number;
}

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

function num(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

export function designFontFallback(family: string): "serif" | "sans-serif" | "monospace" {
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

function layerId(layer: DesignLayer, part: string): string {
  return `cover-${layer.id}-${part}`;
}

function url(id: string): string {
  return `url(#${escapeXml(id)})`;
}

interface PaintSvg {
  defs: string;
  fill: string;
}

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

function layerGroup(
  layer: DesignLayer,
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

function itemAttributes(
  label: DesignLabel,
  item: number,
  reveal: DesignReveal | undefined
): string {
  const shown = reveal?.items.get(label.id);
  const isHidden =
    reveal?.only === undefined ? shown !== undefined && item >= shown : item !== reveal.only;
  const hidden = isHidden ? ' visibility="hidden"' : "";
  return label.list === undefined ? hidden : ` data-item="${item}"${hidden}`;
}

function labelSvg(label: DesignLabel, measure: DesignMeasure, reveal?: DesignReveal): string {
  const layout = designLabelLayout(label, measure(label));
  const paint = paintAttrs(label.fill, layerId(label, "paint"));
  const defs = [...paint.defs];
  const style = [
    `font-family="'${escapeXml(label.font)}', ${designFontFallback(label.font)}"`,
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
        )}"${itemAttributes(label, layout.items[index], reveal)}>${escapeXml(line)}</tspan>`
    )
    .join("");
  const text = `<text x="${num(x)}" y="${num(
    label.y + FABRIC_BASELINE_FACTOR * label.size
  )}" text-anchor="${anchor}" ${style.join(" ")}>${tspans}</text>`;
  return layerGroup(label, defs, [], text);
}

export function designFilterSvg(
  filters: DesignPictureFilters | undefined,
  id: string,
  size: number
): string {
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

function pictureSvg(picture: DesignPicture, images: DesignScene["images"]): string {
  const src = images[picture.image];
  if (src === undefined || src === "") return "";
  const defs: string[] = [];
  const filter = designFilterSvg(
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

const MEDIA_ICONS = {
  video: "M-20-26 28 0-20 26Z",
  audio: "M-8 22V-22L22-30V14A11 9 0 1 1 14 6V-14L0-10V22A11 9 0 1 1-8 14Z",
} as const;

function mediaSvg(media: DesignMedia, images: DesignScene["images"]): string {
  const { x, y, width, height } = media;
  const box = `x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}"`;
  const poster = media.poster === null ? undefined : images[media.poster];
  if (poster) {
    const image = `<image href="${escapeXml(poster)}" ${box} preserveAspectRatio="none"/>`;
    return layerGroup(media, [], [], image);
  }
  const size = Math.max(12, Math.min(36, height / 5, width / 12));
  const cx = x + width / 2;
  const cy = y + height / 2;
  const name = [...media.name].slice(0, Math.floor(width / (size * 0.6))).join("");
  return layerGroup(
    media,
    [],
    [],
    [
      `<rect ${box} rx="${num(size / 2)}" fill="#262626"/>`,
      `<path d="${MEDIA_ICONS[media.mediaType]}" fill="#ffffff" transform="translate(${num(cx)} ${num(
        cy - size * 0.7
      )}) scale(${num(size / 36)})"/>`,
      `<text x="${num(cx)}" y="${num(cy + size * 1.4)}" text-anchor="middle" font-family="sans-serif" font-size="${num(
        size
      )}" fill="#ffffff">${escapeXml(name)}</text>`,
    ].join("")
  );
}

function shapeSvg(shape: Extract<DesignLayer, { kind: "shape" }>): string {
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

export function ringSvg(ring: readonly [number, number][]): string {
  if (ring.length === 0) return "";
  return `M ${ring.map(([x, y]) => `${num(x)} ${num(y)}`).join(" L ")} Z`;
}

function fillSvg(fill: DesignFill, face: Face): string {
  const rings = [face.outer, ...face.holes]
    .map(ringSvg)
    .filter((ring) => ring !== "")
    .join(" ");
  const path = `<path d="${escapeXml(rings)}" fill="${escapeXml(
    fill.color
  )}" fill-rule="evenodd"/>`;
  return layerGroup(fill, [], [], path);
}

export function designLayerSvg(
  layer: DesignLayer,
  measure: DesignMeasure,
  images: DesignScene["images"] = {},
  faces: ReadonlyMap<string, Face> = new Map(),
  reveal?: DesignReveal
): string {
  if (layer.hidden || reveal?.hidden.has(layer.id)) return "";
  switch (layer.kind) {
    case "label":
      return labelSvg(layer, measure, reveal);
    case "picture":
      return pictureSvg(layer, images);
    case "media":
      return mediaSvg(layer, images);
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

function backgroundGradient(
  bg: Extract<DesignScene["background"], { type: "linear-gradient" | "radial-gradient" }>,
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

export function designBackgroundSvg(scene: DesignScene): string {
  const { width, height } = scene.doc;
  const bg = scene.background;
  const rect = (color: string): string =>
    `<rect x="0" y="0" width="${num(width)}" height="${num(height)}" fill="${escapeXml(color)}"/>`;
  if (bg.type === "solid") return rect(bg.color);
  if (bg.type === "image") {
    const src = scene.images[bg.image];
    if (src === undefined || src === "") return rect("#1a1a2e");
    const ratio =
      bg.fit === "cover" ? "xMinYMin slice" : bg.fit === "contain" ? "xMinYMin meet" : "none";
    const filter = designFilterSvg(bg.filters, "cover-background-filter", Math.max(width, height));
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

export interface DesignSvgOptions {
  reveal?: DesignReveal;
  idPrefix?: string;
  layers?: readonly DesignLayer[];
  background?: boolean;
}

function drawnOnPage(layer: DesignLayer): boolean {
  return layer.kind !== "media" || layer.mediaType === "video" || layer.controls;
}

function prefixIds(svg: string, prefix: string): string {
  return svg.replace(/(id="|url\(#|href="#)cover-/g, `$1${prefix}cover-`);
}

export function designSceneSvg(
  scene: DesignScene,
  measure: DesignMeasure,
  { reveal, idPrefix, layers = scene.layers, background = true }: DesignSvgOptions = {}
): string {
  const { width, height } = scene.doc;
  const faces = designFillFaces(scene);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(
      height
    )}" viewBox="0 0 ${num(width)} ${num(height)}">`,
    background ? designBackgroundSvg(scene) : "",
    ...layers
      .filter(drawnOnPage)
      .map((layer) => designLayerSvg(layer, measure, scene.images, faces, reveal)),
    "</svg>",
  ].join("");
  return idPrefix === undefined ? svg : prefixIds(svg, idPrefix);
}

export function designFontFamilies(scene: DesignScene): string[] {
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

async function loadDesignSvg(svg: string): Promise<HTMLImageElement> {
  await ensureFontsLoaded(svgFontFamilies(svg));
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    return await loadImage(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function drawDesignSvg(
  context: CanvasRenderingContext2D,
  svg: string,
  width: number,
  height: number
): Promise<void> {
  context.drawImage(await loadDesignSvg(svg), 0, 0, width, height);
}

export async function rasterizeDesignSvg(
  svg: string,
  width: number,
  height: number,
  options: { type?: "image/png" | "image/jpeg"; quality?: number } = {}
): Promise<string> {
  const image = await loadDesignSvg(svg);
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
}
