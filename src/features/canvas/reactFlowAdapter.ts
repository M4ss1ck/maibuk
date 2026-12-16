import { MarkerType, type Connection, type Edge, type EdgeMarker, type Node } from "@xyflow/react";
import type { CSSProperties } from "react";
import { CANVAS_TEXT_NODE_DEFAULT_WIDTH, CANVAS_TEXT_NODE_MIN_HEIGHT } from "@/constants";
import {
  DEFAULT_CONNECTION_WIDTH,
  type CanvasEdge,
  type CanvasNode,
  type ConnectionLineStyle,
  type ConnectionWidth,
  type EdgeColorPreview,
  type WidgetCanvasNode,
} from "@/features/canvas/types";
import { LABEL_LINE_HEIGHT } from "@/lib/label-layout";

export type Side = "top" | "right" | "bottom" | "left";
export type SideConnection = {
  connected: boolean;
  incoming: boolean;
  outgoing: boolean;
};

const SIDES: Side[] = ["top", "right", "bottom", "left"];

function emptySides(): Record<Side, SideConnection> {
  return {
    top: { connected: false, incoming: false, outgoing: false },
    right: { connected: false, incoming: false, outgoing: false },
    bottom: { connected: false, incoming: false, outgoing: false },
    left: { connected: false, incoming: false, outgoing: false },
  };
}

function asSide(handle: string | undefined, fallback: Side): Side {
  return (SIDES as string[]).includes(handle ?? "") ? (handle as Side) : fallback;
}

export function computeConnectedSides(
  nodeId: string,
  edges: CanvasEdge[]
): Record<Side, SideConnection> {
  const sides = emptySides();
  for (const edge of edges) {
    if (edge.source === nodeId) {
      const side = asSide(edge.sourceHandle, "right");
      sides[side].connected = true;
      if (edge.directed) sides[side].outgoing = true;
    }
    if (edge.target === nodeId) {
      const side = asSide(edge.targetHandle, "left");
      sides[side].connected = true;
      if (edge.directed) sides[side].incoming = true;
    }
  }
  return sides;
}

export type CanvasFlowNodeData = Record<string, unknown> & {
  node: CanvasNode;
  canvasId: string;
  canvasTitle: string;
  connectedSides: Record<Side, SideConnection>;
};

export type ToFlowNodesOptions = {
  selectedNodeId: string | null;
  canvasId: string;
  canvasTitle: string;
  edges: CanvasEdge[];
  widgetAriaLabel: (node: WidgetCanvasNode) => string;
  fullscreenNodeId?: string | null;
};

export type ToFlowEdgesOptions = {
  selectedEdgeId: string | null;
  colorPreview?: EdgeColorPreview | null;
};

function nodeStyle(node: CanvasNode): CSSProperties | undefined {
  if (node.kind === "text") return node.width ? { width: node.width } : undefined;
  if (node.kind === "image" || node.kind === "widget") {
    return { width: node.width, height: node.height };
  }
  return undefined;
}

function flowNodeStyle(
  node: CanvasNode,
  fullscreen: boolean,
  anotherFullscreen: boolean
): CSSProperties | undefined {
  if (fullscreen) {
    return { width: "100vw", height: "100dvh", visibility: "visible", zIndex: 1000 };
  }
  const base = nodeStyle(node);
  if (!anotherFullscreen) return base;
  return { ...base, visibility: "hidden" };
}

function initialNodeSize(node: CanvasNode): { initialWidth?: number; initialHeight?: number } {
  if (node.kind === "text") {
    return {
      initialWidth: node.width ?? CANVAS_TEXT_NODE_DEFAULT_WIDTH,
      initialHeight: CANVAS_TEXT_NODE_MIN_HEIGHT,
    };
  }
  if (node.kind === "label") {
    return {
      initialWidth: Math.max(node.width, node.size),
      initialHeight: node.size * LABEL_LINE_HEIGHT,
    };
  }
  if (node.kind === "image" || node.kind === "widget") {
    return { initialWidth: node.width, initialHeight: node.height };
  }
  return {};
}

export function toFlowNodes(
  nodes: CanvasNode[],
  options: ToFlowNodesOptions
): Node<CanvasFlowNodeData>[] {
  const fullscreenNodeId = options.fullscreenNodeId ?? null;
  const anyFullscreen = fullscreenNodeId !== null;
  return nodes.map((node) => {
    const fullscreen = node.id === fullscreenNodeId;
    return {
      id: node.id,
      type: node.kind,
      position: fullscreen ? { x: 0, y: 0 } : node.position,
      selected: !fullscreen && node.id === options.selectedNodeId,
      draggable: fullscreen ? false : node.locked ? false : undefined,
      selectable: fullscreen ? false : undefined,
      ariaLabel: node.kind === "widget" ? options.widgetAriaLabel(node) : undefined,
      style: flowNodeStyle(node, fullscreen, anyFullscreen),
      ...initialNodeSize(node),
      data: {
        node,
        canvasId: options.canvasId,
        canvasTitle: options.canvasTitle,
        connectedSides: computeConnectedSides(node.id, options.edges),
      },
    };
  });
}

export function connectionDash(
  lineStyle: ConnectionLineStyle | undefined,
  width: number
): { strokeDasharray?: string; strokeLinecap?: "round" } {
  if (lineStyle === "dashed") return { strokeDasharray: `${4 * width} ${3 * width}` };
  if (lineStyle === "dotted") return { strokeDasharray: `0 ${3 * width}`, strokeLinecap: "round" };
  return {};
}

function connectionStyle(
  edge: CanvasEdge,
  color: string | undefined,
  width: ConnectionWidth
): Edge["style"] {
  const style: NonNullable<Edge["style"]> = {};
  if (color) style.stroke = color;
  if (width !== DEFAULT_CONNECTION_WIDTH) style.strokeWidth = width;
  const dash = connectionDash(edge.lineStyle, width);
  if (dash.strokeDasharray !== undefined) style.strokeDasharray = dash.strokeDasharray;
  if (dash.strokeLinecap !== undefined) style.strokeLinecap = dash.strokeLinecap;
  return Object.keys(style).length > 0 ? style : undefined;
}

function connectionMarker(
  edge: CanvasEdge,
  color: string | undefined,
  width: ConnectionWidth
): EdgeMarker | undefined {
  if (!edge.directed) return undefined;
  const marker: EdgeMarker = { type: MarkerType.ArrowClosed };
  if (color) marker.color = color;
  if (width !== DEFAULT_CONNECTION_WIDTH) {
    marker.width = 12.5 / Math.sqrt(width);
    marker.height = marker.width;
  }
  return marker;
}

export function toFlowEdges(edges: CanvasEdge[], options: ToFlowEdgesOptions): Edge[] {
  return edges.map((edge) => {
    const preview =
      options.colorPreview &&
      options.colorPreview.edgeId === edge.id &&
      edge.id === options.selectedEdgeId
        ? options.colorPreview.color
        : undefined;
    const color = preview ?? edge.color;
    const width = edge.width ?? DEFAULT_CONNECTION_WIDTH;
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      selected: edge.id === options.selectedEdgeId,
      label: edge.label,
      style: connectionStyle(edge, color, width),
      markerEnd: connectionMarker(edge, color, width),
    };
  });
}

export function connectionBetween(source: CanvasNode, target: CanvasNode): Connection {
  const dx = target.position.x - source.position.x;
  const dy = target.position.y - source.position.y;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const sourceHandle: Side = horizontal ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";
  const targetHandle: Side = horizontal ? (dx >= 0 ? "left" : "right") : dy >= 0 ? "top" : "bottom";
  return { source: source.id, target: target.id, sourceHandle, targetHandle };
}

export function fromConnection(connection: Connection): CanvasEdge | null {
  if (!connection.source || !connection.target) return null;
  return {
    id: crypto.randomUUID(),
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle ?? undefined,
    targetHandle: connection.targetHandle ?? undefined,
    directed: false,
  };
}
