export type EffectUse = "slide" | "entrance" | "exit";
export type EffectDirection = "left" | "right" | "up" | "down";
export type EffectEasing = "linear" | "easeIn" | "easeOut" | "easeInOut";

export const EFFECT_EASINGS: readonly EffectEasing[] = ["linear", "easeIn", "easeOut", "easeInOut"];
export const MIN_EFFECT_MS = 100;
export const MAX_EFFECT_MS = 5000;

interface EffectExtra {
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface EffectSpec {
  uses: readonly EffectUse[];
  textOnly?: boolean;
  duration: number;
  easing: EffectEasing;
  directions?: readonly EffectDirection[];
  intensity?: boolean;
  extras?: Readonly<Record<string, EffectExtra>>;
}

const ALL: readonly EffectUse[] = ["slide", "entrance", "exit"];
const SIDES: readonly EffectDirection[] = ["left", "right"];
const FOUR: readonly EffectDirection[] = ["left", "right", "up", "down"];

const pieces = (min: number, max: number, value: number): EffectSpec["extras"] => ({
  pieces: { min, max, step: 1, default: value },
});

const BASIC = {
  none: { uses: ["slide"], duration: 0, easing: "linear" },
  appear: { uses: ["entrance", "exit"], duration: 0, easing: "linear" },
  fade: { uses: ALL, duration: 400, easing: "easeInOut" },
  push: { uses: ["slide"], duration: 500, easing: "easeInOut", directions: FOUR },
} as const satisfies Record<string, EffectSpec>;

const BOLD = {
  rotate: { uses: ALL, duration: 900, easing: "easeInOut", directions: SIDES, intensity: true },
  dissolve: { uses: ALL, duration: 1000, easing: "linear", extras: pieces(20, 200, 80) },
  shatter: {
    uses: ALL,
    duration: 1400,
    easing: "easeIn",
    directions: ["down", "up", "left", "right"],
    intensity: true,
    extras: pieces(4, 24, 12),
  },
} as const satisfies Record<string, EffectSpec>;

export type BoldEffectId = keyof typeof BOLD;
export type EffectId = keyof typeof BASIC | BoldEffectId;

export const BOLD_EFFECT_IDS = Object.keys(BOLD) as BoldEffectId[];
export const EFFECTS: Readonly<Record<EffectId, EffectSpec>> = { ...BASIC, ...BOLD };

export interface EffectSettings {
  effect: EffectId;
  duration: number;
  easing: EffectEasing;
  direction?: EffectDirection;
  intensity?: number;
  extras?: Record<string, number>;
}

export function effectDefaults(effect: EffectId, use: EffectUse = "slide"): EffectSettings {
  const spec = EFFECTS[effect];
  const settles = use === "entrance" && spec.easing === "easeIn";
  return {
    effect,
    duration: spec.duration,
    easing: settles ? "easeOut" : spec.easing,
    ...(spec.directions ? { direction: spec.directions[0] } : {}),
    ...(spec.intensity ? { intensity: 1 } : {}),
    ...(spec.extras
      ? {
          extras: Object.fromEntries(
            Object.entries(spec.extras).map(([name, extra]) => [name, extra.default])
          ),
        }
      : {}),
  };
}

export function effectsFor(use: EffectUse, { text = true } = {}): EffectId[] {
  return (Object.keys(EFFECTS) as EffectId[]).filter(
    (id) => EFFECTS[id].uses.includes(use) && (text || !EFFECTS[id].textOnly)
  );
}
