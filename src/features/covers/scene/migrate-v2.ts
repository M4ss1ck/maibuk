import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/design/scene/model";
import { loadScene } from "@/features/covers/scene/migrate";
import type { Background, DesignDoc } from "@/features/design/scene/paint-types";
import type {
  CoverScene,
  ImageLayer,
  Layer,
  ShapeLayer,
  TextLayer,
} from "@/features/covers/scene/schema";
import {
  DESIGN_SCHEMA_VERSION,
  type DesignBackground,
  type DesignBox,
  type DesignLabel,
  type DesignLayer,
  type DesignLayerBase,
  type DesignLine,
  type DesignPicture,
  type DesignScene,
  type DesignShape,
  type DesignStroke,
} from "@/features/design/scene/model";

export { FABRIC_LINE_HEIGHT_FACTOR };

const DEG_TO_RAD = Math.PI / 180;

type ImagePool = DesignScene["images"];

function genId(): string {
  return crypto.randomUUID();
}

function internImage(images: ImagePool, src: string): string {
  if (src === "") return "";
  const existing = Object.entries(images).find(([, value]) => value === src)?.[0];
  if (existing !== undefined) return existing;
  const id = genId();
  images[id] = src;
  return id;
}

function layerBase(layer: Layer): DesignLayerBase {
  return {
    id: layer.id,
    name: layer.name,
    opacity: layer.opacity,
    locked: layer.locked,
    hidden: layer.hidden,
  };
}

function boxFrom(layer: Layer): DesignBox {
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

function labelFrom(layer: TextLayer): DesignLabel {
  const curved = !!layer.curve && layer.curve.spread > 0;
  const s = curved ? (layer.curve?.spread ?? 0) * DEG_TO_RAD : 0;
  const r = curved ? layer.width / s : 0;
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

function pictureFrom(layer: ImageLayer, images: ImagePool): DesignPicture {
  return {
    ...layerBase(layer),
    kind: "picture",
    ...boxFrom(layer),
    image: internImage(images, layer.src),
    ...(layer.filters ? { filters: layer.filters } : {}),
  };
}

function backgroundFrom(background: Background, images: ImagePool): DesignBackground {
  if (background.type !== "image") return background;
  const { src, ...rest } = background;
  return { ...rest, image: internImage(images, src) };
}

function lineStroke(layer: ShapeLayer): DesignStroke {
  return {
    color: layer.stroke?.color ?? (layer.fill.type === "solid" ? layer.fill.color : "#888888"),
    width: layer.stroke?.width ?? 2,
  };
}

function shapeFrom(layer: ShapeLayer): DesignShape | DesignLine {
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

function layerToV2(layer: Layer, images: ImagePool): DesignLayer {
  if (layer.type === "text") return labelFrom(layer);
  if (layer.type === "image") return pictureFrom(layer, images);
  return shapeFrom(layer);
}

export function sceneToV2(scene: CoverScene): DesignScene {
  const images: ImagePool = {};
  return {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    doc: { ...scene.doc },
    background: backgroundFrom(scene.background, images),
    images,
    layers: scene.layers.map((layer) => layerToV2(layer, images)),
  };
}

function isV2OrNewer(parsed: unknown): parsed is DesignScene {
  if (!parsed || typeof parsed !== "object") return false;
  const version = (parsed as Record<string, unknown>).schemaVersion;
  return typeof version === "number" && version >= DESIGN_SCHEMA_VERSION;
}

export function isStoredV2(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    return isV2OrNewer(JSON.parse(raw));
  } catch {
    return false;
  }
}

export function loadSceneV2(raw: string | null | undefined, fallbackDoc: DesignDoc): DesignScene {
  if (raw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (isV2OrNewer(parsed)) {
      const scene = parsed as DesignScene & { images?: ImagePool };
      return scene.images === undefined ? { ...scene, images: {} } : scene;
    }
  }
  return sceneToV2(loadScene(raw, fallbackDoc));
}

export function isNewerSceneV2(scene: DesignScene): boolean {
  return scene.schemaVersion > DESIGN_SCHEMA_VERSION;
}
