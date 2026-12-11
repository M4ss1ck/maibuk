import { useSettingsStore } from "@/features/settings/store";
import { normalizeLanguage, type Language } from "@/features/settings/types";

export function appLanguage(): Language {
  return normalizeLanguage(useSettingsStore.getState().language);
}
