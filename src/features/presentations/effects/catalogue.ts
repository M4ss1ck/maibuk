export type EffectUse = "slide" | "entrance" | "exit";
export type EffectDirection = "left" | "right" | "up" | "down";
export type EffectEasing = "linear" | "easeIn" | "easeOut" | "easeInOut";

export const EFFECT_EASINGS: readonly EffectEasing[] = ["linear", "easeIn", "easeOut", "easeInOut"];
export const MIN_EFFECT_MS = 100;
export const MAX_EFFECT_MS = 5000;
export const MIN_INTENSITY = 0.1;
export const MAX_INTENSITY = 3;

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
const SLIDES: readonly EffectUse[] = ["slide"];
const UPWARD: readonly EffectDirection[] = ["up", "down", "left", "right"];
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
  flip: { uses: ALL, duration: 900, easing: "easeInOut", directions: FOUR },
  zoom: { uses: ALL, duration: 800, easing: "easeInOut", intensity: true },
  burn: { uses: ALL, duration: 1800, easing: "linear", directions: UPWARD },
  glitch: { uses: ALL, duration: 900, easing: "linear", intensity: true },
  vortex: {
    uses: ALL,
    duration: 1800,
    easing: "easeIn",
    directions: SIDES,
    extras: pieces(10, 80, 40),
  },
  wipe: { uses: ALL, duration: 700, easing: "easeInOut", directions: FOUR },
  iris: { uses: ALL, duration: 900, easing: "easeInOut" },
  checkerboard: {
    uses: ALL,
    duration: 1200,
    easing: "linear",
    directions: FOUR,
    extras: pieces(4, 20, 10),
  },
  shred: {
    uses: ALL,
    duration: 1500,
    easing: "easeIn",
    directions: ["down", "up"],
    extras: pieces(6, 40, 20),
  },
  blinds: {
    uses: ALL,
    duration: 1000,
    easing: "easeInOut",
    directions: FOUR,
    extras: pieces(3, 24, 8),
  },
  spiral: {
    uses: ALL,
    duration: 1500,
    easing: "linear",
    directions: SIDES,
    extras: pieces(6, 24, 14),
  },
  cube: { uses: SLIDES, duration: 1000, easing: "easeInOut", directions: FOUR },
  curtain: { uses: SLIDES, duration: 1600, easing: "easeInOut" },
  doors: { uses: SLIDES, duration: 1300, easing: "easeInOut" },
  pageCurl: { uses: SLIDES, duration: 1300, easing: "easeInOut", directions: SIDES },
  gallery: { uses: SLIDES, duration: 1200, easing: "easeInOut", directions: SIDES },
  honeycomb: { uses: SLIDES, duration: 1500, easing: "linear", extras: pieces(6, 30, 14) },
  ripple: { uses: SLIDES, duration: 1400, easing: "linear", intensity: true },
  origami: { uses: SLIDES, duration: 1800, easing: "linear", directions: SIDES },
  bounce: {
    uses: ["entrance"],
    duration: 1200,
    easing: "linear",
    directions: ["down", "up", "left", "right"],
  },
  typewriter: { uses: ["entrance"], textOnly: true, duration: 1500, easing: "linear" },
  spring: { uses: ["entrance"], duration: 1100, easing: "linear", intensity: true },
  crumple: { uses: ["exit"], duration: 1300, easing: "linear" },
  hingeFall: { uses: ["exit"], duration: 1500, easing: "linear", directions: SIDES },
  turnToAsh: {
    uses: ["exit"],
    duration: 2000,
    easing: "linear",
    directions: SIDES,
    extras: pieces(40, 160, 100),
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
