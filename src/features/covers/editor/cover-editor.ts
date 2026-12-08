// The Cover Designer's editing rules as a framework-free state machine: actions
// in, next Cover scene out. History holds whole scenes; selection is transient.

import { shapeOutline, type TransformBox } from "@/features/covers/editor/geometry";
import { createHistory } from "@/features/covers/editor/history";
import {
  eraseCoverLines,
  pourCoverFill,
  reconcileCoverFills,
} from "@/features/covers/editor/map-bridge";
import { addToImagePool } from "@/features/covers/image-ingest";
import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/covers/scene/migrate-v2";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type {
  CoverBackground,
  CoverBox,
  CoverFill,
  CoverLabel,
  CoverLayer,
  CoverLine,
  CoverLineShape,
  CoverPicture,
  CoverSceneV2,
  CoverShape,
} from "@/features/covers/scene/v2";
import { MIN_LABEL_WIDTH } from "@/lib/label-layout";
import { snapBox } from "@/lib/snap";

export interface CoverBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CoverAlignEdge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export type CoverTool =
  | "select"
  | "hand"
  | "text"
  | "pencil"
  | "pen"
  | "ellipse"
  | "rectangle"
  | "polygon"
  | "eraser"
  | "bucket"
  | "insert";

type LayerPatch<T extends CoverLayer> = Partial<Omit<T, "id" | "kind">>;

/** A kind's own fields, minus its identity; a line's Shape may be patched in part. */
export type CoverLayerPatch =
  | LayerPatch<CoverLabel>
  | LayerPatch<CoverPicture>
  | LayerPatch<CoverShape>
  | (Omit<LayerPatch<CoverLine>, "shape"> & { shape?: Partial<CoverLineShape> })
  | LayerPatch<CoverFill>;

export type CoverAction =
  | { type: "select"; id: string | null }
  | { type: "setBox"; id: string; box: CoverBox }
  | { type: "moveBy"; id: string; dx: number; dy: number }
  | { type: "nudge"; dx: number; dy: number }
  | { type: "turnBy"; degrees: number }
  | { type: "setOpacity"; id: string; opacity: number }
  | { type: "rename"; id: string; name: string }
  | { type: "toggleHidden"; id: string }
  | { type: "toggleLocked"; id: string }
  | { type: "remove"; id: string }
  | { type: "duplicate"; id: string }
  | { type: "moveUp"; id: string }
  | { type: "moveDown"; id: string }
  | { type: "align"; edge: CoverAlignEdge }
  | { type: "add"; layer: CoverLayer }
  | { type: "update"; id: string; patch: CoverLayerPatch }
  | { type: "addPicture"; src: string; width: number; height: number }
  | { type: "setBackground"; background: CoverBackground }
  | { type: "setBackgroundImage"; src: string }
  | { type: "erase"; path: [number, number][]; radius: number }
  | { type: "pour"; point: [number, number]; color: string }
  | { type: "replace"; scene: CoverSceneV2 }
  | { type: "undo" }
  | { type: "redo" };

/**
 * The id a drawing draft carries while it is only a preview: the Layers card
 * skips it, and every piece an Eraser preview cuts starts with it.
 */
export const COVER_DRAFT_ID = "cover-draw-preview";

export interface CoverEditorSnapshot {
  readonly scene: CoverSceneV2;
  readonly selectedId: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly dirty: boolean;
}

export interface CoverEditor {
  readonly scene: CoverSceneV2;
  readonly selectedId: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly dirty: boolean;
  subscribe(listener: () => void): () => void;
  getSnapshot(): CoverEditorSnapshot;
  dispatch(action: CoverAction): void;
  preview(scene: CoverSceneV2 | null): void;
  markSaved(): void;
}

type BoxedLayer = CoverLabel | CoverPicture | CoverShape;

function isBoxed(layer: CoverLayer): layer is BoxedLayer {
  return layer.kind !== "line" && layer.kind !== "fill";
}

/** The axis-aligned bounds of a Layer. A box turns about its centre; a line uses its points. */
export function layerBounds(
  layer: CoverLayer,
  measureHeight?: (label: CoverLabel) => number
): CoverBounds {
  // A Fill has no box, the way a Line with no points has no bounds.
  if (layer.kind === "fill") return { x: 0, y: 0, width: 0, height: 0 };
  if (layer.kind === "line") {
    if (layer.points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const xs = layer.points.map(([x]) => x);
    const ys = layer.points.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  const height = layer.kind === "label" && measureHeight ? measureHeight(layer) : layer.height;
  const rotation = layer.rotation % 360;
  if (rotation === 0) {
    return { x: layer.x, y: layer.y, width: layer.width, height };
  }
  const halfWidth = layer.width / 2;
  const halfHeight = height / 2;
  const centreX = layer.x + halfWidth;
  const centreY = layer.y + halfHeight;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners: [number, number][] = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [dx, dy] of corners) {
    xs.push(centreX + dx * cos - dy * sin);
    ys.push(centreY + dx * sin + dy * cos);
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** A top-left box as the centre-based box the transform handles work with. */
export function toTransformBox(box: CoverBox): TransformBox {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    width: box.width,
    height: box.height,
    rotation: box.rotation,
  };
}

/** A centre-based transform box back to Cover's top-left box. */
export function fromTransformBox(box: TransformBox): CoverBox {
  return {
    x: box.x - box.width / 2,
    y: box.y - box.height / 2,
    width: box.width,
    height: box.height,
    rotation: box.rotation,
  };
}

/** A Shape keeps its sides in the Map range and its radius within its shorter side. */
const MIN_SHAPE_SIDES = 3;
const MAX_SHAPE_SIDES = 12;

function clampedShape(shape: CoverLineShape): CoverLineShape {
  const sides = Number.isFinite(shape.sides)
    ? Math.min(MAX_SHAPE_SIDES, Math.max(MIN_SHAPE_SIDES, Math.round(shape.sides)))
    : MIN_SHAPE_SIDES;
  return {
    ...shape,
    sides,
    cornerRadius: Math.min(
      Math.min(shape.width, shape.height) / 2,
      Math.max(0, shape.cornerRadius)
    ),
  };
}

function sameFields(before: object, after: object): boolean {
  const left = before as Record<string, unknown>;
  const right = after as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  );
}

/** The Layer a patch asks for, or null when it is invalid or changes nothing. */
function patchedLayer(layer: CoverLayer, patch: CoverLayerPatch): CoverLayer | null {
  if (layer.locked) return null;
  for (const value of Object.values(patch)) {
    if (typeof value === "number" && !Number.isFinite(value)) return null;
  }
  const shapePatch = "shape" in patch && typeof patch.shape === "object" ? patch.shape : undefined;
  if (layer.kind === "line" && layer.shape !== undefined && shapePatch !== undefined) {
    const shape = clampedShape({ ...layer.shape, ...shapePatch });
    const {
      shape: _shape,
      points: _points,
      curves: _curves,
      ...rest
    } = patch as Record<string, unknown>;
    const outline = shapeOutline(shape);
    const next: CoverLine = {
      ...layer,
      ...(rest as Partial<CoverLine>),
      shape,
      points: outline.points.map(([x, y]) => [x, y] as [number, number]),
      curves: [...outline.curves],
    };
    const unchanged =
      sameFields(layer.shape, shape) &&
      Object.keys(rest).every((key) =>
        Object.is(
          (layer as unknown as Record<string, unknown>)[key],
          (next as unknown as Record<string, unknown>)[key]
        )
      );
    return unchanged ? null : next;
  }
  const next = { ...(layer as object), ...(patch as object) } as CoverLayer;
  if (next.kind === "label") {
    if (!Number.isFinite(next.width) || !Number.isFinite(next.size)) return null;
    // A drag or a scale step lands on hundredths, so the card shows a readable size.
    if ("width" in patch && patch.width !== undefined) {
      next.width = Math.max(MIN_LABEL_WIDTH, patch.width);
      next.sizing = "fixed";
    }
    if ("size" in patch && patch.size !== undefined) {
      next.size = Math.max(1, Math.round(patch.size * 100) / 100);
    }
  }
  return sameFields(layer, next) ? null : next;
}

/**
 * A new empty Label for a click, laid out like a migrated Cover Label.
 * `name` is the localized base name the Layers card lists until the text names
 * it, and `fill` is the tool default its text starts in.
 */
export function newCoverLabel(
  at: [number, number],
  doc: CoverDoc,
  name = "Label",
  fill = "#ffffff"
): CoverLabel {
  const size = 40;
  const lineHeight = 1.2 * FABRIC_LINE_HEIGHT_FACTOR;
  const width = Math.max(MIN_LABEL_WIDTH, Math.round(doc.width * 0.8));
  const height = size * lineHeight;
  return {
    id: crypto.randomUUID(),
    name,
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: at[0] - width / 2,
    y: at[1] - height / 2,
    width,
    height,
    rotation: 0,
    text: "",
    font: "Georgia",
    size,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight,
    sizing: "auto",
    bend: 0,
    fill: { type: "solid", color: fill },
  };
}

function fitLine(line: CoverLine, box: CoverBox): CoverLine {
  const bounds = layerBounds(line);
  const scaleX = bounds.width === 0 ? 0 : box.width / bounds.width;
  const scaleY = bounds.height === 0 ? 0 : box.height / bounds.height;
  const points = line.points.map(
    ([x, y]) =>
      [box.x + (x - bounds.x) * scaleX, box.y + (y - bounds.y) * scaleY] as [number, number]
  );
  if (points.every(([x, y], i) => x === line.points[i][0] && y === line.points[i][1])) {
    return line;
  }
  return { ...line, points };
}

function withBox(layer: CoverLayer, box: CoverBox): CoverLayer {
  if (layer.kind === "line") return fitLine(layer, box);
  if (layer.kind === "fill") return layer;
  if (
    layer.x === box.x &&
    layer.y === box.y &&
    layer.width === box.width &&
    layer.height === box.height &&
    layer.rotation === box.rotation
  ) {
    return layer;
  }
  return { ...layer, ...box };
}

function moved(layer: CoverLayer, dx: number, dy: number): CoverLayer {
  if (dx === 0 && dy === 0) return layer;
  if (layer.kind === "fill") {
    return { ...layer, anchor: [layer.anchor[0] + dx, layer.anchor[1] + dy] };
  }
  if (layer.kind === "line") {
    return {
      ...layer,
      points: layer.points.map(([x, y]) => [x + dx, y + dy] as [number, number]),
      // A Shape's handle box is its stored centre, so moving only the outline
      // would leave the box and grips at the old place.
      ...(layer.shape === undefined
        ? {}
        : { shape: { ...layer.shape, cx: layer.shape.cx + dx, cy: layer.shape.cy + dy } }),
    };
  }
  return { ...layer, x: layer.x + dx, y: layer.y + dy };
}

function replaceLayer(
  scene: CoverSceneV2,
  id: string,
  update: (layer: CoverLayer) => CoverLayer
): CoverSceneV2 {
  const index = scene.layers.findIndex((layer) => layer.id === id);
  if (index === -1) return scene;
  const layer = scene.layers[index];
  const next = update(layer);
  if (next === layer) return scene;
  const layers = scene.layers.slice();
  layers[index] = next;
  return { ...scene, layers };
}

function moveLayer(scene: CoverSceneV2, id: string, dx: number, dy: number): CoverSceneV2 {
  const layer = scene.layers.find((candidate) => candidate.id === id);
  if (!layer || layer.locked) return scene;
  return replaceLayer(scene, id, (candidate) => moved(candidate, dx, dy));
}

function normalizedTurn(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function aligned(layer: CoverLayer, edge: CoverAlignEdge, doc: CoverDoc): CoverLayer {
  if (layer.kind === "fill") return layer;
  const bounds = layerBounds(layer);
  let dx = 0;
  let dy = 0;
  switch (edge) {
    case "left":
      dx = -bounds.x;
      break;
    case "hcenter":
      dx = doc.width / 2 - (bounds.x + bounds.width / 2);
      break;
    case "right":
      dx = doc.width - (bounds.x + bounds.width);
      break;
    case "top":
      dy = -bounds.y;
      break;
    case "vcenter":
      dy = doc.height / 2 - (bounds.y + bounds.height / 2);
      break;
    case "bottom":
      dy = doc.height - (bounds.y + bounds.height);
      break;
  }
  return moved(layer, dx, dy);
}

function reordered(scene: CoverSceneV2, id: string, step: number): CoverSceneV2 {
  const from = scene.layers.findIndex((layer) => layer.id === id);
  if (from === -1) return scene;
  const to = Math.max(0, Math.min(from + step, scene.layers.length - 1));
  if (to === from) return scene;
  const layers = scene.layers.slice();
  const [layer] = layers.splice(from, 1);
  layers.splice(to, 0, layer);
  return { ...scene, layers };
}

/**
 * Snap the proposed placement of a Layer to the page, the safe margin, and the
 * bounds of every other visible Layer. The box shifts by the snap delta.
 */
export function snapMove(
  scene: CoverSceneV2,
  id: string,
  proposed: CoverBox,
  zoom: number,
  options: { thresholdPx?: number } = {}
): { box: CoverBox; guideX: number | null; guideY: number | null } {
  const layer = scene.layers.find((candidate) => candidate.id === id);
  if (!layer || layer.kind === "fill") return { box: proposed, guideX: null, guideY: null };
  const moving = layer.kind === "line" ? fitLine(layer, proposed) : withBox(layer, proposed);
  const { width: pageWidth, height: pageHeight, safeMargin } = scene.doc;
  // The page box's start, centre and end lines include the page centre lines.
  const targets: CoverBounds[] = [
    { x: 0, y: 0, width: pageWidth, height: pageHeight },
    {
      x: safeMargin,
      y: safeMargin,
      width: Math.max(0, pageWidth - 2 * safeMargin),
      height: Math.max(0, pageHeight - 2 * safeMargin),
    },
  ];
  for (const other of scene.layers) {
    if (other.id === id || other.hidden || other.kind === "fill") continue;
    targets.push(layerBounds(other));
  }
  const snap = snapBox(layerBounds(moving), targets, {
    thresholdPx: options.thresholdPx ?? 6,
    zoom,
  });
  return {
    box: { ...proposed, x: proposed.x + snap.dx, y: proposed.y + snap.dy },
    guideX: snap.guideX,
    guideY: snap.guideY,
  };
}

export function createCoverEditor(initialScene: CoverSceneV2): CoverEditor {
  const history = createHistory(initialScene);
  let savedScene = initialScene;
  let selectedId: string | null = null;
  let previewScene: CoverSceneV2 | null = null;
  const listeners = new Set<() => void>();

  const shownScene = () => previewScene ?? history.current;
  const makeSnapshot = (): CoverEditorSnapshot => ({
    scene: shownScene(),
    selectedId,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    dirty: history.current !== savedScene,
  });
  let snapshot = makeSnapshot();

  function notify(): void {
    const next = makeSnapshot();
    if (
      next.scene === snapshot.scene &&
      next.selectedId === snapshot.selectedId &&
      next.canUndo === snapshot.canUndo &&
      next.canRedo === snapshot.canRedo &&
      next.dirty === snapshot.dirty
    ) {
      return;
    }
    snapshot = next;
    for (const listener of [...listeners]) listener();
  }

  function commit(next: CoverSceneV2): void {
    if (next === history.current) return;
    history.commit(next);
    previewScene = null;
  }

  function validSelection(id: string | null): string | null {
    if (id === null) return null;
    return history.current.layers.some((layer) => layer.id === id && !layer.hidden) ? id : null;
  }

  function dispatch(action: CoverAction): void {
    const scene = history.current;
    switch (action.type) {
      case "select": {
        const next = validSelection(action.id);
        if (next !== selectedId) {
          selectedId = next;
          notify();
        }
        return;
      }
      case "undo":
        history.undo();
        previewScene = null;
        selectedId = validSelection(selectedId);
        notify();
        return;
      case "redo":
        history.redo();
        previewScene = null;
        selectedId = validSelection(selectedId);
        notify();
        return;
      case "replace":
        commit(action.scene);
        selectedId = null;
        notify();
        return;
      case "setBox": {
        const edited = replaceLayer(scene, action.id, (layer) =>
          layer.locked ? layer : withBox(layer, action.box)
        );
        if (edited !== scene) commit(reconcileCoverFills(scene, edited));
        break;
      }
      case "moveBy": {
        const target = scene.layers.find((layer) => layer.id === action.id);
        if (!target || target.locked) break;
        const edited = moveLayer(scene, action.id, action.dx, action.dy);
        if (edited !== scene) {
          commit(
            reconcileCoverFills(
              scene,
              edited,
              target.kind === "line" ? { dx: action.dx, dy: action.dy } : undefined
            )
          );
        }
        break;
      }
      case "nudge": {
        if (selectedId === null) break;
        const target = scene.layers.find((layer) => layer.id === selectedId);
        if (!target || target.locked) break;
        const edited = moveLayer(scene, selectedId, action.dx, action.dy);
        if (edited !== scene) {
          commit(
            reconcileCoverFills(
              scene,
              edited,
              target.kind === "line" ? { dx: action.dx, dy: action.dy } : undefined
            )
          );
        }
        break;
      }
      case "turnBy": {
        if (selectedId === null) return;
        commit(
          replaceLayer(scene, selectedId, (layer) => {
            if (!isBoxed(layer) || layer.locked) return layer;
            const rotation = normalizedTurn(layer.rotation + action.degrees);
            return rotation === layer.rotation ? layer : { ...layer, rotation };
          })
        );
        break;
      }
      case "setOpacity": {
        const opacity = Math.min(1, Math.max(0, action.opacity));
        commit(
          replaceLayer(scene, action.id, (layer) =>
            layer.locked || layer.opacity === opacity ? layer : { ...layer, opacity }
          )
        );
        break;
      }
      case "rename":
        commit(
          replaceLayer(scene, action.id, (layer) =>
            layer.name === action.name ? layer : { ...layer, name: action.name }
          )
        );
        break;
      case "toggleHidden": {
        commit(replaceLayer(scene, action.id, (layer) => ({ ...layer, hidden: !layer.hidden })));
        if (selectedId === action.id && scene.layers.some((l) => l.id === action.id && !l.hidden)) {
          selectedId = null;
        }
        break;
      }
      case "toggleLocked":
        commit(replaceLayer(scene, action.id, (layer) => ({ ...layer, locked: !layer.locked })));
        break;
      case "remove": {
        if (!scene.layers.some((layer) => layer.id === action.id)) return;
        const edited = {
          ...scene,
          layers: scene.layers.filter((layer) => layer.id !== action.id),
        };
        commit(reconcileCoverFills(scene, edited));
        if (selectedId === action.id) selectedId = null;
        break;
      }
      case "duplicate": {
        const index = scene.layers.findIndex((layer) => layer.id === action.id);
        if (index === -1) return;
        const source = scene.layers[index];
        const id = crypto.randomUUID();
        const copy: CoverLayer =
          source.kind === "line"
            ? {
                ...source,
                id,
                points: source.points.map(([x, y]) => [x + 20, y + 20] as [number, number]),
              }
            : source.kind === "fill"
              ? {
                  ...source,
                  id,
                  anchor: [source.anchor[0] + 20, source.anchor[1] + 20] as [number, number],
                }
              : // A picture copy points at the same image pool entry as its source.
                { ...source, id, x: source.x + 20, y: source.y + 20 };
        const layers = scene.layers.slice();
        layers.splice(index + 1, 0, copy);
        commit({ ...scene, layers });
        selectedId = id;
        break;
      }
      case "moveUp":
        commit(reordered(scene, action.id, 1));
        break;
      case "moveDown":
        commit(reordered(scene, action.id, -1));
        break;
      case "align": {
        if (selectedId === null) return;
        const layer = scene.layers.find((candidate) => candidate.id === selectedId);
        if (!layer || layer.locked) return;
        commit(
          replaceLayer(scene, selectedId, (candidate) => aligned(candidate, action.edge, scene.doc))
        );
        break;
      }
      case "add":
        commit({ ...scene, layers: [...scene.layers, action.layer] });
        selectedId = action.layer.id;
        break;
      case "update": {
        let touched = false;
        const edited = replaceLayer(scene, action.id, (layer) => {
          const next = patchedLayer(layer, action.patch);
          if (next === null) return layer;
          touched = true;
          return next;
        });
        if (!touched) return;
        commit(reconcileCoverFills(scene, edited));
        break;
      }
      case "addPicture": {
        const { src, width, height } = action;
        if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
          return;
        }
        const { images, id: image } = addToImagePool(scene.images, src, () => crypto.randomUUID());
        const scale = Math.min(1, scene.doc.width / width, scene.doc.height / height);
        const fitWidth = width * scale;
        const fitHeight = height * scale;
        const id = crypto.randomUUID();
        const picture: CoverPicture = {
          id,
          name: "Picture",
          opacity: 1,
          locked: false,
          hidden: false,
          kind: "picture",
          x: (scene.doc.width - fitWidth) / 2,
          y: (scene.doc.height - fitHeight) / 2,
          width: fitWidth,
          height: fitHeight,
          rotation: 0,
          image,
        };
        commit({ ...scene, images, layers: [...scene.layers, picture] });
        selectedId = id;
        break;
      }
      case "setBackground":
        if (action.background === scene.background) break;
        commit({ ...scene, background: action.background });
        break;
      case "setBackgroundImage": {
        const { images, id } = addToImagePool(scene.images, action.src, () => crypto.randomUUID());
        const previous = scene.background;
        const filters = previous.type === "image" ? previous.filters : undefined;
        const background: CoverBackground = {
          type: "image",
          image: id,
          fit: "cover",
          opacity: 1,
          ...(filters === undefined ? {} : { filters }),
        };
        if (
          images === scene.images &&
          previous.type === "image" &&
          previous.image === id &&
          previous.fit === "cover" &&
          previous.opacity === 1 &&
          previous.filters === filters
        ) {
          break;
        }
        commit({ ...scene, images, background });
        break;
      }
      case "erase":
        commit(eraseCoverLines(scene, action.path, action.radius, () => crypto.randomUUID()));
        break;
      case "pour":
        commit(pourCoverFill(scene, action.point, action.color, () => crypto.randomUUID()));
        break;
    }
    notify();
  }

  return {
    get scene() {
      return shownScene();
    },
    get selectedId() {
      return selectedId;
    },
    get canUndo() {
      return history.canUndo;
    },
    get canRedo() {
      return history.canRedo;
    },
    get dirty() {
      return history.current !== savedScene;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    dispatch,
    preview(nextScene) {
      if (previewScene === nextScene) return;
      previewScene = nextScene === null ? null : reconcileCoverFills(history.current, nextScene);
      notify();
    },
    markSaved() {
      if (savedScene === history.current) return;
      savedScene = history.current;
      notify();
    },
  };
}
