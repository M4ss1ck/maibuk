/**
 * The Controller side of the Cover stage: the Maps editor's Frame message
 * handling (plugins/maibuk-maps/editor.ts, `applyMessage` and its drawing
 * helpers), with Map elements replaced by Cover Layers and every length
 * converted from page millimetres to doc px at `editor.scene.doc.dpi`.
 *
 * The view is owned here as it is in Maps: `zoom` is a factor of the fitted
 * stage, 1 means no zoom, and `panX`/`panY` are page millimetres from the
 * page's centre. The surface keeps its own drawing preview; a refused edit
 * needs no answer of its own because the host re-reads the editor's scene.
 */

import {
  type CoverEditor,
  fromTransformBox,
  newCoverLabel,
} from "@/features/covers/editor/cover-editor";
import { shapeOutline } from "@/features/covers/editor/geometry";
import { coverShapeFromDrag, smoothCoverStroke } from "@/features/covers/editor/map-bridge";
import type { CoverLayer, CoverLine, CoverLineShape } from "@/features/covers/scene/v2";
import { type CoverStageView, mmToPx, pxToMm } from "@/features/covers/stage/cover-frame-scene";
import type {
  FrameToControllerMessage,
  ShapeKind,
  StagePoint,
  StageTool,
} from "@/features/covers/stage/frame-protocol";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
/** The width Cover's default Line draws with, in doc px. */
const STROKE_WIDTH_PX = 4;

export interface CoverController {
  handle(message: FrameToControllerMessage): void;
  view(): CoverStageView;
  setTool(tool: StageTool): void;
  subscribe(listener: () => void): () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toPx(point: StagePoint, dpi: number): [number, number] {
  return [mmToPx(point[0], dpi), mmToPx(point[1], dpi)];
}

export function createCoverController(
  editor: CoverEditor,
  options: {
    labelPlaceholder: string;
    strokeColor: () => string;
    fillColor: () => string;
  }
): CoverController {
  let tool: StageTool = "select";
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let editLabel: string | null = null;
  const listeners = new Set<() => void>();

  function view(): CoverStageView {
    return { selectedId: editor.selectedId, tool, zoom, panX, panY, editLabel };
  }

  let lastView = view();

  function publish(): void {
    const next = view();
    const previous = lastView;
    if (
      next.selectedId === previous.selectedId &&
      next.tool === previous.tool &&
      next.zoom === previous.zoom &&
      next.panX === previous.panX &&
      next.panY === previous.panY &&
      next.editLabel === previous.editLabel
    ) {
      return;
    }
    lastView = next;
    for (const listener of [...listeners]) listener();
  }

  // An edit elsewhere (a Layers card selection, an undo) changes the view's
  // selectedId too, so it goes through the same publish as a Frame message.
  editor.subscribe(publish);

  function layerById(id: string): CoverLayer | undefined {
    return editor.scene.layers.find((layer) => layer.id === id);
  }

  function addLine(
    points: [number, number][],
    curves: boolean[],
    closed: boolean,
    name: string,
    shape?: CoverLineShape
  ): void {
    const line: CoverLine = {
      id: crypto.randomUUID(),
      name,
      opacity: 1,
      locked: false,
      hidden: false,
      kind: "line",
      points,
      closed,
      curves,
      stroke: { color: options.strokeColor(), width: STROKE_WIDTH_PX },
      ...(shape === undefined ? {} : { shape }),
    };
    editor.dispatch({ type: "add", layer: line });
  }

  /**
   * Layers are numbered per kind ("Rectangle 2" is the second Rectangle,
   * however many Lines came before), one past the highest number in use, so a
   * deleted Layer's number is never handed out twice.
   */
  function nextLineName(kind: string): string {
    const pattern = new RegExp(`^${kind} (\\d+)$`);
    let highest = 0;
    for (const layer of editor.scene.layers) {
      const match = pattern.exec(layer.name);
      if (match?.[1] !== undefined) highest = Math.max(highest, Number(match[1]));
    }
    return `${kind} ${highest + 1}`;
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
        const layer = newCoverLabel(toPx(message.point, dpi), editor.scene.doc);
        editLabel = layer.id;
        editor.dispatch({ type: "add", layer });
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
        editor.dispatch({ type: "update", id: message.id, patch: { text } });
        editLabel = null;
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
          // One flag per segment: an open line has one fewer than its points.
          points.slice(1).map(() => false),
          false,
          nextLineName("Line")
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
        addLine(points, curves, message.closed, nextLineName("Line"));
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
          nextLineName(shapeLabel(message.shape)),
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
        // A pour that found no face leaves the scene object untouched. There is
        // nothing to fill, so the page itself takes the colour (D3).
        if (editor.scene === before) {
          editor.dispatch({ type: "setBackground", background: { type: "solid", color } });
        }
        break;
      }
      case "zoom": {
        if (!Number.isFinite(message.factor)) return;
        const next = clamp(zoom * message.factor, MIN_ZOOM, MAX_ZOOM);
        // A zoom the limits refuse moves nothing: sliding the crop for a zoom
        // that did not happen would drift the point instead.
        if (next === zoom) return;
        const reached = next / zoom;
        const centreX = pxToMm(editor.scene.doc.width, dpi) / 2;
        const centreY = pxToMm(editor.scene.doc.height, dpi) / 2;
        panX = message.point[0] - centreX - (message.point[0] - centreX - panX) / reached;
        panY = message.point[1] - centreY - (message.point[1] - centreY - panY) / reached;
        zoom = next;
        break;
      }
      case "pan": {
        if (!Number.isFinite(message.dx) || !Number.isFinite(message.dy)) return;
        panX += message.dx;
        panY += message.dy;
        break;
      }
    }
    publish();
  }

  return {
    handle,
    view,
    setTool(next) {
      if (next === tool) return;
      tool = next;
      // Only Select works on a selection; any other tool drops its outline.
      if (next !== "select") editor.dispatch({ type: "select", id: null });
      publish();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function shapeLabel(shape: ShapeKind): string {
  switch (shape) {
    case "ellipse":
      return "Ellipse";
    case "rectangle":
      return "Rectangle";
    case "polygon":
      return "Polygon";
  }
}
