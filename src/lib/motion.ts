export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion(root: Element = document.documentElement): boolean {
  return root.getAttribute("data-motion") === "reduce";
}

export function applyMotion(reduce: boolean, root: HTMLElement = document.documentElement): void {
  if (reduce) root.setAttribute("data-motion", "reduce");
  else root.removeAttribute("data-motion");
}
