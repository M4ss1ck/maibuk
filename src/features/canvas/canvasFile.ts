import { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";
import {
  isValidCanvasEdge,
  isValidCanvasNode,
  isValidCanvasStroke,
  migrateToCurrent,
  normalizeParsedCanvasDoc,
} from "@/features/canvas/serialization";
import type { CanvasDoc, CanvasFileItemCounts, CanvasFileItemKind } from "@/features/canvas/types";
import { WIDGET_STORAGE_LIMIT_BYTES } from "@/features/canvas/widget";

export const CANVAS_FILE_FORMAT = "maibuk-canvas";

export type CanvasFileRefusal = {
  ok: false;
  reason: "not-json" | "not-canvas-file" | "newer-version" | "damaged";
  schemaVersion?: number;
  unreadable?: CanvasFileItemCounts;
};

export type ParseCanvasFileResult = { ok: true; title: string; doc: CanvasDoc } | CanvasFileRefusal;

const NODE_KINDS: readonly CanvasFileItemKind[] = ["text", "label", "reference", "image", "widget"];

const LIST_KEYS = ["nodes", "edges", "strokes"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isNewerVersion(schemaVersion: unknown): boolean {
  return (
    typeof schemaVersion === "number" &&
    Number.isInteger(schemaVersion) &&
    schemaVersion > CURRENT_CANVAS_SCHEMA_VERSION
  );
}

function withoutViewport(doc: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "viewport"));
}

function importableDocBody(doc: unknown): Omit<CanvasDoc, "viewport"> {
  if (
    isRecord(doc) &&
    LIST_KEYS.some((key) => doc[key] !== undefined && !Array.isArray(doc[key]))
  ) {
    throw new Error("Canvas document lists must be arrays");
  }
  const result = normalizeParsedCanvasDoc(doc);
  if (!result.ok) throw new Error(result.error.message);
  return {
    schemaVersion: result.doc.schemaVersion,
    nodes: result.doc.nodes,
    edges: result.doc.edges,
    strokes: result.doc.strokes,
  };
}

export function serializeCanvasFile(title: string, doc: unknown): string {
  const newer = isRecord(doc) && isNewerVersion(doc.schemaVersion);
  const body = newer ? withoutViewport(doc) : importableDocBody(doc);
  const text = JSON.stringify({ format: CANVAS_FILE_FORMAT, title, doc: body });
  if (!newer && !parseCanvasFile(text).ok) {
    throw new Error("Canvas File would not import again");
  }
  return text;
}

function nodeKind(node: unknown): CanvasFileItemKind {
  const kind = isRecord(node) ? node.kind : undefined;
  return NODE_KINDS.find((known) => known === kind) ?? "unknown";
}

function isReadableWidgetStorage(storage: unknown): boolean {
  if (storage === undefined) return true;
  return (
    isRecord(storage) &&
    Object.values(storage).every((entry) => typeof entry === "string") &&
    JSON.stringify(storage).length <= WIDGET_STORAGE_LIMIT_BYTES
  );
}

function isReadableNode(node: unknown): boolean {
  if (isRecord(node) && node.kind === "widget") {
    if (typeof node.html !== "string" || !isReadableWidgetStorage(node.storage)) return false;
  }
  return isValidCanvasNode(node);
}

function countUnreadable(source: Record<string, unknown>): CanvasFileItemCounts {
  const counts: CanvasFileItemCounts = {};
  const bump = (kind: CanvasFileItemKind): void => {
    counts[kind] = (counts[kind] ?? 0) + 1;
  };

  const nodeIds = new Set<string>();
  for (const node of asArray(source.nodes)) {
    const id = isRecord(node) ? node.id : undefined;
    if (!isReadableNode(node) || (typeof id === "string" && nodeIds.has(id))) {
      bump(nodeKind(node));
      continue;
    }
    if (typeof id === "string") nodeIds.add(id);
  }

  const edgeIds = new Set<string>();
  for (const edge of asArray(source.edges)) {
    if (!isValidCanvasEdge(edge)) {
      bump("connection");
      continue;
    }
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target) || edgeIds.has(edge.id)) {
      bump("connection");
      continue;
    }
    edgeIds.add(edge.id);
  }

  const strokeIds = new Set<string>();
  for (const stroke of asArray(source.strokes)) {
    if (!isValidCanvasStroke(stroke) || strokeIds.has(stroke.id)) {
      bump("drawing");
      continue;
    }
    strokeIds.add(stroke.id);
  }

  return counts;
}

function damaged(schemaVersion?: number, unreadable?: CanvasFileItemCounts): CanvasFileRefusal {
  return {
    ok: false,
    reason: "damaged",
    ...(schemaVersion === undefined ? {} : { schemaVersion }),
    ...(unreadable === undefined ? {} : { unreadable }),
  };
}

export function parseCanvasFile(text: string): ParseCanvasFileResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not-json" };
  }

  if (!isRecord(parsed) || parsed.format !== CANVAS_FILE_FORMAT) {
    return { ok: false, reason: "not-canvas-file" };
  }

  const { title, doc } = parsed;
  if (typeof title !== "string" || !isRecord(doc)) return damaged();

  const schemaVersion = doc.schemaVersion;
  if (typeof schemaVersion !== "number" || !Number.isInteger(schemaVersion) || schemaVersion < 1) {
    return damaged();
  }

  if (schemaVersion > CURRENT_CANVAS_SCHEMA_VERSION) {
    return { ok: false, reason: "newer-version", schemaVersion };
  }

  if (
    !Array.isArray(doc.nodes) ||
    !Array.isArray(doc.edges) ||
    (doc.strokes !== undefined && !Array.isArray(doc.strokes))
  ) {
    return damaged(schemaVersion);
  }

  const { value: migrated } = migrateToCurrent(doc, schemaVersion);
  const unreadable = countUnreadable(migrated);
  if (Object.keys(unreadable).length > 0) return damaged(schemaVersion, unreadable);

  const normalized = normalizeParsedCanvasDoc(doc);
  if (!normalized.ok) return damaged(schemaVersion);

  return { ok: true, title, doc: normalized.doc };
}
