import {
  EFFECT_EASINGS,
  EFFECTS,
  effectDefaults,
  type EffectId,
  type EffectSettings,
  MAX_EFFECT_MS,
  MAX_INTENSITY,
  MIN_EFFECT_MS,
  MIN_INTENSITY,
} from "@/features/presentations/effects/catalogue";
import {
  type Build,
  PRESENTATION_SCHEMA_VERSION,
  type PresentationDoc,
  type Slide,
} from "@/features/presentations/types";
import { DESIGN_LAYER_KINDS } from "@/features/design/scene/model";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isEffectId = (value: unknown): value is EffectId =>
  typeof value === "string" && Object.hasOwn(EFFECTS, value);

export function isNewerPresentationDoc(doc: unknown): boolean {
  return isObject(doc) && Number(doc.schemaVersion) > PRESENTATION_SCHEMA_VERSION;
}

function within(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, number));
}

function readSettings(value: unknown, fallback: EffectId): EffectSettings {
  if (isEffectId(value)) return effectDefaults(value);
  if (!isObject(value) || !isEffectId(value.effect)) return effectDefaults(fallback);
  const spec = EFFECTS[value.effect];
  const settings = effectDefaults(value.effect);
  const extras = isObject(value.extras) ? value.extras : {};
  return {
    ...settings,
    duration:
      spec.duration === 0
        ? 0
        : within(value.duration, MIN_EFFECT_MS, MAX_EFFECT_MS, settings.duration),
    easing: EFFECT_EASINGS.find((easing) => easing === value.easing) ?? settings.easing,
    ...(spec.directions && {
      direction: spec.directions.find((side) => side === value.direction) ?? settings.direction,
    }),
    ...(spec.intensity && {
      intensity: within(value.intensity, MIN_INTENSITY, MAX_INTENSITY, 1),
    }),
    ...(spec.extras && {
      extras: Object.fromEntries(
        Object.entries(spec.extras).map(([name, extra]) => [
          name,
          Math.round(within(extras[name], extra.min, extra.max, extra.default)),
        ])
      ),
    }),
  };
}

function readLayer(layer: Json): Json {
  return layer.kind === "media" ? { ...layer, volume: within(layer.volume, 0, 1, 1) } : layer;
}

function readBuild(value: unknown): Build[] {
  if (!isObject(value) || typeof value.layerId !== "string") return [];
  const phase = value.phase ?? "entrance";
  if (phase !== "entrance" && phase !== "exit" && phase !== "play") return [];
  return [
    {
      layerId: value.layerId,
      phase,
      settings: readSettings(value.settings ?? value.effect, "appear"),
      byItem: value.byItem === true,
      withPrevious: value.withPrevious === true,
    },
  ];
}

function readSlide(value: unknown): Slide[] {
  if (!isObject(value) || !isObject(value.scene) || !Array.isArray(value.scene.layers)) return [];
  const layers = value.scene.layers
    .filter(isObject)
    .filter((layer) => DESIGN_LAYER_KINDS.some((kind) => kind === layer.kind))
    .map(readLayer);
  return [
    {
      ...value,
      scene: { ...value.scene, layers },
      transition: readSettings(value.transition, "none"),
      builds: Array.isArray(value.builds) ? value.builds.flatMap(readBuild) : [],
    } as unknown as Slide,
  ];
}

export function readStoredDoc(stored: unknown): PresentationDoc | null {
  if (!isObject(stored) || !Array.isArray(stored.slides)) return null;
  const slides = stored.slides.flatMap(readSlide);
  if (slides.length === 0) return null;
  return { ...stored, schemaVersion: PRESENTATION_SCHEMA_VERSION, slides } as PresentationDoc;
}
