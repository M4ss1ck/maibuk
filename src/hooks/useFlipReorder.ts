import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { OUTLINE_EASING, OUTLINE_MOTION_MS } from "@/components/settings/useOutlineMotion";
import { prefersReducedMotion } from "@/lib/motion";

const DEFAULT_SELECTOR = "[data-key]";
const MIN_MOVE_PX = 0.5;

const keyAttributeOf = (selector: string): string | null =>
  /^\[([^\]=]+)\]$/.exec(selector)?.[1] ?? null;

function glideOffset(row: HTMLElement): number {
  const transform = getComputedStyle(row).transform;
  const values = /^matrix(3d)?\((.+)\)$/.exec(transform)?.[2]?.split(",").map(Number);
  if (!values) return 0;
  const offset = transform.startsWith("matrix3d") ? values[13] : values[5];
  return Number.isFinite(offset) ? offset : 0;
}

const signatureOf = (order: readonly string[]) => order.join("\u0000");
const SCOPE_SEPARATOR = "\u0001";

export function useFlipReorder(
  containerRef: RefObject<HTMLElement | null>,
  order: readonly string[],
  options?: {
    selector?: string;
    skipKey?: string | null;
    scope?: string;
    target?: (row: HTMLElement) => HTMLElement;
  }
): void {
  const topsRef = useRef<Map<string, number> | null>(null);
  const signatureRef = useRef<string | null>(null);
  const animationsRef = useRef<Map<string, Animation>>(new Map());

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const selector = options?.selector ?? DEFAULT_SELECTOR;
    const skipKey = options?.skipKey ?? null;
    const targetOf = options?.target ?? ((row: HTMLElement) => row);
    const attribute = keyAttributeOf(selector);
    if (!attribute) return;

    const containerTop = container.getBoundingClientRect().top;
    const tops = new Map<string, number>();
    const offsets = new Map<string, number>();
    for (const row of container.querySelectorAll<HTMLElement>(selector)) {
      const key = row.getAttribute(attribute);
      if (key === null) continue;
      const offset = animationsRef.current.has(key) ? glideOffset(targetOf(row)) : 0;
      offsets.set(key, offset);
      tops.set(key, row.getBoundingClientRect().top - offset - containerTop + container.scrollTop);
    }

    const scope = options?.scope ?? "";
    const signature = `${scope}${SCOPE_SEPARATOR}${signatureOf(order)}`;
    const previous = signatureRef.current;
    const previousTops = topsRef.current;
    const sameScope = previous?.startsWith(`${scope}${SCOPE_SEPARATOR}`) ?? false;
    const orderChanged = previous !== null && sameScope && previous !== signature;
    topsRef.current = tops;
    signatureRef.current = signature;

    if (!orderChanged || !previousTops) return;
    if (prefersReducedMotion()) return;

    for (const row of container.querySelectorAll<HTMLElement>(selector)) {
      const key = row.getAttribute(attribute);
      if (key === null || key === skipKey) continue;
      const previousTop = previousTops.get(key);
      const currentTop = tops.get(key);
      if (previousTop === undefined || currentTop === undefined) continue;
      const delta = previousTop + (offsets.get(key) ?? 0) - currentTop;
      if (Math.abs(delta) < MIN_MOVE_PX) continue;
      const glider = targetOf(row);
      if (typeof glider.animate !== "function") continue;

      animationsRef.current.get(key)?.cancel();
      const animation = glider.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        { duration: OUTLINE_MOTION_MS, easing: OUTLINE_EASING }
      );
      animationsRef.current.set(key, animation);
      animation.onfinish = () => {
        if (animationsRef.current.get(key) === animation) animationsRef.current.delete(key);
      };
    }
  });
}
