import { RoughGenerator } from "roughjs/bin/generator.js";
import { parseCustomStampRef, type AssetIndexEntry, type CustomFill } from "./assets";
import { faceAt, findFaces, type Face } from "./faces";
import {
  cumulativeLengths,
  linePath,
  type MapBounds,
  pointsBounds,
  roundedMm,
  seedFor,
  towardBoxTop,
} from "./geometry";
import {
  DEFAULT_STAMP_SCALE,
  isAreaFill,
  labelBaselinePath,
  labelFontFamily,
  MIN_LABEL_WIDTH_MM,
  MIN_SHAPE_SIZE_MM,
  MIN_STAMP_SIZE_MM,
  type MapDocument,
  type MapElement,
  type MapFillElement,
  type MapFillOutline,
  type MapFillScatter,
  type MapImageElement,
  type MapLabelElement,
  type MapLineElement,
  type MapPoint,
  type MapStampElement,
  type MapStampTransform,
} from "./maps";
import { LABEL_TEXT_STYLE, type LabelLayout, labelFontExtent, layoutLabel } from "./label-layout";
import { DEFAULT_SCATTER_SPACING_MM, scatterPoints } from "./scatter";
import { SCALE_BAR_STAMP_REF, type StampArt, scaleBarLayout, stampArt } from "./stamps";
import { lineRole, resolveColor, styleOf, type MapStyleId } from "./styles";
import { TEXTURE_IDS, texturePattern, texturePatternId, type TextureId } from "./textures";

export interface MapLibrary {
  assets: ReadonlyMap<string, AssetIndexEntry>;
  customFills: ReadonlyMap<string, CustomFill>;
}

export const EMPTY_MAP_LIBRARY: MapLibrary = { assets: new Map(), customFills: new Map() };

export function mapLibrary(
  assets: readonly AssetIndexEntry[] = [],
  customFills: readonly CustomFill[] = []
): MapLibrary {
  return {
    assets: new Map(assets.map((asset) => [asset.id, asset])),
    customFills: new Map(customFills.map((customFill) => [customFill.id, customFill])),
  };
}

export const SMOOTH_TOLERANCE_MM = 0.5;

const DUPLICATE_DISTANCE_MM = 0.05;

const LINE_STROKE_WIDTH_MM = 0.6;

function background(widthMm: number, heightMm: number, style: MapStyleId): string {
  return `<rect width="${roundedMm(widthMm)}" height="${roundedMm(heightMm)}" fill="${resolveColor(
    style,
    undefined,
    "water"
  )}"/>`;
}

function distance(a: MapPoint, b: MapPoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function squaredSegmentDistance(point: MapPoint, a: MapPoint, b: MapPoint): number {
  let x = a[0];
  let y = a[1];
  const dx = b[0] - x;
  const dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  const px = point[0] - x;
  const py = point[1] - y;
  return px * px + py * py;
}

function dropNearDuplicates(points: readonly MapPoint[]): MapPoint[] {
  const kept: MapPoint[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last === undefined || distance(point, last) >= DUPLICATE_DISTANCE_MM) {
      kept.push([point[0], point[1]]);
    }
  }
  return kept;
}

function simplify(points: readonly MapPoint[], tolerance: number): MapPoint[] {
  if (points.length <= 2) return points.map((point) => [point[0], point[1]]);

  const toleranceSquared = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const segments: [number, number][] = [[0, points.length - 1]];
  while (segments.length > 0) {
    const [start, end] = segments.pop() as [number, number];
    let farthest = 0;
    let farthestIndex = -1;
    for (let index = start + 1; index < end; index++) {
      const squared = squaredSegmentDistance(points[index], points[start], points[end]);
      if (squared > farthest) {
        farthest = squared;
        farthestIndex = index;
      }
    }
    if (farthest > toleranceSquared && farthestIndex !== -1) {
      keep[farthestIndex] = 1;
      segments.push([start, farthestIndex], [farthestIndex, end]);
    }
  }

  return points.filter((_point, index) => keep[index] === 1).map((point) => [point[0], point[1]]);
}

export function smoothStroke(raw: readonly MapPoint[]): MapPoint[] {
  const deduped = dropNearDuplicates(raw);
  if (deduped.length < 2) return [];
  return simplify(deduped, SMOOTH_TOLERANCE_MM);
}

export interface LineShape {
  d: string;
  stroke: string | null;
  strokeWidth: number;
  dash: string | null;
  fill: string | null;
  fillRule?: "evenodd";
  opacity: number;
  transform?: string;
  clip?: string;
  hitOnly?: true;
}

export const TEXT_FONT_FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export interface TextShape {
  text: string;
  x: number;
  y: number;
  size: number;
  fill: string;
  font: string;
  anchor: "start" | "middle" | "end";
  transform?: string;
  path?: TextPathShape;
  letterSpacing?: number;
  halo?: TextHalo;
  placeholder?: true;
  opacity?: number;
  lines?: string[];
  lineHeight?: number;
  style?: string;
}

const PLACEHOLDER_OPACITY = 0.5;

export interface TextPathShape {
  id: string;
  d: string;
}

export interface TextHalo {
  color: string;
  width: number;
}

export interface ImageShape {
  kind: "image";
  assetId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  tint?: string;
  clip?: string;
}

export type SceneShape = LineShape | TextShape | ImageShape;

const RIVER_START_WIDTH_MM = 0.2;
const RIVER_END_WIDTH_MM = 1.4;

const RIVER_CLOSED_WIDTH_MM = 0.8;

const COAST_STROKE_WIDTH_MM = 0.9;
const ROAD_STROKE_WIDTH_MM = 0.5;
const ROAD_DASH = "2 1.2";
const BORDER_STROKE_WIDTH_MM = 0.6;
const BORDER_DASH = "3 1 0.5 1";

const RIPPLE_OFFSETS_MM = [1.2, 2.4, 3.6] as const;
const RIPPLE_OPACITIES = [0.6, 0.4, 0.2] as const;
const RIPPLE_STROKE_WIDTH_MM = 0.4;

const ROUGH_ROUGHNESS = 1.2;
const ROUGH_BOWING = 1;

const roughGenerator = new RoughGenerator();

function strokeShape(
  d: string,
  strokeWidth: number,
  stroke: string,
  options: { dash?: string; opacity?: number } = {}
): LineShape {
  return {
    d,
    stroke,
    strokeWidth,
    dash: options.dash ?? null,
    fill: null,
    opacity: options.opacity ?? 1,
  };
}

function leftNormal(a: MapPoint, b: MapPoint): MapPoint | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  return [-dy / length, dx / length];
}

function vertexNormals(points: readonly MapPoint[], closed: boolean): MapPoint[] {
  const count = points.length;
  return points.map((_point, index) => {
    const outgoing =
      index < count - 1 || closed ? leftNormal(points[index], points[(index + 1) % count]) : null;
    const incoming =
      index > 0 || closed ? leftNormal(points[(index - 1 + count) % count], points[index]) : null;
    const x = (outgoing?.[0] ?? 0) + (incoming?.[0] ?? 0);
    const y = (outgoing?.[1] ?? 0) + (incoming?.[1] ?? 0);
    const length = Math.hypot(x, y);
    if (length === 0) return outgoing ?? incoming ?? [0, 0];
    return [x / length, y / length];
  });
}

function offsetPoints(points: readonly MapPoint[], closed: boolean, offsetMm: number): MapPoint[] {
  const normals = vertexNormals(points, closed);
  return points.map((point, index): MapPoint => {
    const normal = normals[index];
    return [point[0] + normal[0] * offsetMm, point[1] + normal[1] * offsetMm];
  });
}

function taperedRiverPath(points: readonly MapPoint[]): string {
  const normals = vertexNormals(points, false);
  const lengths = cumulativeLengths(points);
  const total = lengths[lengths.length - 1];

  const left: MapPoint[] = [];
  const right: MapPoint[] = [];
  for (let index = 0; index < points.length; index++) {
    const along = total === 0 ? 0 : lengths[index] / total;
    const half = (RIVER_START_WIDTH_MM + (RIVER_END_WIDTH_MM - RIVER_START_WIDTH_MM) * along) / 2;
    const normal = normals[index];
    const point = points[index];
    left.push([point[0] + normal[0] * half, point[1] + normal[1] * half]);
    right.push([point[0] - normal[0] * half, point[1] - normal[1] * half]);
  }

  const outline = [...left, ...right.reverse()];
  const first = outline[0];
  let path = `M ${roundedMm(first[0])} ${roundedMm(first[1])}`;
  for (const point of outline.slice(1)) {
    path += ` L ${roundedMm(point[0])} ${roundedMm(point[1])}`;
  }
  return `${path} Z`;
}

function styleShapes(element: MapLineElement, d: string, style: MapStyleId): LineShape[] {
  const ink = resolveColor(style, element.color, lineRole(element.style));
  switch (element.style) {
    case "coast":
      return [strokeShape(d, COAST_STROKE_WIDTH_MM, ink)];
    case "river":
      return element.closed
        ? [strokeShape(d, RIVER_CLOSED_WIDTH_MM, ink)]
        : [
            {
              d: taperedRiverPath(element.points),
              stroke: null,
              strokeWidth: 0,
              dash: null,
              fill: ink,
              opacity: 1,
            },
          ];
    case "road":
      return [strokeShape(d, ROAD_STROKE_WIDTH_MM, ink, { dash: ROAD_DASH })];
    case "border":
      return [strokeShape(d, BORDER_STROKE_WIDTH_MM, ink, { dash: BORDER_DASH })];
    case "coastRipple": {
      const shapes = [strokeShape(d, COAST_STROKE_WIDTH_MM, ink)];
      RIPPLE_OFFSETS_MM.forEach((offset, index) => {
        const offsetPath = linePath({
          points: offsetPoints(element.points, element.closed, offset),
          curves: element.curves,
          closed: element.closed,
        });
        shapes.push(
          strokeShape(offsetPath, RIPPLE_STROKE_WIDTH_MM, ink, {
            opacity: RIPPLE_OPACITIES[index],
          })
        );
      });
      return shapes;
    }
    case "plain":
      return [strokeShape(d, LINE_STROKE_WIDTH_MM, ink)];
  }
}

const PATH_START = /^M\s*(-?[\d.]+)\s+(-?[\d.]+)/;

function roughenShape(shape: LineShape, id: string, closed: boolean): LineShape[] {
  if (shape.stroke === null || shape.d === "") return [shape];
  const drawable = roughGenerator.path(shape.d, {
    seed: seedFor(id) || 1,
    roughness: ROUGH_ROUGHNESS,
    bowing: ROUGH_BOWING,
    disableMultiStroke: true,
  });
  const paths = roughGenerator.toPaths(drawable).map((path) => ({ ...shape, d: path.d }));
  if (paths.length === 0) return paths;
  const start = PATH_START.exec(paths[0].d);
  if (!closed || start === null) return paths;
  const last = paths[paths.length - 1];
  return [...paths.slice(0, -1), { ...last, d: `${last.d} L ${start[1]} ${start[2]}` }];
}

export function lineShapes(element: MapLineElement, style: MapStyleId): LineShape[] {
  const d = linePath(element);
  if (d === "") return [];
  const shapes = styleShapes(element, d, style);
  return element.roughened
    ? shapes.flatMap((shape) => roughenShape(shape, element.id, element.closed))
    : shapes;
}

function sceneFaces(elements: readonly MapElement[]): Face[] {
  return findFaces(
    elements.filter((element): element is MapLineElement => element.kind === "line")
  );
}

function samePoint(a: MapPoint, b: MapPoint): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function ringPath(ring: readonly MapPoint[]): string {
  const points =
    ring.length > 1 && samePoint(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring;
  if (points.length === 0) return "";
  let path = `M ${roundedMm(points[0][0])} ${roundedMm(points[0][1])}`;
  for (const point of points.slice(1)) path += ` L ${roundedMm(point[0])} ${roundedMm(point[1])}`;
  return `${path} Z`;
}

function fillPath(face: Face): string {
  return [face.outer, ...face.holes].map(ringPath).join(" ");
}

interface SceneCollector {
  defs: string[];
  textures: Set<TextureId>;
  tints: Set<string>;
  customFillPatterns: Set<string>;
}

interface FillArea {
  d: string;
  rings: MapPoint[][];
}

const ROUGH_FILL_PLACEHOLDER = "#000000";

function roughenedFillPath(d: string, id: string): string {
  const drawable = roughGenerator.path(d, {
    seed: seedFor(id) || 1,
    roughness: ROUGH_ROUGHNESS,
    bowing: ROUGH_BOWING,
    fill: ROUGH_FILL_PLACEHOLDER,
    fillStyle: "solid",
    stroke: "none",
  });
  const [path] = roughGenerator.toPaths(drawable);
  return path === undefined ? d : path.d;
}

function outlineArea(outline: MapFillOutline, id: string): FillArea | null {
  const d = linePath({ points: outline.points, curves: outline.curves, closed: true });
  if (d === "") return null;
  return {
    d: outline.roughened ? roughenedFillPath(d, id) : d,
    rings: [[...outline.points]],
  };
}

function fillArea(element: MapFillElement, faces: readonly Face[]): FillArea | null {
  if (element.outline !== undefined) return outlineArea(element.outline, element.id);
  const face = faceAt(faces, element.anchor);
  if (face === null) return null;
  return { d: fillPath(face), rings: [face.outer, ...face.holes] };
}

function areaPaint(area: FillArea, fill: string): LineShape {
  return {
    d: area.d,
    stroke: null,
    strokeWidth: 0,
    dash: null,
    fill,
    fillRule: "evenodd",
    opacity: 1,
  };
}

function scatterClipId(elementId: string): string {
  return `fill-clip-${seedFor(elementId).toString(16)}`;
}

function customFillClipId(elementId: string): string {
  return `custom-fill-clip-${seedFor(elementId).toString(16)}`;
}

export const CUSTOM_FILL_TILE_MM = 20;

function imageShape(
  asset: AssetIndexEntry,
  transform: MapStampTransform,
  opacity: number,
  tint?: string
): ImageShape {
  return {
    kind: "image",
    assetId: asset.id,
    x: transform.x,
    y: transform.y,
    width: transform.size,
    height: (transform.size * asset.height) / asset.width,
    rotation: transform.rotation,
    opacity,
    ...(tint === undefined ? {} : { tint }),
  };
}

function customStampShapes(
  element: MapStampElement,
  library: MapLibrary,
  style: MapStyleId
): SceneShape[] {
  const assetId = parseCustomStampRef(element.stampRef);
  const asset = assetId === null ? undefined : library.assets.get(assetId);
  if (asset === undefined || !(element.transform.size > 0)) return [];
  return [
    imageShape(
      asset,
      element.transform,
      1,
      asset.recolorable ? resolveColor(style, element.color, "ink") : undefined
    ),
  ];
}

function imageElementShapes(element: MapImageElement, library: MapLibrary): SceneShape[] {
  const asset = library.assets.get(element.assetRef);
  if (asset === undefined || !(element.transform.size > 0)) return [];
  return [imageShape(asset, element.transform, element.opacity)];
}

function customFillPatternId(fillId: string): string {
  return `custom-fill-texture-${seedFor(fillId).toString(16)}`;
}

function customFillTexturePattern(fill: CustomFill, asset: AssetIndexEntry): string {
  const height = (CUSTOM_FILL_TILE_MM * asset.height) / asset.width;
  const width = roundedMm(CUSTOM_FILL_TILE_MM);
  return `<pattern id="${customFillPatternId(
    fill.id
  )}" patternUnits="userSpaceOnUse" width="${width}" height="${roundedMm(
    height
  )}"><image href="asset:${escapeAttribute(asset.id)}" x="0" y="0" width="${width}" height="${roundedMm(
    height
  )}" preserveAspectRatio="xMidYMid slice"/></pattern>`;
}

function paintCustomFillTexture(
  fill: CustomFill,
  asset: AssetIndexEntry,
  collector: SceneCollector
): string {
  if (!collector.customFillPatterns.has(fill.id)) {
    collector.customFillPatterns.add(fill.id);
    collector.defs.push(customFillTexturePattern(fill, asset));
  }
  return `url(#${customFillPatternId(fill.id)})`;
}

function customFillScatterShapes(
  element: MapFillElement,
  area: FillArea,
  refs: readonly string[],
  pageWidthMm: number,
  pageHeightMm: number,
  style: MapStyleId,
  library: MapLibrary,
  collector: SceneCollector
): SceneShape[] {
  const clip = customFillClipId(element.id);
  const ink = resolveColor(style, undefined, "ink");
  const shapes: SceneShape[] = [];
  for (const [index, point] of scatterPoints(
    area.rings,
    DEFAULT_SCATTER_SPACING_MM,
    seedFor(element.id) || 1,
    pageWidthMm,
    pageHeightMm
  ).entries()) {
    const ref = refs[index % refs.length];
    const box: MapStampTransform = {
      x: point[0],
      y: point[1],
      size: DEFAULT_SCATTER_SPACING_MM,
      rotation: 0,
    };
    const art = stampArt(ref);
    if (art !== undefined) {
      shapes.push(
        ...artShapes(art, artTransform(box, art), ink, style).map((shape) => ({ ...shape, clip }))
      );
      continue;
    }
    const assetId = parseCustomStampRef(ref);
    const asset = assetId === null ? undefined : library.assets.get(assetId);
    if (asset === undefined) continue;
    shapes.push({ ...imageShape(asset, box, 1, asset.recolorable ? ink : undefined), clip });
  }
  if (shapes.length === 0) return shapes;
  collector.defs.push(
    `<clipPath id="${clip}"><path d="${escapeAttribute(area.d)}" clip-rule="evenodd"/></clipPath>`
  );
  return shapes;
}

function customFillShapes(
  element: MapFillElement,
  area: FillArea,
  customFillId: string,
  pageWidthMm: number,
  pageHeightMm: number,
  style: MapStyleId,
  library: MapLibrary,
  collector: SceneCollector
): SceneShape[] {
  const fill = library.customFills.get(customFillId);
  if (fill === undefined) return [];
  const shapes: SceneShape[] = [];
  if (fill.texture !== undefined) {
    const asset = library.assets.get(fill.texture);
    if (asset !== undefined) {
      shapes.push(areaPaint(area, paintCustomFillTexture(fill, asset, collector)));
    }
  }
  const stamps = fill.stamps ?? [];
  if (stamps.length > 0) {
    shapes.push(
      ...customFillScatterShapes(
        element,
        area,
        stamps,
        pageWidthMm,
        pageHeightMm,
        style,
        library,
        collector
      )
    );
  }
  return shapes;
}

function scatteredShapes(
  element: MapFillElement,
  area: FillArea,
  scatter: MapFillScatter,
  pageWidthMm: number,
  pageHeightMm: number,
  style: MapStyleId,
  collector: SceneCollector
): LineShape[] {
  const clip = scatterClipId(element.id);
  const shapes: LineShape[] = [];
  const art = stampArt(scatter.stamp);
  const ink = resolveColor(style, undefined, "ink");
  if (art !== undefined) {
    for (const point of scatterPoints(
      area.rings,
      scatter.spacing,
      scatter.seed,
      pageWidthMm,
      pageHeightMm
    )) {
      const transform = artTransform(
        { x: point[0], y: point[1], size: scatter.spacing, rotation: 0 },
        art
      );
      for (const shape of artShapes(art, transform, ink, style)) {
        shapes.push({ ...shape, clip });
      }
    }
  }
  if (shapes.length === 0) return shapes;
  collector.defs.push(
    `<clipPath id="${clip}"><path d="${escapeAttribute(area.d)}" clip-rule="evenodd"/></clipPath>`
  );
  return shapes;
}

function fillShapes(
  element: MapFillElement,
  area: FillArea,
  pageWidthMm: number,
  pageHeightMm: number,
  style: MapStyleId,
  collector: SceneCollector,
  context: ResolvedSceneContext
): SceneShape[] {
  const { color, texture, scatter, customFill } = element.content;
  const shapes: SceneShape[] = [];
  if (color !== undefined) shapes.push(areaPaint(area, resolveColor(style, color, "land")));
  if (texture !== undefined) {
    collector.textures.add(texture);
    shapes.push(areaPaint(area, `url(#${texturePatternId(texture, style)})`));
  }
  if (customFill !== undefined) {
    shapes.push(
      ...customFillShapes(
        element,
        area,
        customFill,
        pageWidthMm,
        pageHeightMm,
        style,
        context.library,
        collector
      )
    );
  }
  if (scatter !== undefined) {
    shapes.push(
      ...scatteredShapes(element, area, scatter, pageWidthMm, pageHeightMm, style, collector)
    );
  }
  return shapes;
}

const SCALE_BAR_HEIGHT_RATIO = 0.12;

const SCALE_BAR_LABEL_RATIO = 0.9;

const SCALE_BAR_STROKE_WIDTH_MM = 0.2;

function roundedTransform(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function rectanglePath(x: number, y: number, width: number, height: number): string {
  return `M ${roundedMm(x)} ${roundedMm(y)} L ${roundedMm(x + width)} ${roundedMm(y)} L ${roundedMm(
    x + width
  )} ${roundedMm(y + height)} L ${roundedMm(x)} ${roundedMm(y + height)} Z`;
}

function artTransform(transform: MapStampTransform, art: StampArt): string {
  const [minX, minY, width, height] = art.viewBox;
  const { x, y, size, rotation } = transform;
  return [
    `translate(${roundedMm(x)} ${roundedMm(y)})`,
    ...(rotation === 0 ? [] : [`rotate(${roundedMm(rotation)})`]),
    `scale(${roundedTransform(size / width)})`,
    `translate(${roundedMm(-minX - width / 2)} ${roundedMm(-minY - height / 2)})`,
  ].join(" ");
}

function artShapes(
  art: StampArt,
  transform: string,
  color: string,
  style: MapStyleId
): LineShape[] {
  const paint = (value: string | null): string =>
    value === null ? color : resolveColor(style, value, "ink");
  return art.parts.map((part) => ({
    d: part.d,
    stroke: part.stroke === undefined ? null : paint(part.stroke),
    strokeWidth: part.strokeWidth ?? 0,
    dash: null,
    fill: paint(part.fill),
    opacity: 1,
    transform,
  }));
}

function scaleBarSegments(distance: number): number {
  const leading = Math.round(distance / 10 ** Math.floor(Math.log10(distance)));
  return leading === 5 ? 5 : 4;
}

function scaleBarShapes(element: MapStampElement, pageWidthMm: number, ink: string): SceneShape[] {
  const scale = element.scale ?? DEFAULT_STAMP_SCALE;
  const { distance, lengthMm } = scaleBarLayout(pageWidthMm, scale.span, element.transform.size);
  if (!(lengthMm > 0)) return [];

  const height = lengthMm * SCALE_BAR_HEIGHT_RATIO;
  const segments = scaleBarSegments(distance);
  const segmentWidth = lengthMm / segments;
  const left = -lengthMm / 2;
  const top = -height / 2;
  const { x, y, rotation } = element.transform;
  const transform = [
    `translate(${roundedMm(x)} ${roundedMm(y)})`,
    ...(rotation === 0 ? [] : [`rotate(${roundedMm(rotation)})`]),
  ].join(" ");

  const shapes: SceneShape[] = [];
  for (let index = 0; index < segments; index++) {
    const d = rectanglePath(left + index * segmentWidth, top, segmentWidth, height);
    shapes.push(
      index % 2 === 0
        ? {
            d,
            stroke: null,
            strokeWidth: 0,
            dash: null,
            fill: ink,
            opacity: 1,
            transform,
          }
        : {
            d,
            stroke: ink,
            strokeWidth: SCALE_BAR_STROKE_WIDTH_MM,
            dash: null,
            fill: null,
            opacity: 1,
            transform,
          }
    );
  }

  const label = {
    y: top + height + height * SCALE_BAR_LABEL_RATIO,
    size: height * SCALE_BAR_LABEL_RATIO,
    fill: ink,
    font: TEXT_FONT_FAMILY,
    transform,
  };
  shapes.push({ text: "0", x: left, anchor: "start", ...label });
  shapes.push({ text: `${distance} ${scale.unit}`, x: left + lengthMm, anchor: "end", ...label });
  return shapes;
}

function stampShapes(
  element: MapStampElement,
  pageWidthMm: number,
  style: MapStyleId,
  library: MapLibrary
): SceneShape[] {
  const ink = resolveColor(style, element.color, "ink");
  if (element.stampRef === SCALE_BAR_STAMP_REF) return scaleBarShapes(element, pageWidthMm, ink);
  if (parseCustomStampRef(element.stampRef) !== null) {
    return customStampShapes(element, library, style);
  }
  const art = stampArt(element.stampRef);
  if (art === undefined || !(element.transform.size > 0)) return [];
  return artShapes(art, artTransform(element.transform, art), ink, style);
}

function labelPathId(elementId: string): string {
  return `label-path-${seedFor(elementId).toString(16)}`;
}

function labelShapes(
  element: MapLabelElement,
  style: MapStyleId,
  collector: SceneCollector,
  prompt: string | undefined
): SceneShape[] {
  const layout = layoutLabel(element, prompt);
  const multiline = layout.lines.length > 1;
  const d = multiline ? labelBoxPath(element, layout) : labelBaselinePath(element, layout.width);
  const hit: LineShape = {
    d,
    stroke: null,
    strokeWidth: 0,
    dash: null,
    fill: null,
    opacity: 1,
    hitOnly: true,
  };
  const isEmpty = element.text === "";
  if (isEmpty && (prompt === undefined || prompt === "")) return [hit];
  const id = labelPathId(element.id);
  if (!multiline) collector.defs.push(`<path id="${id}" d="${escapeAttribute(d)}"/>`);
  const text: TextShape = {
    text: layout.lines.join("\n"),
    x: element.x,
    y: element.y,
    size: element.size,
    fill: resolveColor(style, element.color, "label"),
    font: labelFontFamily(element.font),
    anchor: "middle",
    style: LABEL_TEXT_STYLE,
    ...(multiline
      ? {
          lines: layout.lines,
          lineHeight: layout.lineHeight,
          ...(element.rotation === 0
            ? {}
            : {
                transform: `rotate(${roundedMm(element.rotation)} ${roundedMm(element.x)} ${roundedMm(element.y)})`,
              }),
        }
      : { path: { id, d } }),
    ...(element.letterSpacing === 0 ? {} : { letterSpacing: element.letterSpacing }),
    ...(element.halo > 0
      ? { halo: { color: resolveColor(style, undefined, "halo"), width: element.halo } }
      : {}),
    ...(isEmpty ? { placeholder: true as const, opacity: PLACEHOLDER_OPACITY } : {}),
  };
  return [hit, text];
}

const LABEL_BOX_CLEARANCE_MM = 2;

function labelBoxPath(
  element: Pick<MapLabelElement, "x" | "y" | "rotation" | "size" | "font">,
  layout: Pick<LabelLayout, "width" | "height">
): string {
  const angle = (element.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const half = layout.width / 2 + LABEL_BOX_CLEARANCE_MM;
  const top = -element.size - LABEL_BOX_CLEARANCE_MM;
  const bottom =
    layout.height -
    element.size +
    labelFontExtent(element.font).descent * element.size +
    LABEL_BOX_CLEARANCE_MM;
  const corners: MapPoint[] = [
    [-half, top],
    [half, top],
    [half, bottom],
    [-half, bottom],
  ].map(([dx, dy]) => [element.x + dx * cos - dy * sin, element.y + dx * sin + dy * cos]);
  return `${corners
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${roundedMm(x)} ${roundedMm(y)}`)
    .join(" ")} Z`;
}

export interface SceneContext {
  library?: MapLibrary;
  forExport?: boolean;
  labelPlaceholder?: string;
}

interface ResolvedSceneContext {
  library: MapLibrary;
  forExport: boolean;
  labelPlaceholder: string | undefined;
}

function sceneContext(context: SceneContext = {}): ResolvedSceneContext {
  return {
    library: context.library ?? EMPTY_MAP_LIBRARY,
    forExport: context.forExport === true,
    labelPlaceholder: context.forExport === true ? undefined : context.labelPlaceholder,
  };
}

function elementShapes(
  element: MapElement,
  area: FillArea | null,
  pageWidthMm: number,
  pageHeightMm: number,
  style: MapStyleId,
  collector: SceneCollector,
  context: ResolvedSceneContext
): SceneShape[] {
  if (element.kind === "line") return lineShapes(element, style);
  if (element.kind === "fill") {
    return area === null
      ? []
      : fillShapes(element, area, pageWidthMm, pageHeightMm, style, collector, context);
  }
  if (element.kind === "stamp") return stampShapes(element, pageWidthMm, style, context.library);
  if (element.kind === "label") {
    return labelShapes(element, style, collector, context.labelPlaceholder);
  }
  if (element.kind === "image") {
    return context.forExport && !element.exportable
      ? []
      : imageElementShapes(element, context.library);
  }
  return [];
}

const SOFT_EDGE_REACH = 3;

const SOFT_EDGE_PADDING_MM = 6;

function softEdgeOf(element: MapElement): number | null {
  const softEdge =
    element.kind === "line" || element.kind === "fill" ? element.softEdge : undefined;
  return softEdge !== undefined && softEdge > 0 ? softEdge : null;
}

function softEdgeFilterId(elementId: string): string {
  return `soft-edge-${seedFor(elementId).toString(16)}`;
}

function softEdgeFilter(id: string, softEdgeMm: number, bounds: MapBounds): string {
  const { minX, minY, maxX, maxY } = bounds;
  const padding = softEdgeMm * SOFT_EDGE_REACH + SOFT_EDGE_PADDING_MM;
  const x = minX - padding;
  const y = minY - padding;
  const width = maxX - minX + padding * 2;
  const height = maxY - minY + padding * 2;
  return `<filter id="${id}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="${roundedMm(
    x
  )}" y="${roundedMm(y)}" width="${roundedMm(width)}" height="${roundedMm(height)}"><feGaussianBlur stdDeviation="${roundedMm(
    softEdgeMm
  )}"/></filter>`;
}

export interface SceneRender {
  shapes: SceneShape[][];
  filters: (string | null)[];
  defs: string[];
}

export function tintFilterId(color: string): string {
  const digits = color.replace(/[^0-9a-zA-Z]/g, "").toLowerCase();
  return `asset-tint-${digits === "" ? "none" : digits}`;
}

function tintFilter(color: string): string {
  return `<filter id="${tintFilterId(
    color
  )}" color-interpolation-filters="sRGB"><feFlood flood-color="${escapeAttribute(
    color
  )}" result="tint"/><feComposite in="tint" in2="SourceAlpha" operator="in"/></filter>`;
}

export function sceneRender(
  elements: readonly MapElement[],
  pageWidthMm: number,
  pageHeightMm: number,
  styleId?: string,
  context: SceneContext = {}
): SceneRender {
  const style = styleOf(styleId);
  const resolved = sceneContext(context);
  const needsFaces = elements.some((element) => element.kind === "fill");
  const faces = needsFaces ? sceneFaces(elements) : [];
  const collector: SceneCollector = {
    defs: [],
    textures: new Set(),
    tints: new Set(),
    customFillPatterns: new Set(),
  };
  const shapes: SceneShape[][] = [];
  const filters: (string | null)[] = [];

  for (const element of elements) {
    const area = element.kind === "fill" ? fillArea(element, faces) : null;
    const primitives = elementShapes(
      element,
      area,
      pageWidthMm,
      pageHeightMm,
      style,
      collector,
      resolved
    );
    shapes.push(primitives);
    for (const shape of primitives) {
      if (isImageShape(shape) && shape.tint !== undefined) collector.tints.add(shape.tint);
    }

    const softEdge = softEdgeOf(element);
    const outline = element.kind === "line" ? element.points : (area?.rings.flat() ?? []);
    const bounds = softEdge === null ? null : pointsBounds(outline);
    if (softEdge === null || bounds === null) {
      filters.push(null);
      continue;
    }
    const id = softEdgeFilterId(element.id);
    collector.defs.push(softEdgeFilter(id, softEdge, bounds));
    filters.push(id);
  }

  return {
    shapes,
    filters,
    defs: [
      ...TEXTURE_IDS.filter((texture) => collector.textures.has(texture)).map((texture) =>
        texturePattern(texture, style)
      ),
      ...[...collector.tints].map(tintFilter),
      ...collector.defs,
    ],
  };
}

export function sceneShapes(
  elements: readonly MapElement[],
  pageWidthMm: number,
  pageHeightMm: number,
  styleId?: string,
  context: SceneContext = {}
): SceneShape[][] {
  return sceneRender(elements, pageWidthMm, pageHeightMm, styleId, context).shapes;
}

export function referencedAssetIds(
  elements: readonly MapElement[],
  library: MapLibrary = EMPTY_MAP_LIBRARY
): string[] {
  const ids = new Set<string>();
  const addRef = (ref: string): void => {
    const assetId = parseCustomStampRef(ref);
    if (assetId !== null) ids.add(assetId);
  };
  for (const element of elements) {
    if (element.kind === "image") ids.add(element.assetRef);
    if (element.kind === "stamp") addRef(element.stampRef);
    if (element.kind === "fill" && element.content.customFill !== undefined) {
      const customFill = library.customFills.get(element.content.customFill);
      if (customFill === undefined) continue;
      if (customFill.texture !== undefined) ids.add(customFill.texture);
      for (const ref of customFill.stamps ?? []) addRef(ref);
    }
  }
  return [...ids];
}

function escapeAttribute(value: string): string {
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

function isTextShape(shape: SceneShape): shape is TextShape {
  return "text" in shape;
}

export function isImageShape(shape: SceneShape): shape is ImageShape {
  return "kind" in shape && shape.kind === "image";
}

function shapePath(shape: LineShape): string {
  const attributes = [`d="${escapeAttribute(shape.d)}"`];
  if (shape.transform !== undefined)
    attributes.push(`transform="${escapeAttribute(shape.transform)}"`);
  if (shape.stroke === null) {
    attributes.push('stroke="none"');
  } else {
    attributes.push(`stroke="${escapeAttribute(shape.stroke)}"`);
    attributes.push(`stroke-width="${roundedMm(shape.strokeWidth)}"`);
  }
  attributes.push(shape.fill === null ? 'fill="none"' : `fill="${escapeAttribute(shape.fill)}"`);
  if (shape.fillRule !== undefined) attributes.push(`fill-rule="${shape.fillRule}"`);
  if (shape.dash !== null) attributes.push(`stroke-dasharray="${escapeAttribute(shape.dash)}"`);
  if (shape.opacity !== 1) attributes.push(`opacity="${roundedMm(shape.opacity)}"`);
  attributes.push('stroke-linecap="round"', 'stroke-linejoin="round"');
  const path = `<path ${attributes.join(" ")}/>`;
  return shape.clip === undefined ? path : `<g clip-path="url(#${shape.clip})">${path}</g>`;
}

function isHitOnlyShape(shape: SceneShape): boolean {
  return !isTextShape(shape) && !isImageShape(shape) && shape.hitOnly === true;
}

function textContent(shape: TextShape): string {
  const { lines, lineHeight } = shape;
  if (lines !== undefined && lineHeight !== undefined) {
    return lines
      .map(
        (line, index) =>
          `<tspan x="${roundedMm(shape.x)}" y="${roundedMm(shape.y + index * lineHeight)}">${escapeAttribute(line)}</tspan>`
      )
      .join("");
  }
  if (shape.path === undefined) return escapeAttribute(shape.text);
  return `<textPath href="#${escapeAttribute(shape.path.id)}" startOffset="50%">${escapeAttribute(
    shape.text
  )}</textPath>`;
}

function shapeText(shape: TextShape): string {
  const attributes: string[] = [];
  if (shape.path === undefined) {
    attributes.push(`x="${roundedMm(shape.x)}"`, `y="${roundedMm(shape.y)}"`);
  }
  attributes.push(
    `font-size="${roundedMm(shape.size)}"`,
    `font-family="${escapeAttribute(shape.font)}"`
  );
  if (shape.letterSpacing !== undefined) {
    attributes.push(`letter-spacing="${roundedMm(shape.letterSpacing)}"`);
  }
  attributes.push(`text-anchor="${shape.anchor}"`);
  if (shape.placeholder === true) attributes.push('font-style="italic"');
  if (shape.opacity !== undefined) attributes.push(`opacity="${shape.opacity}"`);
  if (shape.style !== undefined) attributes.push(`style="${escapeAttribute(shape.style)}"`);
  if (shape.transform !== undefined) {
    attributes.push(`transform="${escapeAttribute(shape.transform)}"`);
  }
  const body = textContent(shape);
  const fill = `fill="${escapeAttribute(shape.fill)}"`;
  const halo =
    shape.halo === undefined
      ? ""
      : `<text ${[
          ...attributes,
          'fill="none"',
          `stroke="${escapeAttribute(shape.halo.color)}"`,
          `stroke-width="${roundedMm(shape.halo.width)}"`,
          'stroke-linejoin="round"',
        ].join(" ")}>${body}</text>`;
  return `${halo}<text ${[...attributes, fill].join(" ")}>${body}</text>`;
}

function shapeImage(shape: ImageShape): string {
  const left = shape.x - shape.width / 2;
  const top = shape.y - shape.height / 2;
  const attributes = [
    `href="asset:${escapeAttribute(shape.assetId)}"`,
    `x="${roundedMm(left)}"`,
    `y="${roundedMm(top)}"`,
    `width="${roundedMm(shape.width)}"`,
    `height="${roundedMm(shape.height)}"`,
    'preserveAspectRatio="xMidYMid meet"',
  ];
  if (shape.rotation !== 0) {
    attributes.push(
      `transform="rotate(${roundedMm(shape.rotation)} ${roundedMm(shape.x)} ${roundedMm(shape.y)})"`
    );
  }
  if (shape.opacity !== 1) attributes.push(`opacity="${roundedMm(shape.opacity)}"`);
  if (shape.tint !== undefined) attributes.push(`filter="url(#${tintFilterId(shape.tint)})"`);
  const image = `<image ${attributes.join(" ")}/>`;
  return shape.clip === undefined ? image : `<g clip-path="url(#${shape.clip})">${image}</g>`;
}

function elementGroup(
  element: MapElement,
  shapes: readonly SceneShape[],
  selected: boolean,
  softEdgeFilterId: string | null
): string {
  const attributes = [`data-element-id="${escapeAttribute(element.id)}"`];
  if (selected) attributes.push('data-selected="true"');
  if (softEdgeFilterId !== null) attributes.push(`filter="url(#${softEdgeFilterId})"`);
  const primitives = shapes
    .filter((shape) => !isHitOnlyShape(shape))
    .map((shape) =>
      isTextShape(shape)
        ? shapeText(shape)
        : isImageShape(shape)
          ? shapeImage(shape)
          : shapePath(shape)
    );
  return `<g ${attributes.join(" ")}>${primitives.join("")}</g>`;
}

export interface SceneOptions extends SceneContext {
  selectedId?: string;
  widthPx?: number;
}

export function sceneToSvg(
  map: Pick<MapDocument, "page" | "elements"> & { styleId?: string },
  options: SceneOptions = {}
): string {
  const { widthMm, heightMm } = map.page;
  const style = styleOf(map.styleId);
  const pixelSize =
    options.widthPx !== undefined && Number.isFinite(options.widthPx) && options.widthPx > 0
      ? ` width="${roundedMm(options.widthPx)}" height="${roundedMm(
          (heightMm * options.widthPx) / widthMm
        )}"`
      : "";
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${roundedMm(widthMm)} ${roundedMm(
      heightMm
    )}"${pixelSize}>`,
    background(widthMm, heightMm, style),
  ];

  const render = sceneRender(map.elements, widthMm, heightMm, style, options);
  if (render.defs.length > 0) parts.push(`<defs>${render.defs.join("")}</defs>`);
  map.elements.forEach((element, index) => {
    if (element.hidden || render.shapes[index].length === 0) return;
    parts.push(
      elementGroup(
        element,
        render.shapes[index],
        options.selectedId === element.id,
        render.filters[index]
      )
    );
  });

  parts.push("</svg>");
  return parts.join("");
}

const STAMP_PREVIEW_PAGE_MM = 16;

const STAMP_PREVIEW_ART_MM = 12;

export interface StampPreviewOptions {
  styleId?: string;
  library?: MapLibrary;
  picture?: string;
}

export function stampPreview(stampRef: string, options: StampPreviewOptions = {}): string {
  const side = STAMP_PREVIEW_PAGE_MM;
  const library = options.library ?? EMPTY_MAP_LIBRARY;
  const assetId = parseCustomStampRef(stampRef);
  const asset = assetId === null ? undefined : library.assets.get(assetId);
  const [width, height] =
    asset !== undefined
      ? [asset.width, asset.height]
      : (stampArt(stampRef)?.viewBox.slice(2) ?? [1, 1]);
  const drawable = assetId === null || (asset !== undefined && options.picture !== undefined);
  const stamp: MapStampElement = {
    id: "preview",
    kind: "stamp",
    name: "",
    hidden: false,
    locked: false,
    stampRef,
    transform: {
      x: side / 2,
      y: side / 2,
      size: STAMP_PREVIEW_ART_MM * Math.min(1, width / height),
      rotation: 0,
    },
  };
  let svg = sceneToSvg(
    {
      page: { preset: "square", widthMm: side, heightMm: side },
      elements: drawable ? [stamp] : [],
      styleId: options.styleId,
    },
    { library }
  );
  if (drawable && assetId !== null && options.picture !== undefined) {
    svg = svg.replace(
      `href="asset:${escapeAttribute(assetId)}"`,
      () => `href="${escapeAttribute(options.picture ?? "")}"`
    );
  }
  if (!drawable) {
    const inset = (side - STAMP_PREVIEW_ART_MM) / 2;
    const ink = resolveColor(styleOf(options.styleId), undefined, "ink");
    svg = svg.replace(
      "</svg>",
      `<rect x="${inset}" y="${inset}" width="${STAMP_PREVIEW_ART_MM}" height="${STAMP_PREVIEW_ART_MM}" rx="1.5" fill="none" stroke="${ink}" stroke-width="0.5" stroke-dasharray="1.5 1"/></svg>`
    );
  }
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function addElement(elements: readonly MapElement[], element: MapElement): MapElement[] {
  return [...elements, element];
}

export function removeElement(elements: readonly MapElement[], id: string): MapElement[] {
  return elements.filter((element) => element.id !== id);
}

export function renameElement(
  elements: readonly MapElement[],
  id: string,
  name: string
): MapElement[] {
  return elements.map((element) => (element.id === id ? { ...element, name } : element));
}

export function setHidden(
  elements: readonly MapElement[],
  id: string,
  hidden: boolean
): MapElement[] {
  return elements.map((element) => (element.id === id ? { ...element, hidden } : element));
}

export function setLocked(
  elements: readonly MapElement[],
  id: string,
  locked: boolean
): MapElement[] {
  return elements.map((element) => (element.id === id ? { ...element, locked } : element));
}

export const ELEMENT_HANDLE_SETS = ["corners", "all", "label"] as const;
export type ElementHandleSet = (typeof ELEMENT_HANDLE_SETS)[number];

export interface ElementTransformBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface ElementTransform {
  box: ElementTransformBox;
  handles: ElementHandleSet;
  minSize: number;
}

function stampBoxRatio(element: MapStampElement, library: MapLibrary): number {
  if (element.stampRef === SCALE_BAR_STAMP_REF) return SCALE_BAR_HEIGHT_RATIO;
  const assetId = parseCustomStampRef(element.stampRef);
  if (assetId !== null) {
    const asset = library.assets.get(assetId);
    return asset === undefined || !(asset.width > 0) ? 1 : asset.height / asset.width;
  }
  const art = stampArt(element.stampRef);
  const [, , width, height] = art?.viewBox ?? [0, 0, 1, 1];
  return width > 0 ? height / width : 1;
}

export function elementTransform(
  element: MapElement,
  library: MapLibrary = EMPTY_MAP_LIBRARY,
  labelPlaceholder?: string
): ElementTransform | null {
  if (element.kind === "stamp") {
    const { x, y, size, rotation } = element.transform;
    return {
      box: { x, y, width: size, height: size * stampBoxRatio(element, library), rotation },
      handles: "corners",
      minSize: MIN_STAMP_SIZE_MM,
    };
  }
  if (element.kind === "image") {
    const asset = library.assets.get(element.assetRef);
    const { x, y, size, rotation } = element.transform;
    const ratio = asset === undefined || !(asset.width > 0) ? 1 : asset.height / asset.width;
    return {
      box: { x, y, width: size, height: size * ratio, rotation },
      handles: "corners",
      minSize: MIN_STAMP_SIZE_MM,
    };
  }
  if (element.kind === "line") {
    const shape = element.shape;
    if (shape === undefined || element.roughened || element.convertedFrom !== undefined) {
      return null;
    }
    return {
      box: {
        x: shape.cx,
        y: shape.cy,
        width: shape.width,
        height: shape.height,
        rotation: shape.rotation,
      },
      handles: "all",
      minSize: MIN_SHAPE_SIZE_MM,
    };
  }
  if (element.kind === "label") {
    const layout = layoutLabel(element, labelPlaceholder);
    const [x, y] = labelBoxCentre(element, layout.height);
    return {
      box: {
        x,
        y,
        width: layout.width,
        height: layout.height,
        rotation: element.rotation,
      },
      handles: "label",
      minSize: MIN_LABEL_WIDTH_MM,
    };
  }
  return null;
}

export function labelBoxCentre(
  label: Pick<MapLabelElement, "x" | "y" | "rotation" | "size">,
  height: number
): MapPoint {
  return towardBoxTop([label.x, label.y], label.size - height / 2, label.rotation);
}

export function labelPointFromBox(
  centre: MapPoint,
  height: number,
  size: number,
  rotation: number
): MapPoint {
  return towardBoxTop(centre, height / 2 - size, rotation);
}

export function canMove(element: MapElement): boolean {
  return (
    !element.locked &&
    (element.kind === "line" ||
      element.kind === "stamp" ||
      element.kind === "label" ||
      element.kind === "image" ||
      isAreaFill(element))
  );
}

export function moveElement(
  elements: readonly MapElement[],
  id: string,
  dx: number,
  dy: number
): MapElement[] {
  return elements.map((element) => {
    if (element.id !== id || element.locked) return element;
    if (element.kind === "stamp" || element.kind === "image") {
      return {
        ...element,
        transform: {
          ...element.transform,
          x: element.transform.x + dx,
          y: element.transform.y + dy,
        },
      };
    }
    if (element.kind === "label") return { ...element, x: element.x + dx, y: element.y + dy };
    if (element.kind === "fill") {
      const { outline } = element;
      if (outline === undefined) return element;
      return {
        ...element,
        anchor: [element.anchor[0] + dx, element.anchor[1] + dy],
        outline: {
          ...outline,
          points: outline.points.map(([x, y]): MapPoint => [x + dx, y + dy]),
        },
      };
    }
    if (element.kind !== "line") return element;
    const moved: MapLineElement = {
      ...element,
      points: element.points.map(([x, y]): MapPoint => [x + dx, y + dy]),
    };
    if (element.shape !== undefined) {
      moved.shape = { ...element.shape, cx: element.shape.cx + dx, cy: element.shape.cy + dy };
    }
    return moved;
  });
}

export function reorder(
  elements: readonly MapElement[],
  id: string,
  direction: "forward" | "backward"
): MapElement[] {
  const index = elements.findIndex((element) => element.id === id);
  const target = direction === "forward" ? index + 1 : index - 1;
  if (index === -1 || target < 0 || target >= elements.length) return [...elements];
  const reordered = [...elements];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}
