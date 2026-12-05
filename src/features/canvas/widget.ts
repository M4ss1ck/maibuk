import type { WidgetCanvasNode, WidgetFitLimits, WidgetPermissions } from "@/features/canvas/types";

const TITLE = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;

/** The name a Widget offers: its first title, decoded and collapsed to one line. */
export function widgetTitle(html: string): string {
  const match = TITLE.exec(html);
  if (match === null) return "";
  return match[1]
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The size a Widget takes when it stores none. */
export const WIDGET_DEFAULT_SIZE = { width: 320, height: 240 };

/** The bounds a stored Widget size is clamped to. */
export const WIDGET_DEFAULT_FIT_LIMITS = {
  minWidth: 160,
  maxWidth: 960,
  minHeight: 120,
  maxHeight: 800,
};

/** A Widget edge stays inside its limits; a non-finite value takes the floor. */
export function clampWidgetEdge(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** The bounds a measured Widget size is fitted into, per dimension. */
export function fitWidgetSize(
  measured: { width: number; height: number },
  limits: WidgetFitLimits
): { width: number; height: number } {
  return {
    width: clampWidgetEdge(Math.round(measured.width), limits.minWidth, limits.maxWidth),
    height: clampWidgetEdge(Math.round(measured.height), limits.minHeight, limits.maxHeight),
  };
}

/** The bounds a given Widget is allowed to use, its own or the shipped defaults. */
export function widgetFitLimits(node: WidgetCanvasNode): WidgetFitLimits {
  return node.fitLimits ?? WIDGET_DEFAULT_FIT_LIMITS;
}

/** The largest serialized Widget storage bag kept on load. */
export const WIDGET_STORAGE_LIMIT_BYTES = 64 * 1024;

/** A copy of an untrusted Widget storage bag, or null when it is not a valid one. */
export function parseWidgetStorage(value: unknown): Record<string, string> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const copy = Object.fromEntries(Object.entries(value));
  // A live write replaces the whole pending bag, so a malformed one is refused, not trimmed.
  if (Object.values(copy).some((entry) => typeof entry !== "string")) return null;
  if (JSON.stringify(copy).length > WIDGET_STORAGE_LIMIT_BYTES) return null;
  return copy;
}

/** The capabilities a Widget gets when it stores none. */
export const WIDGET_NO_PERMISSIONS: WidgetPermissions = Object.freeze({
  network: false,
  forms: false,
  modals: false,
  popups: false,
  downloads: false,
});

/** The Widget Permissions in the order the code view lists them. */
export const WIDGET_PERMISSION_KEYS = [
  "network",
  "forms",
  "modals",
  "popups",
  "downloads",
] as const;

/** Whether two Widget permission bags grant the same capabilities. */
export function samePermissions(a: WidgetPermissions, b: WidgetPermissions): boolean {
  return WIDGET_PERMISSION_KEYS.every((key) => a[key] === b[key]);
}
