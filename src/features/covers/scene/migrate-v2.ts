// Forward migration from Cover scene v1 (and legacy Fabric JSON) to v2.
// v2 turns a box about its centre; v1 turned it about its top-left corner, so
// every boxed Layer gets a new origin. `v2.ts` owns the target types.

import { loadScene } from "@/features/covers/scene/migrate";
import type {
  Background,
  CoverDoc,
  CoverScene,
  ImageLayer,
  Layer,
  ShapeLayer,
  TextLayer,
} from "@/features/covers/scene/schema";
import {
  COVER_V2_SCHEMA_VERSION,
  type CoverBackground,
  type CoverBox,
  type CoverLabel,
  type CoverLayer,
  type CoverLayerBase,
  type CoverLine,
  type CoverPicture,
  type CoverSceneV2,
  type CoverShape,
  type CoverStroke,
} from "@/features/covers/scene/v2";

/** Fabric multiplies a v1 font's `lineHeight` by this factor when drawing text. */
export const FABRIC_LINE_HEIGHT_FACTOR = 1.13;

const DEG_TO_RAD = Math.PI / 180;

type ImagePool = CoverSceneV2["images"];

/** The same fresh-id helper v1 uses for the layers it creates while migrating. */
function genId(): string {
  return crypto.randomUUID();
}

/** Store a data URL once, sharing its id between every Layer and Background that uses it. */
function internImage(images: ImagePool, src: string): string {
  if (src === "") return "";
  const existing = Object.entries(images).find(([, value]) => value === src)?.[0];
  if (existing !== undefined) return existing;
  const id = genId();
  images[id] = src;
  return id;
}

function layerBase(layer: Layer): CoverLayerBase {
  return {
    id: layer.id,
    name: layer.name,
    opacity: layer.opacity,
    locked: layer.locked,
    hidden: layer.hidden,
  };
}

/** The v1 top-left pivot expressed as a v2 centre pivot, with the v1 box kept. */
function boxFrom(layer: Layer): CoverBox {
  const t = layer.rotation * DEG_TO_RAD;
  const cx = layer.x + (layer.width / 2) * Math.cos(t) - (layer.height / 2) * Math.sin(t);
  const cy = layer.y + (layer.width / 2) * Math.sin(t) + (layer.height / 2) * Math.cos(t);
  return {
    x: cx - layer.width / 2,
    y: cy - layer.height / 2,
    width: layer.width,
    height: layer.height,
    rotation: layer.rotation,
  };
}

function labelFrom(layer: TextLayer): CoverLabel {
  const curved = !!layer.curve && layer.curve.spread > 0;
  const s = curved ? (layer.curve?.spread ?? 0) * DEG_TO_RAD : 0;
  const r = curved ? layer.width / s : 0;
  // Curved text turns about the v1 box's centre; its v2 box narrows to the chord about it.
  const box = boxFrom(layer);
  const width = curved ? 2 * r * Math.sin(s / 2) : layer.width;
  const bend = curved ? r * (1 - Math.cos(s / 2)) : 0;

  return {
    ...layerBase(layer),
    kind: "label",
    ...box,
    x: box.x + (layer.width - width) / 2,
    width,
    text: layer.text,
    font: layer.font.family,
    size: layer.font.size,
    weight: layer.font.weight,
    italic: layer.font.style === "italic",
    align: layer.align,
    letterSpacing: layer.font.letterSpacing,
    lineHeight: layer.font.lineHeight * FABRIC_LINE_HEIGHT_FACTOR,
    sizing: "fixed",
    bend,
    fill: layer.fill,
    ...(layer.stroke ? { stroke: layer.stroke } : {}),
    ...(layer.shadow ? { shadow: layer.shadow } : {}),
  };
}

function pictureFrom(layer: ImageLayer, images: ImagePool): CoverPicture {
  return {
    ...layerBase(layer),
    kind: "picture",
    ...boxFrom(layer),
    image: internImage(images, layer.src),
    ...(layer.filters ? { filters: layer.filters } : {}),
  };
}

function backgroundFrom(background: Background, images: ImagePool): CoverBackground {
  if (background.type !== "image") return background;
  const { src, ...rest } = background;
  return { ...rest, image: internImage(images, src) };
}

function lineStroke(layer: ShapeLayer): CoverStroke {
  return {
    color: layer.stroke?.color ?? (layer.fill.type === "solid" ? layer.fill.color : "#888888"),
    width: layer.stroke?.width ?? 2,
  };
}

function shapeFrom(layer: ShapeLayer): CoverShape | CoverLine {
  if (layer.shape === "line") {
    const t = layer.rotation * DEG_TO_RAD;
    const points: [number, number][] = [
      [layer.x, layer.y],
      [layer.x + layer.width * Math.cos(t), layer.y + layer.width * Math.sin(t)],
    ];
    return {
      ...layerBase(layer),
      kind: "line",
      points,
      closed: false,
      curves: points.slice(1).map(() => false),
      stroke: lineStroke(layer),
    };
  }

  return {
    ...layerBase(layer),
    kind: "shape",
    ...boxFrom(layer),
    shape: layer.shape === "rect" ? "rectangle" : "ellipse",
    cornerRadius: layer.shape === "rect" ? (layer.radius ?? 0) : 0,
    fill: layer.fill,
    ...(layer.stroke ? { stroke: layer.stroke } : {}),
  };
}

function layerToV2(layer: Layer, images: ImagePool): CoverLayer {
  if (layer.type === "text") return labelFrom(layer);
  if (layer.type === "image") return pictureFrom(layer, images);
  return shapeFrom(layer);
}

/** Migrate a v1 Cover scene to v2. Pure: the input scene is never changed. */
export function sceneToV2(scene: CoverScene): CoverSceneV2 {
  const images: ImagePool = {};
  return {
    schemaVersion: COVER_V2_SCHEMA_VERSION,
    doc: { ...scene.doc },
    background: backgroundFrom(scene.background, images),
    images,
    layers: scene.layers.map((layer) => layerToV2(layer, images)),
  };
}

function isV2OrNewer(parsed: unknown): parsed is CoverSceneV2 {
  if (!parsed || typeof parsed !== "object") return false;
  const version = (parsed as Record<string, unknown>).schemaVersion;
  return typeof version === "number" && version >= COVER_V2_SCHEMA_VERSION;
}

/** True when raw is a Cover already saved as v2 or newer. */
export function isStoredV2(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    return isV2OrNewer(JSON.parse(raw));
  } catch {
    return false;
  }
}

/** Load any persisted Cover (v2+, v1, or legacy Fabric JSON) as a v2 scene. */
export function loadSceneV2(raw: string | null | undefined, fallbackDoc: CoverDoc): CoverSceneV2 {
  if (raw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (isV2OrNewer(parsed)) {
      const scene = parsed as CoverSceneV2 & { images?: ImagePool };
      return scene.images === undefined ? { ...scene, images: {} } : scene;
    }
  }
  return sceneToV2(loadScene(raw, fallbackDoc));
}

/** True when the scene was saved by a newer Maibuk; it must open read-only. */
export function isNewerSceneV2(scene: CoverSceneV2): boolean {
  return scene.schemaVersion > COVER_V2_SCHEMA_VERSION;
}
