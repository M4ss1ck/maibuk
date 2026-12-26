import type { TFunction } from "i18next";
import type { EffectId, EffectUse } from "@/features/presentations/effects/catalogue";

export function effectLabel(t: TFunction, effect: EffectId, use: EffectUse): string {
  return effect === "appear" && use === "exit"
    ? t("presentations.effects.disappear")
    : t(`presentations.effects.${effect}`);
}
