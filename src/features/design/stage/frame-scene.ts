import { layerBounds, toTransformBox } from "@/features/design/editor/design-editor";
import type { Face } from "@/features/design/editor/faces";
import { linePath, type TransformBox } from "@/features/design/editor/geometry";
import { designFillFaces } from "@/features/design/editor/map-bridge";
import { sortStops } from "@/features/design/scene/paint";
import type { Paint } from "@/features/design/scene/paint-types";
import {
  FABRIC_BASELINE_FACTOR,
  FABRIC_LINE_HEIGHT_FACTOR,
  type DesignMeasure,
  designBackgroundSvg,
  designLabelLayout,
  designLayerSvg,
  ringSvg,
} from "@/features/design/scene/svg";
import type {
  DesignBox,
  DesignLabel,
  DesignLayer,
  DesignScene,
} from "@/features/design/scene/model";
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
} from "@/features/design/stage/frame-protocol";
import { rotatedBounds } from "@/lib/label-transform";
import type { SnapBox } from "@/lib/snap";

export interface DesignStageView {
  selectedId: string | null;
  tool: StageTool;
  zoom: number;
  panX: number;
  panY: number;
  editLabel?: string | null;
}

export interface DesignStageStrings {
  penLabel: PenDraftLabel;
  readout: TransformReadout;
  labelEditor: LabelEditorStrings;
  labelPlaceholder: string;
}

export function pxToMm(px: number, dpi: number): number {
  return (px * 25.4) / dpi;
}

export function mmToPx(mm: number, dpi: number): number {
  return (mm * dpi) / 25.4;
}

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

function boxPath(box: DesignBox, dpi: number): string {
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

type BoxLayer = Extract<DesignLayer, { kind: "label" | "picture" | "shape" | "media" }>;

function isBoxLayer(layer: DesignLayer): layer is BoxLayer {
  return layer.kind !== "line" && layer.kind !== "fill";
}

function paintColor(paint: Paint): string {
  return paint.type === "solid" ? paint.color : (sortStops(paint.stops)[0]?.color ?? "#000000");
}

function labelLayout(layer: DesignLabel, measure: DesignMeasure, placeholder: string) {
  const laidOut = layer.text.trim() === "" ? { ...layer, text: placeholder } : layer;
  return designLabelLayout(laidOut, measure(laidOut));
}

function hitPath(
  layer: DesignLayer,
  measure: DesignMeasure,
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
    case "media":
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
      return face === undefined
        ? ""
        : ringSvg(face.outer.map(([x, y]): [number, number] => [pxToMm(x, dpi), pxToMm(y, dpi)]));
    }
  }
}

function frameLabelLayout(
  layer: DesignLabel,
  measure: DesignMeasure,
  dpi: number,
  placeholder: string
): FrameLabelLayout {
  const layout = labelLayout(layer, measure, placeholder);
  const centre: [number, number] = [layer.x + layout.width / 2, layer.y + layout.height / 2];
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
    ascent: FABRIC_BASELINE_FACTOR,
    descent: FABRIC_LINE_HEIGHT_FACTOR - FABRIC_BASELINE_FACTOR,
    align,
    weight: layer.weight,
    italic: layer.italic,
  };
}

function elementTransform(
  layer: DesignLayer,
  measure: DesignMeasure,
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
    case "media":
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

function layerBoundsMm(
  layer: DesignLayer,
  measure: DesignMeasure,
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
    case "media":
    case "shape":
      box = layerBounds(layer);
      break;
    case "line": {
      const shape = layer.shape;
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

function backgroundElement(scene: DesignScene, scale: number): FrameSceneElement {
  return {
    id: "cover-background",
    shapes: [markupShape(designBackgroundSvg(scene), scale)],
    filter: null,
    hidden: false,
    locked: true,
    selected: false,
    movable: false,
  };
}

export function designFrameScene(
  scene: DesignScene,
  view: DesignStageView,
  strings: DesignStageStrings,
  measure: DesignMeasure
): FrameSceneMessage {
  const { dpi } = scene.doc;
  const scale = 25.4 / dpi;
  const faces = designFillFaces(scene);
  const placeholder = strings.labelPlaceholder;
  const elements = scene.layers.map((layer): FrameSceneElement => {
    const transform =
      layer.id === view.selectedId ? elementTransform(layer, measure, dpi, placeholder) : undefined;
    const art =
      isBoxLayer(layer) && !layer.hidden
        ? markupShape(
            designLayerSvg({ ...layer, x: 0, y: 0 }, measure, scene.images, faces),
            scale,
            [layer.x, layer.y]
          )
        : markupShape(designLayerSvg(layer, measure, scene.images, faces), scale);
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
