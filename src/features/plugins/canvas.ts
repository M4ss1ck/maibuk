import DOMPurify from "dompurify";
import { htmlToPlainText } from "@/components/editor/html-to-text";
import { encodeCanvasImage } from "@/features/canvas/encodeCanvasImage";
import { isValidCanvasNode, normalizeParsedCanvasDoc } from "@/features/canvas/serialization";
import {
  CURRENT_CANVAS_SCHEMA_VERSION,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasNode,
} from "@/features/canvas/types";
import type {
  PluginCanvasAddNodeInput,
  PluginCanvasContent,
  PluginCanvasEdge,
  PluginCanvasEdgeFields,
  PluginCanvasEdgePatch,
  PluginCanvasNode,
  PluginCanvasNodeBase,
  PluginCanvasNodePatch,
  PluginContentFragment,
} from "@/features/plugins/types";
import { PluginApiError } from "@/plugin-sdk/protocol";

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

function normalizePluginCanvasNode(raw: Record<string, unknown>): CanvasNode {
  const id = typeof raw.id === "string" ? raw.id : "";
  const result = normalizeParsedCanvasDoc({
    schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
    nodes: [raw],
    edges: [],
  });
  const node = result.doc.nodes[0];
  if (!result.ok || result.doc.nodes.length !== 1 || !node || !isValidCanvasNode(node)) {
    throw new PluginApiError({
      code: "invalid-params",
      message: `Node ${id} is not a valid Canvas node`,
    });
  }
  return node;
}

export function normalizePluginCanvasDoc(doc: CanvasDoc): CanvasDoc {
  const result = normalizeParsedCanvasDoc({
    ...doc,
    schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
  });
  if (!result.ok) {
    throw new PluginApiError({
      code: "invalid-params",
      message: "Canvas document could not be normalized",
    });
  }
  return result.doc;
}

function pluginCanvasNodeKindError(node: CanvasNode, patchKind: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Node ${node.id} is a ${node.kind}, not a ${patchKind}`,
  });
}

export async function buildPluginCanvasNode(
  input: PluginCanvasAddNodeInput,
  id: string,
  contentHtml: (fragment: PluginContentFragment) => string
): Promise<CanvasNode> {
  switch (input.kind) {
    case "text":
      return normalizePluginCanvasNode({
        id,
        kind: "text",
        position: input.position,
        html: contentHtml(input.content),
        textColor: input.textColor,
        backgroundColor: input.backgroundColor,
        width: input.width,
      });
    case "reference":
      return normalizePluginCanvasNode({
        id,
        kind: "reference",
        position: input.position,
        source: input.source,
        targetId: input.targetId,
        label: input.label,
      });
    case "image": {
      const encoded = await encodeCanvasImage(new Blob([input.bytes]));
      return normalizePluginCanvasNode({
        id,
        kind: "image",
        position: input.position,
        src: encoded.src,
        width: encoded.width,
        height: encoded.height,
        alt: input.alt,
        fileName: input.fileName,
      });
    }
    case "label":
      return normalizePluginCanvasNode({
        id,
        kind: "label",
        position: input.position,
        text: input.text,
        font: input.font,
        size: input.size,
        color: input.color,
        weight: input.weight,
        align: input.align,
        sizing: input.sizing,
        width: input.width,
        bend: input.bend,
        rotation: input.rotation,
      });
    case "widget":
      return normalizePluginCanvasNode({
        id,
        kind: "widget",
        position: input.position,
        html: input.html,
        width: input.width,
        height: input.height,
        live: input.live,
        permissions: input.permissions,
        fitLimits: input.fitLimits,
      });
  }
}

export async function buildPluginCanvasNodePatch(
  node: CanvasNode,
  patch: PluginCanvasNodePatch,
  contentHtml: (fragment: PluginContentFragment) => string
): Promise<CanvasNode> {
  const position = patch.position === undefined ? node.position : patch.position;
  switch (node.kind) {
    case "text": {
      if (patch.kind !== "text") throw pluginCanvasNodeKindError(node, patch.kind);
      return normalizePluginCanvasNode({
        ...node,
        position,
        html: patch.content === undefined ? node.html : contentHtml(patch.content),
        textColor: patch.textColor === undefined ? node.textColor : patch.textColor,
        backgroundColor:
          patch.backgroundColor === undefined ? node.backgroundColor : patch.backgroundColor,
        width: patch.width === undefined ? node.width : patch.width,
      });
    }
    case "reference": {
      if (patch.kind !== "reference") throw pluginCanvasNodeKindError(node, patch.kind);
      return normalizePluginCanvasNode({
        ...node,
        position,
        source: patch.source === undefined ? node.source : patch.source,
        targetId: patch.targetId === undefined ? node.targetId : patch.targetId,
        label: patch.label === undefined ? node.label : patch.label,
      });
    }
    case "image": {
      if (patch.kind !== "image") throw pluginCanvasNodeKindError(node, patch.kind);
      const encoded =
        patch.bytes === undefined ? null : await encodeCanvasImage(new Blob([patch.bytes]));
      return normalizePluginCanvasNode({
        ...node,
        position,
        ...(encoded === null
          ? {}
          : { src: encoded.src, width: encoded.width, height: encoded.height }),
        alt: patch.alt === undefined ? node.alt : patch.alt,
        fileName: patch.fileName === undefined ? node.fileName : patch.fileName,
      });
    }
    case "label": {
      if (patch.kind !== "label") throw pluginCanvasNodeKindError(node, patch.kind);
      return normalizePluginCanvasNode({
        ...node,
        position,
        text: patch.text === undefined ? node.text : patch.text,
        font: patch.font === undefined ? node.font : patch.font,
        size: patch.size === undefined ? node.size : patch.size,
        color: patch.color === undefined ? node.color : patch.color,
        weight: patch.weight === undefined ? node.weight : patch.weight,
        align: patch.align === undefined ? node.align : patch.align,
        sizing: patch.sizing === undefined ? node.sizing : patch.sizing,
        width: patch.width === undefined ? node.width : patch.width,
        bend: patch.bend === undefined ? node.bend : patch.bend,
        rotation: patch.rotation === undefined ? node.rotation : patch.rotation,
      });
    }
    case "widget": {
      if (patch.kind !== "widget") throw pluginCanvasNodeKindError(node, patch.kind);
      return normalizePluginCanvasNode({
        ...node,
        position,
        html: patch.html === undefined ? node.html : patch.html,
        width: patch.width === undefined ? node.width : patch.width,
        height: patch.height === undefined ? node.height : patch.height,
        live: patch.live === undefined ? node.live : patch.live,
        permissions: {
          network: patch.permissions?.network ?? node.permissions.network,
          forms: patch.permissions?.forms ?? node.permissions.forms,
          modals: patch.permissions?.modals ?? node.permissions.modals,
          popups: patch.permissions?.popups ?? node.permissions.popups,
          downloads: patch.permissions?.downloads ?? node.permissions.downloads,
        },
        fitLimits: patch.fitLimits === undefined ? node.fitLimits : patch.fitLimits,
      });
    }
  }
}

export function buildPluginCanvasEdge(id: string, fields: PluginCanvasEdgeFields): CanvasEdge {
  return {
    id,
    source: fields.source,
    target: fields.target,
    ...(fields.sourceHandle === undefined ? {} : { sourceHandle: fields.sourceHandle }),
    ...(fields.targetHandle === undefined ? {} : { targetHandle: fields.targetHandle }),
    ...(fields.label === undefined ? {} : { label: fields.label }),
    ...(fields.directed === undefined ? {} : { directed: fields.directed }),
    ...(fields.color === undefined ? {} : { color: fields.color }),
    ...(fields.width === undefined ? {} : { width: fields.width }),
    ...(fields.lineStyle === undefined ? {} : { lineStyle: fields.lineStyle }),
  };
}

export function applyPluginCanvasEdgePatch(
  edge: CanvasEdge,
  patch: PluginCanvasEdgePatch
): CanvasEdge {
  return buildPluginCanvasEdge(edge.id, {
    source: patch.source === undefined ? edge.source : patch.source,
    target: patch.target === undefined ? edge.target : patch.target,
    sourceHandle: patch.sourceHandle === undefined ? edge.sourceHandle : patch.sourceHandle,
    targetHandle: patch.targetHandle === undefined ? edge.targetHandle : patch.targetHandle,
    label: patch.label === undefined ? edge.label : patch.label,
    directed: patch.directed === undefined ? edge.directed : patch.directed,
    color: patch.color === undefined ? edge.color : patch.color,
    width: patch.width === undefined ? edge.width : patch.width,
    lineStyle: patch.lineStyle === undefined ? edge.lineStyle : patch.lineStyle,
  });
}
