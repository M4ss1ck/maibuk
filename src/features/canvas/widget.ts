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

/** The bounds a measured Widget size is fitted into, per dimension. */
export function fitWidgetSize(
  measured: { width: number; height: number },
  limits: WidgetFitLimits
): { width: number; height: number } {
  const fitEdge = (value: number, min: number, max: number) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
  return {
    width: fitEdge(measured.width, limits.minWidth, limits.maxWidth),
    height: fitEdge(measured.height, limits.minHeight, limits.maxHeight),
  };
}

/** The bounds a given Widget is allowed to use, its own or the shipped defaults. */
export function widgetFitLimits(node: WidgetCanvasNode): WidgetFitLimits {
  return node.fitLimits ?? WIDGET_DEFAULT_FIT_LIMITS;
}

/** The largest serialized Widget storage bag kept on load. */
export const WIDGET_STORAGE_LIMIT_BYTES = 64 * 1024;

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
