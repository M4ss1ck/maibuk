import DOMPurify from "dompurify";
import { htmlToPlainText } from "@/components/editor/html-to-text";
import type { CanvasDoc, CanvasEdge, CanvasNode } from "@/features/canvas/types";
import type {
  PluginCanvasContent,
  PluginCanvasEdge,
  PluginCanvasNode,
  PluginCanvasNodeBase,
} from "@/features/plugins/types";

export function sanitizePluginHtml(html: string | null | undefined): string {
  if (!html) return "";
  return DOMPurify.sanitize(html);
}

function toNodeBase(node: CanvasNode): PluginCanvasNodeBase {
  return {
    id: node.id,
    position: { x: node.position.x, y: node.position.y },
    locked: node.locked === true,
  };
}

function toPluginCanvasNode(node: CanvasNode, includeImageSrc: boolean): PluginCanvasNode {
  const base = toNodeBase(node);
  switch (node.kind) {
    case "text": {
      const html = sanitizePluginHtml(node.html);
      return {
        ...base,
        kind: "text",
        text: htmlToPlainText(html),
        html,
        ...(node.textColor === undefined ? {} : { textColor: node.textColor }),
        ...(node.backgroundColor === undefined ? {} : { backgroundColor: node.backgroundColor }),
        ...(node.width === undefined ? {} : { width: node.width }),
      };
    }
    case "reference":
      return {
        ...base,
        kind: "reference",
        source: node.source,
        targetId: node.targetId,
        ...(node.label === undefined ? {} : { label: node.label }),
      };
    case "image":
      return {
        ...base,
        kind: "image",
        width: node.width,
        height: node.height,
        ...(node.alt === undefined ? {} : { alt: node.alt }),
        ...(node.fileName === undefined ? {} : { fileName: node.fileName }),
        ...(includeImageSrc ? { src: node.src } : {}),
      };
    case "label":
      return {
        ...base,
        kind: "label",
        text: node.text,
        font: node.font,
        size: node.size,
        ...(node.color === undefined ? {} : { color: node.color }),
        weight: node.weight,
        align: node.align,
        sizing: node.sizing,
        width: node.width,
        bend: node.bend,
        rotation: node.rotation,
      };
    case "widget":
      return {
        ...base,
        kind: "widget",
        html: node.html,
        width: node.width,
        height: node.height,
        live: node.live,
        permissions: {
          network: node.permissions.network,
          forms: node.permissions.forms,
          modals: node.permissions.modals,
          popups: node.permissions.popups,
          downloads: node.permissions.downloads,
        },
        ...(node.fitLimits === undefined
          ? {}
          : {
              fitLimits: {
                minWidth: node.fitLimits.minWidth,
                maxWidth: node.fitLimits.maxWidth,
                minHeight: node.fitLimits.minHeight,
                maxHeight: node.fitLimits.maxHeight,
              },
            }),
      };
  }
}

function toPluginCanvasEdge(edge: CanvasEdge): PluginCanvasEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle === undefined ? {} : { sourceHandle: edge.sourceHandle }),
    ...(edge.targetHandle === undefined ? {} : { targetHandle: edge.targetHandle }),
    ...(edge.label === undefined ? {} : { label: edge.label }),
    ...(edge.directed === undefined ? {} : { directed: edge.directed }),
    ...(edge.color === undefined ? {} : { color: edge.color }),
    ...(edge.width === undefined ? {} : { width: edge.width }),
    ...(edge.lineStyle === undefined ? {} : { lineStyle: edge.lineStyle }),
  };
}

export function toPluginCanvasContent(
  doc: CanvasDoc,
  options: { includeImageSrc?: boolean } = {}
): PluginCanvasContent {
  const includeImageSrc = options.includeImageSrc === true;
  return {
    nodes: doc.nodes.map((node) => toPluginCanvasNode(node, includeImageSrc)),
    edges: doc.edges.map(toPluginCanvasEdge),
  };
}
