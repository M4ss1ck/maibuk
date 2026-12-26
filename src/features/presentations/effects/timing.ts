import type {
  EffectDirection,
  EffectEasing,
  EffectUse,
} from "@/features/presentations/effects/catalogue";
import type { SlideMode } from "@/features/presentations/effects/shaders";

const EASE: Readonly<Record<EffectEasing, (at: number) => number>> = {
  linear: (at) => at,
  easeIn: (at) => at * at,
  easeOut: (at) => 1 - (1 - at) ** 2,
  easeInOut: (at) => (at < 0.5 ? 2 * at * at : 1 - (2 - 2 * at) ** 2 / 2),
};

export interface Gone {
  leaving: number;
  arriving: number;
}

export function goneAt(
  progress: number,
  easing: EffectEasing,
  use: EffectUse,
  mode: SlideMode
): Gone {
  const at = EASE[easing](Math.min(1, Math.max(0, progress)));
  if (use === "entrance") return { leaving: 1, arriving: 1 - at };
  if (use === "exit") return { leaving: at, arriving: 1 };
  if (mode === "leave") return { leaving: at, arriving: 0 };
  if (mode === "both") return { leaving: at, arriving: 1 - at };
  return { leaving: Math.min(1, at * 2), arriving: 1 - Math.max(0, at * 2 - 1) };
}

export const TRAVEL: Readonly<Record<EffectDirection, readonly [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, 1],
  down: [0, -1],
};
