import { shapeOutline, type TransformBox } from "@/features/design/editor/geometry";
import { createHistory, type History } from "@/features/design/editor/history";
import {
  eraseDesignLines,
  pourDesignFill,
  reconcileDesignFills,
} from "@/features/design/editor/map-bridge";
import { addToImagePool } from "@/features/design/image-ingest";
import { FABRIC_LINE_HEIGHT_FACTOR } from "@/features/design/scene/model";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import type {
  DesignBackground,
  DesignBox,
  DesignFill,
  DesignLabel,
  DesignLayer,
  DesignLine,
  DesignLineShape,
  DesignMedia,
  DesignPicture,
  DesignScene,
  DesignShape,
} from "@/features/design/scene/model";
import { MIN_LABEL_WIDTH } from "@/lib/label-layout";
import { snapBox } from "@/lib/snap";

export interface DesignBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type DesignAlignEdge = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export type DesignTool =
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

type LayerPatch<T extends DesignLayer> = Partial<Omit<T, "id" | "kind">>;

export type DesignLayerPatch =
  | LayerPatch<DesignLabel>
  | LayerPatch<DesignPicture>
  | LayerPatch<DesignShape>
  | LayerPatch<DesignMedia>
  | (Omit<LayerPatch<DesignLine>, "shape"> & { shape?: Partial<DesignLineShape> })
  | LayerPatch<DesignFill>;

export type DesignAction =
  | { type: "select"; id: string | null }
  | { type: "setBox"; id: string; box: DesignBox }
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
  | { type: "align"; edge: DesignAlignEdge }
  | { type: "add"; layer: DesignLayer }
  | { type: "update"; id: string; patch: DesignLayerPatch }
  | { type: "addPicture"; src: string; width: number; height: number }
  | { type: "addMedia"; layer: DesignMedia; poster: string | null }
  | { type: "setBackground"; background: DesignBackground }
  | { type: "setBackgroundImage"; src: string }
  | { type: "erase"; path: [number, number][]; radius: number }
  | { type: "pour"; point: [number, number]; color: string }
  | { type: "replace"; scene: DesignScene }
  | { type: "undo" }
  | { type: "redo" };

export const DESIGN_DRAFT_ID = "cover-draw-preview";

export interface DesignEditorSnapshot {
  readonly scene: DesignScene;
  readonly selectedId: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly dirty: boolean;
}

export interface DesignEditor {
  readonly scene: DesignScene;
  readonly selectedId: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly dirty: boolean;
  subscribe(listener: () => void): () => void;
  getSnapshot(): DesignEditorSnapshot;
  dispatch(action: DesignAction): void;
  preview(scene: DesignScene | null): void;
  markSaved(): void;
  refresh(): void;
}

export type DesignHistory = Pick<
  History<DesignScene>,
  "current" | "canUndo" | "canRedo" | "commit" | "undo" | "redo"
>;

type BoxedLayer = DesignLabel | DesignPicture | DesignShape;

function isBoxed(layer: DesignLayer): layer is BoxedLayer {
  return layer.kind !== "line" && layer.kind !== "fill";
}

export function layerBounds(
  layer: DesignLayer,
  measureHeight?: (label: DesignLabel) => number
): DesignBounds {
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

export function toTransformBox(box: DesignBox): TransformBox {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    width: box.width,
    height: box.height,
    rotation: box.rotation,
  };
}

export function fromTransformBox(box: TransformBox): DesignBox {
  return {
    x: box.x - box.width / 2,
    y: box.y - box.height / 2,
    width: box.width,
    height: box.height,
    rotation: box.rotation,
  };
}

const MIN_SHAPE_SIDES = 3;
const MAX_SHAPE_SIDES = 12;

function clampedShape(shape: DesignLineShape): DesignLineShape {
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

function patchedLayer(layer: DesignLayer, patch: DesignLayerPatch): DesignLayer | null {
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
    const next: DesignLine = {
      ...layer,
      ...(rest as Partial<DesignLine>),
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
  const next = { ...(layer as object), ...(patch as object) } as DesignLayer;
  if (next.kind === "label") {
    if (!Number.isFinite(next.width) || !Number.isFinite(next.size)) return null;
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

export function newCoverLabel(
  at: [number, number],
  doc: DesignDoc,
  name = "Label",
  fill = "#ffffff"
): DesignLabel {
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

function fitLine(line: DesignLine, box: DesignBox): DesignLine {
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

function withBox(layer: DesignLayer, box: DesignBox): DesignLayer {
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

function moved(layer: DesignLayer, dx: number, dy: number): DesignLayer {
  if (dx === 0 && dy === 0) return layer;
  if (layer.kind === "fill") {
    return { ...layer, anchor: [layer.anchor[0] + dx, layer.anchor[1] + dy] };
  }
  if (layer.kind === "line") {
    return {
      ...layer,
      points: layer.points.map(([x, y]) => [x + dx, y + dy] as [number, number]),
      ...(layer.shape === undefined
        ? {}
        : { shape: { ...layer.shape, cx: layer.shape.cx + dx, cy: layer.shape.cy + dy } }),
    };
  }
  return { ...layer, x: layer.x + dx, y: layer.y + dy };
}

function replaceLayer(
  scene: DesignScene,
  id: string,
  update: (layer: DesignLayer) => DesignLayer
): DesignScene {
  const index = scene.layers.findIndex((layer) => layer.id === id);
  if (index === -1) return scene;
  const layer = scene.layers[index];
  const next = update(layer);
  if (next === layer) return scene;
  const layers = scene.layers.slice();
  layers[index] = next;
  return { ...scene, layers };
}

function moveLayer(scene: DesignScene, id: string, dx: number, dy: number): DesignScene {
  const layer = scene.layers.find((candidate) => candidate.id === id);
  if (!layer || layer.locked) return scene;
  return replaceLayer(scene, id, (candidate) => moved(candidate, dx, dy));
}

function normalizedTurn(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function aligned(layer: DesignLayer, edge: DesignAlignEdge, doc: DesignDoc): DesignLayer {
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

function reordered(scene: DesignScene, id: string, step: number): DesignScene {
  const from = scene.layers.findIndex((layer) => layer.id === id);
  if (from === -1) return scene;
  const to = Math.max(0, Math.min(from + step, scene.layers.length - 1));
  if (to === from) return scene;
  const layers = scene.layers.slice();
  const [layer] = layers.splice(from, 1);
  layers.splice(to, 0, layer);
  return { ...scene, layers };
}

export function snapMove(
  scene: DesignScene,
  id: string,
  proposed: DesignBox,
  zoom: number,
  options: { thresholdPx?: number } = {}
): { box: DesignBox; guideX: number | null; guideY: number | null } {
  const layer = scene.layers.find((candidate) => candidate.id === id);
  if (!layer || layer.kind === "fill") return { box: proposed, guideX: null, guideY: null };
  const moving = layer.kind === "line" ? fitLine(layer, proposed) : withBox(layer, proposed);
  const { width: pageWidth, height: pageHeight, safeMargin } = scene.doc;
  const targets: DesignBounds[] = [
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

export function createDesignEditor(
  initialScene: DesignScene,
  history: DesignHistory = createHistory(initialScene)
): DesignEditor {
  let savedScene = initialScene;
  let selectedId: string | null = null;
  let previewScene: DesignScene | null = null;
  const listeners = new Set<() => void>();

  const shownScene = () => previewScene ?? history.current;
  const makeSnapshot = (): DesignEditorSnapshot => ({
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

  function commit(next: DesignScene): void {
    if (next === history.current) return;
    history.commit(next);
    previewScene = null;
  }

  function validSelection(id: string | null): string | null {
    if (id === null) return null;
    return history.current.layers.some((layer) => layer.id === id && !layer.hidden) ? id : null;
  }

  function dispatch(action: DesignAction): void {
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
        if (edited !== scene) commit(reconcileDesignFills(scene, edited));
        break;
      }
      case "moveBy": {
        const target = scene.layers.find((layer) => layer.id === action.id);
        if (!target || target.locked) break;
        const edited = moveLayer(scene, action.id, action.dx, action.dy);
        if (edited !== scene) {
          commit(
            reconcileDesignFills(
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
            reconcileDesignFills(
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
        commit(reconcileDesignFills(scene, edited));
        if (selectedId === action.id) selectedId = null;
        break;
      }
      case "duplicate": {
        const index = scene.layers.findIndex((layer) => layer.id === action.id);
        if (index === -1) return;
        const source = scene.layers[index];
        const id = crypto.randomUUID();
        const copy: DesignLayer =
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
              : { ...source, id, x: source.x + 20, y: source.y + 20 };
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
        commit(reconcileDesignFills(scene, edited));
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
        const picture: DesignPicture = {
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
      case "addMedia": {
        const pool =
          action.poster === null
            ? { images: scene.images, id: null }
            : addToImagePool(scene.images, action.poster, () => crypto.randomUUID());
        const layer = { ...action.layer, poster: pool.id };
        commit({ ...scene, images: pool.images, layers: [...scene.layers, layer] });
        selectedId = layer.id;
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
        const background: DesignBackground = {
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
        commit(eraseDesignLines(scene, action.path, action.radius, () => crypto.randomUUID()));
        break;
      case "pour":
        commit(pourDesignFill(scene, action.point, action.color, () => crypto.randomUUID()));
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
      previewScene = nextScene === null ? null : reconcileDesignFills(history.current, nextScene);
      notify();
    },
    refresh() {
      previewScene = null;
      selectedId = validSelection(selectedId);
      notify();
    },
    markSaved() {
      if (savedScene === history.current) return;
      savedScene = history.current;
      notify();
    },
  };
}
