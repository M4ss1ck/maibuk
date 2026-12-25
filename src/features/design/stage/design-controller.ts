import {
  type DesignEditor,
  fromTransformBox,
  newCoverLabel,
} from "@/features/design/editor/design-editor";
import { shapeOutline } from "@/features/design/editor/geometry";
import { coverShapeFromDrag, smoothCoverStroke } from "@/features/design/editor/map-bridge";
import type { DesignLayer, DesignLine, DesignLineShape } from "@/features/design/scene/model";
import { type DesignStageView, mmToPx, pxToMm } from "@/features/design/stage/frame-scene";
import type {
  FrameToControllerMessage,
  StagePoint,
  StageTool,
} from "@/features/design/stage/frame-protocol";

const MIN_ZOOM = 0.25;
const LABEL_NAME_LENGTH = 40;
const MAX_ZOOM = 4;

export interface CoverLayerNames {
  label: string;
  line: string;
  ellipse: string;
  rectangle: string;
  polygon: string;
}

export interface CoverControllerOptions {
  strokeColor: () => string;
  fillColor: () => string;
  labelStyle?: () => { font: string; color: string } | undefined;
  strokeWidth: () => number;
  layerNames: () => CoverLayerNames;
}

export interface DesignController {
  handle(message: FrameToControllerMessage): void;
  view(): DesignStageView;
  takeEditLabel(): string | null;
  setTool(tool: StageTool): void;
  zoomBy(factor: number): void;
  insertAtViewCentre(): void;
  fit(): void;
  panBy(dxMm: number, dyMm: number): void;
  subscribe(listener: () => void): () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toPx(point: StagePoint, dpi: number): [number, number] {
  return [mmToPx(point[0], dpi), mmToPx(point[1], dpi)];
}

export function createDesignController(
  editor: DesignEditor,
  options: CoverControllerOptions
): DesignController {
  let tool: StageTool = "select";
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let editLabel: string | null = null;
  const listeners = new Set<() => void>();

  function snapshot(): DesignStageView {
    return { selectedId: editor.selectedId, tool, zoom, panX, panY, editLabel };
  }

  let lastView = snapshot();

  function refresh(): boolean {
    const next = snapshot();
    const previous = lastView;
    if (
      next.selectedId === previous.selectedId &&
      next.tool === previous.tool &&
      next.zoom === previous.zoom &&
      next.panX === previous.panX &&
      next.panY === previous.panY &&
      next.editLabel === previous.editLabel
    ) {
      return false;
    }
    lastView = next;
    return true;
  }

  function view(): DesignStageView {
    refresh();
    return lastView;
  }

  function takeEditLabel(): string | null {
    const id = editLabel;
    if (id === null) return null;
    editLabel = null;
    lastView = { ...lastView, editLabel: null };
    return id;
  }

  function publish(): void {
    if (refresh()) for (const listener of [...listeners]) listener();
  }

  let stopEditor: (() => void) | null = null;

  function insertLabel(at: [number, number]): void {
    const layer = newCoverLabel(
      at,
      editor.scene.doc,
      options.layerNames().label,
      options.labelStyle?.()?.color ?? options.fillColor()
    );
    const style = options.labelStyle?.();
    if (style) layer.font = style.font;
    editLabel = layer.id;
    editor.dispatch({ type: "add", layer });
  }

  function viewCentrePx(): [number, number] {
    const { width, height, dpi } = editor.scene.doc;
    const x = Math.min(width, Math.max(0, width / 2 + mmToPx(panX, dpi)));
    const y = Math.min(height, Math.max(0, height / 2 + mmToPx(panY, dpi)));
    return [x, y];
  }

  function layerById(id: string): DesignLayer | undefined {
    return editor.scene.layers.find((layer) => layer.id === id);
  }

  function addLine(
    points: [number, number][],
    curves: boolean[],
    closed: boolean,
    name: string,
    shape?: DesignLineShape
  ): void {
    const line: DesignLine = {
      id: crypto.randomUUID(),
      name,
      opacity: 1,
      locked: false,
      hidden: false,
      kind: "line",
      points,
      closed,
      curves,
      stroke: { color: options.strokeColor(), width: options.strokeWidth() },
      ...(shape === undefined ? {} : { shape }),
    };
    editor.dispatch({ type: "add", layer: line });
  }

  function nextLineName(kind: string): string {
    const pattern = new RegExp(`^${kind} (\\d+)$`);
    let highest = 0;
    for (const layer of editor.scene.layers) {
      const match = pattern.exec(layer.name);
      if (match?.[1] !== undefined) highest = Math.max(highest, Number(match[1]));
    }
    return `${kind} ${highest + 1}`;
  }

  function zoomAtPoint(factor: number, point: StagePoint): void {
    if (!Number.isFinite(factor)) return;
    const next = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === zoom) return;
    const reached = next / zoom;
    const centreX = pxToMm(editor.scene.doc.width, editor.scene.doc.dpi) / 2;
    const centreY = pxToMm(editor.scene.doc.height, editor.scene.doc.dpi) / 2;
    panX = point[0] - centreX - (point[0] - centreX - panX) / reached;
    panY = point[1] - centreY - (point[1] - centreY - panY) / reached;
    zoom = next;
  }

  function panByMm(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    panX += dx;
    panY += dy;
  }

  function handle(message: FrameToControllerMessage): void {
    const { dpi } = editor.scene.doc;
    switch (message.kind) {
      case "select": {
        if (message.id !== null && layerById(message.id) === undefined) return;
        editor.dispatch({ type: "select", id: message.id });
        break;
      }
      case "move": {
        if (layerById(message.id) === undefined) return;
        const [dx, dy] = toPx([message.dx, message.dy], dpi);
        editor.dispatch({ type: "moveBy", id: message.id, dx, dy });
        break;
      }
      case "transformElement": {
        const layer = layerById(message.id);
        if (layer === undefined || layer.locked) return;
        const box = {
          x: mmToPx(message.box.x, dpi),
          y: mmToPx(message.box.y, dpi),
          width: mmToPx(message.box.width, dpi),
          height: mmToPx(message.box.height, dpi),
          rotation: message.box.rotation,
        };
        if (![box.x, box.y, box.width, box.height, box.rotation].every(Number.isFinite)) return;
        if (layer.kind === "line" && layer.shape !== undefined) {
          editor.dispatch({
            type: "update",
            id: message.id,
            patch: {
              shape: {
                cx: box.x,
                cy: box.y,
                width: box.width,
                height: box.height,
                rotation: box.rotation,
              },
            },
          });
        } else if (layer.kind === "label") {
          const size = message.size === undefined ? undefined : mmToPx(message.size, dpi);
          if (size !== undefined && !(Number.isFinite(size) && size > 0)) return;
          const turned = box.rotation !== layer.rotation;
          const sameSize = size === undefined || Math.abs(size - layer.size) < 1e-6;
          const next = fromTransformBox(box);
          editor.dispatch({
            type: "update",
            id: message.id,
            patch:
              turned && sameSize
                ? { rotation: box.rotation }
                : {
                    x: next.x,
                    y: next.y,
                    rotation: next.rotation,
                    width: next.width,
                    height: next.height,
                    ...(size === undefined ? {} : { size }),
                  },
          });
        } else {
          editor.dispatch({ type: "setBox", id: message.id, box: fromTransformBox(box) });
        }
        break;
      }
      case "bendLabel": {
        const layer = layerById(message.id);
        if (layer?.kind !== "label") return;
        editor.dispatch({
          type: "update",
          id: message.id,
          patch: { bend: mmToPx(message.bend, dpi) },
        });
        break;
      }
      case "insert": {
        if (tool !== "text") return;
        insertLabel(toPx(message.point, dpi));
        break;
      }
      case "editLabel": {
        const layer = layerById(message.id);
        if (layer?.kind !== "label" || layer.locked || layer.hidden) return;
        editLabel = message.id;
        editor.dispatch({ type: "select", id: message.id });
        break;
      }
      case "labelText": {
        const layer = layerById(message.id);
        if (layer?.kind !== "label") return;
        const text = message.text.replace(/\r\n?/g, "\n").trim();
        editLabel = null;
        const firstLine = text.split("\n")[0] ?? "";
        const named = layer.name === options.layerNames().label && firstLine !== "";
        editor.dispatch({
          type: "update",
          id: message.id,
          patch: named ? { text, name: firstLine.slice(0, LABEL_NAME_LENGTH) } : { text },
        });
        break;
      }
      case "stroke": {
        const points = smoothCoverStroke(
          message.points.map((point) => toPx(point, dpi)),
          dpi
        );
        if (points.length < 2) return;
        addLine(
          points,
          points.slice(1).map(() => false),
          false,
          nextLineName(options.layerNames().line)
        );
        break;
      }
      case "line": {
        if (message.points.length < 2) return;
        const points = message.points.map((point) => toPx(point, dpi));
        const segments = points.length - 1 + (message.closed ? 1 : 0);
        const curves = Array.from(
          { length: segments },
          (_unused, index) => message.curves[index] === true
        );
        addLine(points, curves, message.closed, nextLineName(options.layerNames().line));
        break;
      }
      case "shape": {
        const shape = coverShapeFromDrag(
          message.shape,
          toPx(message.start, dpi),
          toPx(message.end, dpi),
          message.constrain,
          dpi
        );
        if (shape === null) return;
        const outline = shapeOutline(shape);
        addLine(
          outline.points.map(([x, y]) => [x, y]),
          outline.curves,
          true,
          nextLineName(options.layerNames()[message.shape]),
          shape
        );
        break;
      }
      case "erase": {
        const path = message.points.map((point) => toPx(point, dpi));
        editor.dispatch({
          type: "erase",
          path,
          radius: mmToPx(message.radiusMm, dpi),
        });
        break;
      }
      case "pour": {
        const point = toPx(message.point, dpi);
        const color = options.fillColor();
        const before = editor.scene;
        editor.dispatch({ type: "pour", point, color });
        if (editor.scene === before) {
          editor.dispatch({ type: "setBackground", background: { type: "solid", color } });
        }
        break;
      }
      case "zoom": {
        zoomAtPoint(message.factor, message.point);
        break;
      }
      case "pan": {
        panByMm(message.dx, message.dy);
        break;
      }
    }
    publish();
  }

  return {
    handle,
    view,
    takeEditLabel,
    setTool(next) {
      if (next === tool) return;
      tool = next;
      if (next !== "select") editor.dispatch({ type: "select", id: null });
      publish();
    },
    insertAtViewCentre() {
      insertLabel(viewCentrePx());
      publish();
    },
    zoomBy(factor) {
      zoomAtPoint(factor, [
        pxToMm(editor.scene.doc.width, editor.scene.doc.dpi) / 2,
        pxToMm(editor.scene.doc.height, editor.scene.doc.dpi) / 2,
      ]);
      publish();
    },
    fit() {
      zoom = 1;
      panX = 0;
      panY = 0;
      publish();
    },
    panBy(dxMm, dyMm) {
      panByMm(dxMm, dyMm);
      publish();
    },
    subscribe(listener) {
      listeners.add(listener);
      stopEditor ??= editor.subscribe(publish);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopEditor?.();
          stopEditor = null;
        }
      };
    },
  };
}
