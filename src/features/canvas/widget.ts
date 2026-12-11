import type { WidgetCanvasNode, WidgetFitLimits, WidgetPermissions } from "@/features/canvas/types";

const TITLE = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;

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

export const WIDGET_DEFAULT_SIZE = { width: 320, height: 240 };

export const WIDGET_DEFAULT_FIT_LIMITS = {
  minWidth: 160,
  maxWidth: 960,
  minHeight: 120,
  maxHeight: 800,
};

export function clampWidgetEdge(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function fitWidgetSize(
  measured: { width: number; height: number },
  limits: WidgetFitLimits
): { width: number; height: number } {
  return {
    width: clampWidgetEdge(Math.round(measured.width), limits.minWidth, limits.maxWidth),
    height: clampWidgetEdge(Math.round(measured.height), limits.minHeight, limits.maxHeight),
  };
}

export function widgetFitLimits(node: WidgetCanvasNode): WidgetFitLimits {
  return node.fitLimits ?? WIDGET_DEFAULT_FIT_LIMITS;
}

export const WIDGET_STORAGE_LIMIT_BYTES = 64 * 1024;

export function parseWidgetStorage(value: unknown): Record<string, string> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const copy = Object.fromEntries(Object.entries(value));
  if (Object.values(copy).some((entry) => typeof entry !== "string")) return null;
  if (JSON.stringify(copy).length > WIDGET_STORAGE_LIMIT_BYTES) return null;
  return copy;
}

export const WIDGET_NO_PERMISSIONS: WidgetPermissions = Object.freeze({
  network: false,
  forms: false,
  modals: false,
  popups: false,
  downloads: false,
});

export const WIDGET_PERMISSION_KEYS = [
  "network",
  "forms",
  "modals",
  "popups",
  "downloads",
] as const;

export function samePermissions(a: WidgetPermissions, b: WidgetPermissions): boolean {
  return WIDGET_PERMISSION_KEYS.every((key) => a[key] === b[key]);
}
