import {
  EFFECTS,
  effectDefaults,
  type EffectId,
  type EffectSettings,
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

function readSettings(value: unknown, fallback: EffectId): EffectSettings {
  if (isEffectId(value)) return effectDefaults(value);
  if (!isObject(value) || !isEffectId(value.effect)) return effectDefaults(fallback);
  return { ...effectDefaults(value.effect), ...value };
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
  const layers = value.scene.layers.filter(
    (layer) => isObject(layer) && DESIGN_LAYER_KINDS.some((kind) => kind === layer.kind)
  );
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
