import { PLUGINS_SECTION } from "@/components/settings/PluginsSection.rows";
import { SETTINGS_SECTIONS } from "@/components/settings/settings-sections";
import type { PaletteItem, PaletteTranslate } from "@/features/command-palette/palette-index";
import { pluginCardEntries } from "@/features/settings/outline";
import {
  getAllPluginSettingsRows,
  rowOnPlatform,
  type SettingsPlatform,
  type SettingsRowDef,
} from "@/features/settings/rows";
import type { Language } from "@/features/settings/types";
import type { LocaleArrayKey, LocaleStringKey } from "@/lib/locale-keys";
import { currentUILanguage } from "@/features/plugins/contributions-registry";

export interface BuildSettingsItemsOptions {
  t: PaletteTranslate;
  platform: SettingsPlatform;
  language?: Language;
}

function keywordsOf(t: PaletteTranslate, key: LocaleArrayKey): string[] {
  const raw = t(key, { returnObjects: true });
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is string => typeof entry === "string");
}

function labelOf(t: PaletteTranslate, key: LocaleStringKey, fallback: string): string {
  const label = t(key);
  return typeof label === "string" && label !== "" ? label : fallback;
}

export function buildSettingsItems({
  t,
  platform,
  language,
}: BuildSettingsItemsOptions): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const section of SETTINGS_SECTIONS) {
    const sectionLabel = labelOf(t, section.labelKey, section.id);
    for (const row of section.rows as readonly SettingsRowDef[]) {
      if (!rowOnPlatform(row, platform)) continue;
      const terms: string[] = [];
      if (row.descriptionKey) terms.push(labelOf(t, row.descriptionKey, ""));
      if (row.keywordsKey) terms.push(...keywordsOf(t, row.keywordsKey));
      items.push({
        key: `settingsRow:${row.id}`,
        kind: "settingsRow",
        id: row.id,
        label: labelOf(t, row.labelKey, row.id),
        terms: terms.filter((term) => term !== ""),
        state: "runnable",
        detail: sectionLabel,
      });
    }
  }
  const pluginsLabel = labelOf(t, PLUGINS_SECTION.labelKey, PLUGINS_SECTION.id);
  for (const row of getAllPluginSettingsRows()) {
    if (!rowOnPlatform(row, platform)) continue;
    const terms: string[] = [];
    if (row.description) terms.push(row.description);
    if (row.keywords) terms.push(...row.keywords);
    items.push({
      key: `settingsRow:${row.id}`,
      kind: "settingsRow",
      id: row.id,
      label: row.label,
      terms: terms.filter((term) => term !== ""),
      state: "runnable",
      detail: pluginsLabel,
    });
  }
  for (const card of pluginCardEntries(language ?? currentUILanguage())) {
    items.push({
      key: `settingsRow:${card.id}`,
      kind: "settingsRow",
      id: card.id,
      label: card.label,
      terms: card.description === "" ? [] : [card.description],
      state: "runnable",
      detail: pluginsLabel,
    });
  }
  return items;
}
