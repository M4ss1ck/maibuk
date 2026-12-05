import type { WidgetPermissions } from "@/features/canvas/types";

/** The size a Widget takes when it stores none. */
export const WIDGET_DEFAULT_SIZE = { width: 320, height: 240 };

/** The bounds a stored Widget size is clamped to. */
export const WIDGET_DEFAULT_FIT_LIMITS = {
  minWidth: 160,
  maxWidth: 960,
  minHeight: 120,
  maxHeight: 800,
};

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
