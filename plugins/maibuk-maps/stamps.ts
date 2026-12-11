import { STAMP_ART } from "./stamp-art";

export interface StampPart {
  d: string;
  fill: string | null;
  stroke?: string | null;
  strokeWidth?: number;
}

export interface StampArt {
  id: string;
  viewBox: readonly [number, number, number, number];
  parts: readonly StampPart[];
}

const BASE_REF_PREFIX = "base:";

export const SCALE_BAR_STAMP_REF = `${BASE_REF_PREFIX}scale-bar`;

const SCALE_BAR = { id: "scale-bar", viewBox: [0, 0, 100, 20], parts: [] } as const;

const ARTS = [...STAMP_ART, SCALE_BAR];

export type BaseStampId = (typeof ARTS)[number]["id"];

export const BASE_STAMP_IDS: readonly BaseStampId[] = ARTS.map((art) => art.id);

export const DEFAULT_STAMP_ID: BaseStampId = "capital";

export type StampNameKey = `stamp.${BaseStampId}`;

export function stampNameKey(id: BaseStampId): StampNameKey {
  return `stamp.${id}`;
}

export function isBaseStampId(value: string): value is BaseStampId {
  return BASE_STAMP_IDS.some((id) => id === value);
}

export function stampArt(ref: string): StampArt | undefined {
  if (!ref.startsWith(BASE_REF_PREFIX)) return undefined;
  const id = ref.slice(BASE_REF_PREFIX.length);
  return ARTS.find((art) => art.id === id);
}

export function baseStampRef(id: string): string {
  return `${BASE_REF_PREFIX}${id}`;
}

export function stampTakesColour(ref: string): boolean {
  const art = stampArt(ref);
  return art === undefined ? false : art.parts.every((part) => part.fill === null);
}

export interface ScaleBarLayout {
  distance: number;
  lengthMm: number;
}

const NICE_STEPS = [5, 2, 1] as const;

export function scaleBarLayout(
  pageWidthMm: number,
  span: number,
  maxLengthMm: number
): ScaleBarLayout {
  if (!(pageWidthMm > 0) || !(span > 0) || !(maxLengthMm > 0)) {
    return { distance: 0, lengthMm: 0 };
  }
  const unitsPerMm = span / pageWidthMm;
  const longest = maxLengthMm * unitsPerMm;
  const power = 10 ** Math.floor(Math.log10(longest));
  const step = NICE_STEPS.find((candidate) => candidate * power <= longest) ?? 1;
  const distance = Number((step * power).toPrecision(1));
  return { distance, lengthMm: distance / unitsPerMm };
}
