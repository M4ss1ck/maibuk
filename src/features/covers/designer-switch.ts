/**
 * Developer switch for the SVG Cover Designer (ADR 0044). The Fabric designer
 * stays the default. To try the SVG designer, set
 * localStorage.setItem("maibuk:coverDesigner", "svg") in the browser console
 * and reload. Any other value, or storage that throws, keeps Fabric.
 */
export const COVER_DESIGNER_SWITCH_KEY = "maibuk:coverDesigner";

export function isSvgCoverDesigner(): boolean {
  try {
    return localStorage.getItem(COVER_DESIGNER_SWITCH_KEY) === "svg";
  } catch {
    return false;
  }
}
