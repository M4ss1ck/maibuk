import { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";
import {
  CONNECTION_WIDTHS,
  createDefaultCanvasDoc,
  DEFAULT_CONNECTION_WIDTH,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasNode,
  type CanvasPosition,
  type CanvasStroke,
  type CanvasViewport,
  type ConnectionLineStyle,
  type ConnectionWidth,
  type WidgetFitLimits,
  type WidgetPermissions,
} from "@/features/canvas/types";
import {
  clampWidgetEdge,
  WIDGET_DEFAULT_FIT_LIMITS,
  WIDGET_DEFAULT_SIZE,
  WIDGET_NO_PERMISSIONS,
  WIDGET_PERMISSION_KEYS,
  WIDGET_STORAGE_LIMIT_BYTES,
} from "@/features/canvas/widget";

export type CanvasDocLoadErrorCode = "corrupt-json" | "unsupported-version" | "invalid-shape";

export type CanvasDocLoadError = {
  code: CanvasDocLoadErrorCode;
  message: string;
  cause?: unknown;
};

export type ParseCanvasDocResult =
  | { ok: true; doc: CanvasDoc; migrated: boolean }
  | { ok: false; doc: CanvasDoc; error: CanvasDocLoadError };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function normalizedOptionalWidth(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 160 ? value : undefined;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function normalizedWidgetSize(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return clampWidgetEdge(value, min, max);
}

function normalizedWidgetPermissions(value: unknown): WidgetPermissions {
  const source = isRecord(value) ? value : WIDGET_NO_PERMISSIONS;
  return Object.fromEntries(
    WIDGET_PERMISSION_KEYS.map((key) => [key, source[key] === true])
  ) as WidgetPermissions;
}

function normalizedWidgetFitLimits(value: unknown): WidgetFitLimits | undefined {
  if (!isRecord(value)) return undefined;
  const { minWidth, maxWidth, minHeight, maxHeight } = value;
  if (
    !isPositiveFinite(minWidth) ||
    !isPositiveFinite(maxWidth) ||
    !isPositiveFinite(minHeight) ||
    !isPositiveFinite(maxHeight) ||
    minWidth > maxWidth ||
    minHeight > maxHeight
  ) {
    return undefined;
  }
  return { minWidth, maxWidth, minHeight, maxHeight };
}

/** A loaded storage bag keeps its string entries, so one bad value does not cost the rest. */
function normalizedWidgetStorage(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const storage: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") storage[key] = entry;
  }
  return JSON.stringify(storage).length > WIDGET_STORAGE_LIMIT_BYTES ? {} : storage;
}

const LABEL_DEFAULT_FONT = "Georgia";
const LABEL_DEFAULT_SIZE = 32;
const LABEL_DEFAULT_WIDTH = 240;

function normalizedConnectionWidth(value: unknown): ConnectionWidth | undefined {
  return CONNECTION_WIDTHS.find((width) => width === value && width !== DEFAULT_CONNECTION_WIDTH);
}

function normalizedLineStyle(value: unknown): ConnectionLineStyle | undefined {
  return value === "dashed" || value === "dotted" ? value : undefined;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function isFinitePosition(value: unknown): value is CanvasPosition {
  return (
    isRecord(value) &&
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    typeof value.y === "number" &&
    Number.isFinite(value.y)
  );
}

export function isValidCanvasStroke(value: unknown): value is CanvasStroke {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    Array.isArray(value.points) &&
    value.points.length >= 1 &&
    value.points.every(isFinitePosition) &&
    typeof value.color === "string" &&
    typeof value.width === "number" &&
    Number.isFinite(value.width) &&
    value.width > 0
  );
}

export function normalizeStroke(stroke: CanvasStroke): CanvasStroke {
  return {
    id: stroke.id,
    points: stroke.points.map((p) => ({ x: p.x, y: p.y })),
    color: stroke.color,
    width: stroke.width,
  };
}

export function isValidCanvasNode(value: unknown): value is CanvasNode {
  if (!isRecord(value) || typeof value.id !== "string" || !isFinitePosition(value.position)) {
    return false;
  }

  if (value.kind === "text") return typeof value.html === "string";
  if (value.kind === "reference") {
    return (
      typeof value.source === "string" &&
      value.source.length > 0 &&
      typeof value.targetId === "string"
    );
  }
  if (value.kind === "image") {
    return (
      typeof value.src === "string" &&
      value.src.startsWith("data:image/") &&
      typeof value.width === "number" &&
      Number.isFinite(value.width) &&
      value.width > 0 &&
      typeof value.height === "number" &&
      Number.isFinite(value.height) &&
      value.height > 0
    );
  }
  // A Widget's whole shape is repaired by normalizeNode; only its identity
  // has to be sound for it to be kept. The same goes for a Label's settings.
  if (value.kind === "widget") return true;
  if (value.kind === "label") return typeof value.text === "string";
  return false;
}

export function isValidCanvasEdge(value: unknown): value is CanvasEdge {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.source === "string" &&
    typeof value.target === "string"
  );
}

export function normalizeViewport(value: unknown): CanvasViewport {
  if (!isRecord(value)) return createDefaultCanvasDoc().viewport;
  const { x, y, zoom } = value;
  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    typeof zoom !== "number" ||
    !Number.isFinite(zoom) ||
    zoom <= 0
  ) {
    return createDefaultCanvasDoc().viewport;
  }
  return { x, y, zoom };
}

function normalizeNode(node: CanvasNode): CanvasNode {
  // Every field past identity is untrusted; `locked` is stored only when true.
  const raw = node as unknown as Record<string, unknown>;
  const lock = raw.locked === true ? { locked: true as const } : {};

  if (node.kind === "text") {
    return {
      id: node.id,
      kind: "text",
      position: { ...node.position },
      html: node.html,
      textColor: normalizedOptionalString(node.textColor),
      backgroundColor: normalizedOptionalString(node.backgroundColor),
      width: normalizedOptionalWidth(node.width),
      ...lock,
    };
  }

  if (node.kind === "image") {
    return {
      id: node.id,
      kind: "image",
      position: { ...node.position },
      src: node.src,
      width: node.width,
      height: node.height,
      alt: normalizedOptionalString(node.alt),
      fileName: normalizedOptionalString(node.fileName),
      ...lock,
    };
  }

  if (node.kind === "widget") {
    // isValidCanvasNode only checks identity, so every other field is untrusted.
    const fitLimits = normalizedWidgetFitLimits(raw.fitLimits);
    return {
      id: node.id,
      kind: "widget",
      position: { ...node.position },
      html: typeof raw.html === "string" ? raw.html : "",
      width: normalizedWidgetSize(
        raw.width,
        WIDGET_DEFAULT_SIZE.width,
        WIDGET_DEFAULT_FIT_LIMITS.minWidth,
        WIDGET_DEFAULT_FIT_LIMITS.maxWidth
      ),
      height: normalizedWidgetSize(
        raw.height,
        WIDGET_DEFAULT_SIZE.height,
        WIDGET_DEFAULT_FIT_LIMITS.minHeight,
        WIDGET_DEFAULT_FIT_LIMITS.maxHeight
      ),
      live: raw.live === true,
      permissions: normalizedWidgetPermissions(raw.permissions),
      ...(fitLimits ? { fitLimits } : {}),
      storage: normalizedWidgetStorage(raw.storage),
      ...lock,
    };
  }

  if (node.kind === "label") {
    const font =
      typeof raw.font === "string" && raw.font.trim().length > 0
        ? raw.font.trim()
        : LABEL_DEFAULT_FONT;
    const rotation =
      typeof raw.rotation === "number" && Number.isFinite(raw.rotation)
        ? ((raw.rotation % 360) + 360) % 360
        : 0;
    return {
      id: node.id,
      kind: "label",
      position: { ...node.position },
      text: node.text,
      font,
      size: isPositiveFinite(raw.size) ? raw.size : LABEL_DEFAULT_SIZE,
      color: normalizedOptionalString(raw.color),
      weight: raw.weight === "bold" ? "bold" : "normal",
      align: raw.align === "left" || raw.align === "right" ? raw.align : "center",
      sizing: raw.sizing === "fixed" ? "fixed" : "auto",
      width: isPositiveFinite(raw.width) ? raw.width : LABEL_DEFAULT_WIDTH,
      bend: typeof raw.bend === "number" && Number.isFinite(raw.bend) ? raw.bend : 0,
      rotation,
      ...lock,
    };
  }

  return {
    id: node.id,
    kind: "reference",
    position: { ...node.position },
    source: node.source,
    targetId: node.targetId,
    label: normalizedOptionalString(node.label),
    ...lock,
  };
}

function migrateToCurrent(
  value: Record<string, unknown>,
  fromVersion: number
): {
  value: Record<string, unknown>;
  migrated: boolean;
} {
  let migrated = false;
  let nodes = Array.isArray(value.nodes) ? value.nodes : [];
  let strokes = Array.isArray(value.strokes) ? value.strokes : [];

  if (fromVersion < 2) {
    migrated = true;
    nodes = nodes.map((node) => {
      if (isRecord(node) && node.kind === "text" && typeof node.text === "string") {
        const { text, ...rest } = node;
        return { ...rest, html: `<p>${escapeHtml(text)}</p>` };
      }
      return node;
    });
    strokes = [];
  }

  if (fromVersion < 3) {
    migrated = true;
    nodes = nodes.map((node) => {
      if (!isRecord(node) || node.kind !== "text") return node;
      const { color, ...rest } = node;
      return { ...rest, textColor: color };
    });
  }

  // Only a Canvas that held a noteRef node is flagged; v4 is otherwise v5.
  if (fromVersion < 5) {
    nodes = nodes.map((node) => {
      if (!isRecord(node) || node.kind !== "noteRef" || typeof node.noteId !== "string")
        return node;
      migrated = true;
      const { noteId, ...rest } = node;
      return { ...rest, kind: "reference", source: "note", targetId: noteId };
    });
  }

  return { value: { ...value, nodes, strokes }, migrated };
}

function normalizeEdge(edge: CanvasEdge): CanvasEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: normalizedOptionalString(edge.sourceHandle),
    targetHandle: normalizedOptionalString(edge.targetHandle),
    label: normalizedOptionalString(edge.label),
    directed: typeof edge.directed === "boolean" ? edge.directed : undefined,
    color: normalizedOptionalString(edge.color),
    width: normalizedConnectionWidth(edge.width),
    lineStyle: normalizedLineStyle(edge.lineStyle),
  };
}

export function normalizeParsedCanvasDoc(value: unknown): ParseCanvasDocResult {
  if (!isRecord(value)) {
    return {
      ok: false,
      doc: createDefaultCanvasDoc(),
      error: { code: "invalid-shape", message: "Canvas document must be an object" },
    };
  }

  const schemaVersion = value.schemaVersion;
  if (typeof schemaVersion !== "number" || !Number.isInteger(schemaVersion)) {
    return {
      ok: false,
      doc: createDefaultCanvasDoc(),
      error: { code: "invalid-shape", message: "Canvas document has an invalid schema version" },
    };
  }

  if (schemaVersion > CURRENT_CANVAS_SCHEMA_VERSION) {
    return {
      ok: false,
      doc: createDefaultCanvasDoc(),
      error: {
        code: "unsupported-version",
        message: `Canvas schema version ${schemaVersion} is not supported`,
      },
    };
  }

  const { value: source, migrated } = migrateToCurrent(value, schemaVersion);

  if (!Array.isArray(source.nodes) || !Array.isArray(source.edges)) {
    return {
      ok: false,
      doc: createDefaultCanvasDoc(),
      error: { code: "invalid-shape", message: "Canvas document nodes and edges must be arrays" },
    };
  }

  const nodes = source.nodes.filter(isValidCanvasNode).map(normalizeNode);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = source.edges
    .filter(isValidCanvasEdge)
    .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
    .map(normalizeEdge);
  const strokes = (Array.isArray(source.strokes) ? source.strokes : [])
    .filter(isValidCanvasStroke)
    .map(normalizeStroke);

  return {
    ok: true,
    migrated,
    doc: {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes,
      edges,
      strokes,
      viewport: normalizeViewport(source.viewport),
    },
  };
}

export function parseCanvasDoc(raw: string | null | undefined): ParseCanvasDocResult {
  if (raw == null || raw.trim().length === 0) {
    return { ok: true, doc: createDefaultCanvasDoc(), migrated: false };
  }

  try {
    return normalizeParsedCanvasDoc(JSON.parse(raw));
  } catch (cause) {
    return {
      ok: false,
      doc: createDefaultCanvasDoc(),
      error: { code: "corrupt-json", message: "Canvas document contains invalid JSON", cause },
    };
  }
}

export function serializeCanvasDoc(doc: CanvasDoc): string {
  return JSON.stringify(doc);
}
