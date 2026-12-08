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
  StagePoint,
  StageTool,
} from "@/features/covers/stage/frame-protocol";

const MIN_ZOOM = 0.25;
const LABEL_NAME_LENGTH = 40;
const MAX_ZOOM = 4;

/**
 * The localized base names new Layers get. A Layer is numbered per kind
 * ("Rectangle 2" is the second Rectangle), and a Label is listed by this name
 * until its first text names it.
 */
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
  /** The width a new Line draws with, in doc px (the tool default, 4). */
  strokeWidth: () => number;
  /** Read at each insert, so a language change renames the next Layer only. */
  layerNames: () => CoverLayerNames;
}

export interface CoverController {
  handle(message: FrameToControllerMessage): void;
  view(): CoverStageView;
  /**
   * Takes the text box request, or null when none is pending. A request is
   * one-shot: the stage asks for it once, and a later scene never repeats it.
   */
  takeEditLabel(): string | null;
  setTool(tool: StageTool): void;
  /** Zooms about the page centre, as the keyboard and zoom buttons do. */
  zoomBy(factor: number): void;
  /** The Text tool's Enter: a Label at the view centre with its text box open, as Maps' `insertLabel()`. */
  insertAtViewCentre(): void;
  /** Restores zoom 1 and a pan of 0,0. */
  fit(): void;
  /** Slides the view by an offset in page millimetres. */
  panBy(dxMm: number, dyMm: number): void;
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
  options: CoverControllerOptions
): CoverController {
  let tool: StageTool = "select";
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let editLabel: string | null = null;
  const listeners = new Set<() => void>();

  function snapshot(): CoverStageView {
    return { selectedId: editor.selectedId, tool, zoom, panX, panY, editLabel };
  }

  // useSyncExternalStore reads this on every render, so the view is a stable
  // object until something in it changes rather than a fresh one per read.
  let lastView = snapshot();

  /** Brings `lastView` up to date; true when it changed. */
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

  // Read fresh, so a selection made while nobody listened is still current.
  function view(): CoverStageView {
    refresh();
    return lastView;
  }

  /**
   * Hands the text box request to the stage, or null when none is pending. A
   * request is one-shot: reading it clears it, so a later scene never reopens
   * a box the author already closed.
   */
  function takeEditLabel(): string | null {
    const id = editLabel;
    if (id === null) return null;
    editLabel = null;
    // Taking the request is not a view change: the stage has it now, so the
    // next refresh must not publish the clear as one.
    lastView = { ...lastView, editLabel: null };
    return id;
  }

  function publish(): void {
    if (refresh()) for (const listener of [...listeners]) listener();
  }

  // An edit elsewhere (a Layers card selection, an undo) changes the view's
  // selectedId too, so it publishes like a Frame message. The controller only
  // listens to the editor while someone listens to it: a controller the page
  // dropped (a new editor, a StrictMode remount) then holds no subscription.
  let stopEditor: (() => void) | null = null;

  /** Adds an empty Label at `at` (doc px), selected, with its text box open. */
  function insertLabel(at: [number, number]): void {
    const layer = newCoverLabel(
      at,
      editor.scene.doc,
      options.layerNames().label,
      options.fillColor()
    );
    editLabel = layer.id;
    editor.dispatch({ type: "add", layer });
  }

  /**
   * Maps' `viewCentre`: where a keyboard placement lands, the centre of the
   * view pulled onto the page, since the view can pan past the page edge.
   */
  function viewCentrePx(): [number, number] {
    const { width, height, dpi } = editor.scene.doc;
    const x = Math.min(width, Math.max(0, width / 2 + mmToPx(panX, dpi)));
    const y = Math.min(height, Math.max(0, height / 2 + mmToPx(panY, dpi)));
    return [x, y];
  }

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
      stroke: { color: options.strokeColor(), width: options.strokeWidth() },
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

  /** The shared zoom rule: a refused limit never drifts the point being zoomed. */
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
          // A turn only changes the angle: the box stays as it was, so an auto
          // Label keeps following its text. Every resize writes the box the
          // preview showed, so the text cannot jump to another place: a corner
          // or pinch also scales the cap size, a side keeps it and fixes the
          // wrap width (#800).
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
        // The surface sends this for both the Text and the Insert tools; only
        // Text places a Label. Insert's card uploads a Picture instead.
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
        // Closed before the edit lands: the editor notifies at once, and a
        // scene still naming this Label would open its text box again.
        editLabel = null;
        // A Label still under the name it was born with is listed by its
        // text, as a Map Label is; a name the author gave stays.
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
          // One flag per segment: an open line has one fewer than its points.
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
        // A pour that found no face leaves the scene object untouched. There is
        // nothing to fill, so the page itself takes the colour (D3).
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
      // Only Select works on a selection; any other tool drops its outline.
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
