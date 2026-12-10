import type { TFunction } from "i18next";
import { asStringTranslate, type StringTranslate } from "@/lib/locale-keys";

export type PluginTranslate = StringTranslate;

export function asPluginTranslate(t: TFunction): PluginTranslate {
  return asStringTranslate(t);
}
