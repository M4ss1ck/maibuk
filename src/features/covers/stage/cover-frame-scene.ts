// The Cover port of the Maps `sceneMessage` (frame-protocol.ts:741) and
// `elementTransform` (scene.ts:1749): one Cover scene v2 and its view become the
// whole scene message the stage surface paints. The scene's Layers live in doc
// px; everything on the wire is page mm, so pxToMm is the only boundary.
// Copied under ADR 0044, so a fix here should be checked against the Maps copy.

import { layerBounds, toTransformBox } from "@/features/covers/editor/cover-editor";
import type { Face } from "@/features/covers/editor/faces";
import { linePath, type TransformBox } from "@/features/covers/editor/geometry";
import { coverFillFaces } from "@/features/covers/editor/map-bridge";
import { sortStops } from "@/features/covers/scene/paint";
import type { Paint } from "@/features/covers/scene/schema";
import {
  FABRIC_BASELINE_FACTOR,
  FABRIC_LINE_HEIGHT_FACTOR,
  type CoverMeasure,
  coverBackgroundSvg,
  coverLabelLayout,
  coverLayerSvg,
  ringSvg,
} from "@/features/covers/scene/svg";
import type { CoverBox, CoverLabel, CoverLayer, CoverSceneV2 } from "@/features/covers/scene/v2";
import type {
  ElementHandleSet,
  ElementTransform,
  FrameLabelLayout,
  FrameSceneElement,
  FrameSceneMessage,
  LabelEditorStrings,
  LineShape,
  MarkupShape,
  PenDraftLabel,
  StageTool,
  TransformReadout,
} from "@/features/covers/stage/frame-protocol";
import { rotatedBounds } from "@/lib/label-transform";
import type { SnapBox } from "@/lib/snap";

/** What the surface knows of the Cover editor's view; zoom 1 fits the page. */
export interface CoverStageView {
  selectedId: string | null;
  tool: StageTool;
  zoom: number;
  panX: number;
  panY: number;
  editLabel?: string | null;
}

/** Localized strings the surface cannot own, plus the prompt for a new Label. */
export interface CoverStageStrings {
  penLabel: PenDraftLabel;
  readout: TransformReadout;
  labelEditor: LabelEditorStrings;
  /** The controller's prompt for an empty Label; the stage's box uses `labelEditor`. */
  labelPlaceholder: string;
}

/** Page millimetres from doc px at the Cover's design DPI. */
export function pxToMm(px: number, dpi: number): number {
  return (px * 25.4) / dpi;
}

/** Doc px from page millimetres, for the intents the controller sends back. */
export function mmToPx(mm: number, dpi: number): number {
  return (mm * dpi) / 25.4;
}

/** A point turned `degrees` clockwise about a centre, in doc px. */
function rotateAbout(
  point: [number, number],
  centre: [number, number],
  degrees: number
): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
}

/** The closed outline of a box turned about its centre, in page mm. */
function boxPath(box: CoverBox, dpi: number): string {
  const centre: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
  const halfWidth = box.width / 2;
  const halfHeight = box.height / 2;
  const corners: readonly [number, number][] = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ];
  return ringSvg(
    corners.map(([dx, dy]): [number, number] => {
      const [x, y] = rotateAbout([centre[0] + dx, centre[1] + dy], centre, box.rotation);
      return [pxToMm(x, dpi), pxToMm(y, dpi)];
    })
  );
}

/** The picking outline one Layer carries: no ink, only a path the surface can hit. */
/**
 * The surface picks a hit path by a 12 px band along it, or by its whole area
 * when it has a fill (`.cover-hit[data-fill]`). A box Layer and a Fill are
 * picked anywhere inside, so they take a transparent fill; a Line keeps none
 * and is picked along its stroke, as a Map Line is.
 */
function hitShape(d: string, area: boolean): LineShape {
  return {
    d,
    stroke: null,
    strokeWidth: 0,
    dash: null,
    fill: area ? "transparent" : null,
    opacity: 1,
    hitOnly: true,
  };
}

function markupShape(svg: string, scale: number, offset?: [number, number]): MarkupShape {
  return offset === undefined
    ? { kind: "markup", svg, scale }
    : { kind: "markup", svg, scale, offset };
}

type BoxLayer = Extract<CoverLayer, { kind: "label" | "picture" | "shape" }>;

function isBoxLayer(layer: CoverLayer): layer is BoxLayer {
  return layer.kind === "label" || layer.kind === "picture" || layer.kind === "shape";
}

/** A gradient's text colour is the first stop the export draws, by offset. */
function paintColor(paint: Paint): string {
  return paint.type === "solid" ? paint.color : (sortStops(paint.stops)[0]?.color ?? "#000000");
}

/**
 * The picking path, in mm. A Label's box comes from its laid-out width and
 * height: the stored `width` is only the wrap limit of a fixed Label and is
 * never the box the author sees (root cause R2 of the Cover port).
 */
/**
 * A Label's laid-out box. A blank Label is kept as a placeholder (decision D4),
 * so its box fits the placeholder the surface draws, as a Map Label's does
 * (`layoutLabel(element, placeholder)` in Maps); otherwise it would shrink to
 * nothing and could never be picked again.
 */
function labelLayout(layer: CoverLabel, measure: CoverMeasure, placeholder: string) {
  const laidOut = layer.text.trim() === "" ? { ...layer, text: placeholder } : layer;
  return coverLabelLayout(laidOut, measure(laidOut));
}

function hitPath(
  layer: CoverLayer,
  measure: CoverMeasure,
  faces: ReadonlyMap<string, Face>,
  dpi: number,
  placeholder: string
): string {
  switch (layer.kind) {
    case "label": {
      const layout = labelLayout(layer, measure, placeholder);
      return boxPath({ ...layer, width: layout.width, height: layout.height }, dpi);
    }
    case "picture":
    case "shape":
      return boxPath(layer, dpi);
    case "line":
      return linePath({
        points: layer.points.map(([x, y]): [number, number] => [pxToMm(x, dpi), pxToMm(y, dpi)]),
        curves: layer.curves,
        closed: layer.closed,
      });
    case "fill": {
      const face = faces.get(layer.id);
      // A pour off every face has no outline to pick: the surface keeps the
      // Layer but nothing for the pointer to land on.
      return face === undefined
        ? ""
        : ringSvg(face.outer.map(([x, y]): [number, number] => [pxToMm(x, dpi), pxToMm(y, dpi)]));
    }
  }
}

/** What the surface needs to seat a text box on a Cover Label's first baseline. */
function frameLabelLayout(
  layer: CoverLabel,
  measure: CoverMeasure,
  dpi: number,
  placeholder: string
): FrameLabelLayout {
  const layout = labelLayout(layer, measure, placeholder);
  const centre: [number, number] = [layer.x + layout.width / 2, layer.y + layout.height / 2];
  // The baseline's x follows the alignment, and the whole point turns with the
  // box about its centre, so a right-aligned Label keeps its text against the
  // side the export draws it on. A bent Label is one line centred on its arc
  // whatever its alignment (the export anchors its textPath at 50%), and the
  // surface's bend geometry takes `x` as the chord's centre, so it is centred.
  const align = layer.bend === 0 ? layer.align : "center";
  const x = align === "left" ? layer.x : align === "center" ? centre[0] : layer.x + layout.width;
  const y = layer.y + FABRIC_BASELINE_FACTOR * layer.size;
  const [rotatedX, rotatedY] = rotateAbout([x, y], centre, layer.rotation);
  return {
    x: pxToMm(rotatedX, dpi),
    y: pxToMm(rotatedY, dpi),
    rotation: layer.rotation,
    width: pxToMm(layout.width, dpi),
    bend: pxToMm(layer.bend, dpi),
    text: layer.text,
    lines: layout.lines.length,
    sizing: layer.sizing,
    font: layer.font,
    fill: paintColor(layer.fill),
    size: pxToMm(layer.size, dpi),
    letterSpacing: pxToMm(layer.letterSpacing, dpi),
    lineHeight: pxToMm(layer.size * layer.lineHeight, dpi),
    // Per-em ratios, as Maps sends `labelFontExtent(font)`: the surface scales
    // them by `size`. Fabric puts the first baseline at 0.879 em and the next
    // line at 1.13 em, so those fractions seat the text box on the drawn text.
    ascent: FABRIC_BASELINE_FACTOR,
    descent: FABRIC_LINE_HEIGHT_FACTOR - FABRIC_BASELINE_FACTOR,
    align,
    weight: layer.weight,
    italic: layer.italic,
  };
}

/**
 * The handles the selected Layer gets, in mm. Only a Layer that stores a box
 * can be resized: a freehand or converted Line and a Fill keep their outline.
 */
function elementTransform(
  layer: CoverLayer,
  measure: CoverMeasure,
  dpi: number,
  placeholder: string
): ElementTransform | undefined {
  const withBox = (box: TransformBox, handles: ElementHandleSet): ElementTransform => ({
    box: {
      x: pxToMm(box.x, dpi),
      y: pxToMm(box.y, dpi),
      width: pxToMm(box.width, dpi),
      height: pxToMm(box.height, dpi),
      rotation: box.rotation,
    },
    handles,
    minSize: 2,
  });
  switch (layer.kind) {
    case "picture":
      return withBox(toTransformBox(layer), "corners");
    case "label": {
      const layout = labelLayout(layer, measure, placeholder);
      return withBox(
        toTransformBox({ ...layer, width: layout.width, height: layout.height }),
        "label"
      );
    }
    case "shape":
      return withBox(toTransformBox(layer), "all");
    case "line": {
      const shape = layer.shape;
      if (shape === undefined || layer.convertedFrom !== undefined) return undefined;
      // A Shape's box is already centre-based, unlike the boxed Layers'.
      return withBox(
        {
          x: shape.cx,
          y: shape.cy,
          width: shape.width,
          height: shape.height,
          rotation: shape.rotation,
        },
        "all"
      );
    }
    case "fill":
      return undefined;
  }
}

/**
 * The box a Layer draws in, in page millimetres, with any turn flattened: the
 * surface snaps a Select drag to these lines, and a scene with no usable box
 * sends none. A Label's box is its laid-out one, as the selection outlines it;
 * a Shape Line is its handle box, which is centre-based; a freehand or
 * converted Line is the bounds of its points.
 */
function layerBoundsMm(
  layer: CoverLayer,
  measure: CoverMeasure,
  dpi: number,
  placeholder: string
): SnapBox | undefined {
  let box: { x: number; y: number; width: number; height: number };
  switch (layer.kind) {
    case "label": {
      const layout = labelLayout(layer, measure, placeholder);
      box = layerBounds({ ...layer, width: layout.width, height: layout.height });
      break;
    }
    case "picture":
    case "shape":
      box = layerBounds(layer);
      break;
    case "line": {
      const shape = layer.shape;
      // A Shape Line keeps a centre-based box; anything else is its outline.
      box =
        shape === undefined || layer.convertedFrom !== undefined
          ? layerBounds(layer)
          : rotatedBounds({
              x: shape.cx,
              y: shape.cy,
              width: shape.width,
              height: shape.height,
              rotation: shape.rotation,
            });
      break;
    }
    case "fill":
      return undefined;
  }
  if (!(box.width > 0) && !(box.height > 0)) return undefined;
  return {
    x: pxToMm(box.x, dpi),
    y: pxToMm(box.y, dpi),
    width: pxToMm(box.width, dpi),
    height: pxToMm(box.height, dpi),
  };
}

/** A gradient or picture background is painted as markup under every Layer. */
function backgroundElement(scene: CoverSceneV2, scale: number): FrameSceneElement {
  return {
    id: "cover-background",
    shapes: [markupShape(coverBackgroundSvg(scene), scale)],
    filter: null,
    hidden: false,
    locked: true,
    selected: false,
    movable: false,
  };
}

/** The whole scene, in page mm, ready for the stage surface. */
export function coverFrameScene(
  scene: CoverSceneV2,
  view: CoverStageView,
  strings: CoverStageStrings,
  measure: CoverMeasure
): FrameSceneMessage {
  const { dpi } = scene.doc;
  const scale = 25.4 / dpi;
  // The same faces the export uses (svg.ts:433), so a Fill's hit path and its
  // markup cannot disagree about which face its anchor sits in.
  const faces = coverFillFaces(scene);
  const placeholder = strings.labelPlaceholder;
  const elements = scene.layers.map((layer): FrameSceneElement => {
    const transform =
      layer.id === view.selectedId ? elementTransform(layer, measure, dpi, placeholder) : undefined;
    // A box Layer's export writes every coordinate from x/y: its picture or
    // text position, its box-centre rotation, and its own local defs and
    // filters. Drawing it at the origin and translating by (x, y) inside the
    // scale is therefore pixel-identical, and a move changes only the offset,
    // never the markup string the surface keeps as inner HTML (#1113).
    const art =
      isBoxLayer(layer) && !layer.hidden
        ? markupShape(
            coverLayerSvg({ ...layer, x: 0, y: 0 }, measure, scene.images, faces),
            scale,
            [layer.x, layer.y]
          )
        : markupShape(coverLayerSvg(layer, measure, scene.images, faces), scale);
    const bounds = layerBoundsMm(layer, measure, dpi, placeholder);
    return {
      id: layer.id,
      shapes: [
        hitShape(hitPath(layer, measure, faces, dpi, placeholder), layer.kind !== "line"),
        art,
      ],
      filter: null,
      hidden: layer.hidden,
      locked: layer.locked,
      selected: layer.id === view.selectedId,
      // Fills have no box to drag; their anchor stays where it was poured.
      movable: !layer.hidden && !layer.locked && layer.kind !== "fill",
      ...(bounds === undefined ? {} : { bounds }),
      ...(layer.kind === "label"
        ? { label: frameLabelLayout(layer, measure, dpi, placeholder) }
        : {}),
      ...(transform === undefined ? {} : { transform }),
    };
  });
  const solid = scene.background.type === "solid";
  return {
    kind: "scene",
    widthMm: pxToMm(scene.doc.width, dpi),
    heightMm: pxToMm(scene.doc.height, dpi),
    background: scene.background.type === "solid" ? scene.background.color : "#ffffff",
    elements: solid ? elements : [backgroundElement(scene, scale), ...elements],
    defs: [],
    tool: view.tool,
    zoom: view.zoom,
    panX: view.panX,
    panY: view.panY,
    penLabel: strings.penLabel,
    readout: strings.readout,
    labelEditor: strings.labelEditor,
    ...(view.editLabel === undefined || view.editLabel === null
      ? {}
      : { editLabel: view.editLabel }),
  };
}
