import { PLUGINS_SECTION } from "@/components/settings/PluginsSection.rows";
import {
  getPluginSettingsOwners,
  pluginCardRowId,
  rowOnPlatform,
  type SettingsPlatform,
  type SettingsSectionDef,
} from "@/features/settings/rows";
import type { Language } from "@/features/settings/types";
import type { StringTranslate } from "@/lib/locale-keys";
import { localizedPluginManifest, usePluginManagementStore } from "@/features/plugins/management";

export interface PluginCardEntry {
  id: string;
  label: string;
  description: string;
}

export function pluginCardEntries(language: Language): PluginCardEntry[] {
  const plugins = usePluginManagementStore.getState().plugins;
  const entries = Object.values(plugins).sort((a, b) =>
    a.manifest.name.localeCompare(b.manifest.name)
  );
  const known = new Set(entries.map((entry) => entry.pluginId));
  const cards: PluginCardEntry[] = entries.map((entry) => {
    const localized = localizedPluginManifest(entry, language);
    return {
      id: pluginCardRowId(entry.pluginId),
      label: localized.name,
      description: localized.description,
    };
  });
  for (const owner of getPluginSettingsOwners()) {
    if (known.has(owner.pluginId)) continue;
    cards.push({
      id: pluginCardRowId(owner.pluginId),
      label: owner.displayName,
      description: "",
    });
  }
  return cards;
}

export interface OutlineSection {
  id: string;
  label: string;
  rows: { id: string; label: string }[];
  open: boolean;
}

export interface OutlineSelection {
  section: string | null;
  row: string | null;
}

export function buildOutline(
  sections: readonly SettingsSectionDef[],
  options: {
    present: readonly string[];
    platform: SettingsPlatform;
    translate: StringTranslate;
    query: string;
    openSection: string | null;
    pluginCards?: readonly PluginCardEntry[];
  }
): OutlineSection[] {
  const query = normalize(options.query);
  return sections
    .filter((section) => options.present.includes(section.id))
    .flatMap((section) => {
      const label = options.translate(section.labelKey);
      const coreRows = section.rows
        .filter((row) => rowOnPlatform(row, options.platform))
        .map((row) => ({ id: row.id, label: options.translate(row.labelKey) }));
      const cardRows =
        section.id === PLUGINS_SECTION.id
          ? (options.pluginCards ?? []).map((card) => ({ id: card.id, label: card.label }))
          : [];
      const rows = [...coreRows, ...cardRows];
      if (!query)
        return [{ id: section.id, label, rows, open: section.id === options.openSection }];
      if (normalize(label).includes(query)) return [{ id: section.id, label, rows, open: true }];
      const hits = rows.filter((row) => normalize(row.label).includes(query));
      return hits.length > 0 ? [{ id: section.id, label, rows: hits, open: true }] : [];
    });
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim();
}

export function firstStartingInView<T>(
  items: readonly T[],
  topOf: (item: T) => number | null,
  viewTop: number,
  viewBottom: number
): T | null {
  let covering: T | null = null;
  for (const item of items) {
    const top = topOf(item);
    if (top === null) continue;
    if (top >= viewTop - 1 && top < viewBottom) return item;
    if (top < viewTop) covering = item;
  }
  return covering;
}

export interface OutlinePin {
  pinned: OutlineSelection | null;
  jumping: boolean;
}

export type OutlinePinEvent =
  | { type: "jump"; selection: OutlineSelection }
  | { type: "scroll" }
  | { type: "settled" };

export const INITIAL_OUTLINE_PIN: OutlinePin = { pinned: null, jumping: false };

export function reduceOutlinePin(state: OutlinePin, event: OutlinePinEvent): OutlinePin {
  switch (event.type) {
    case "jump":
      return { pinned: event.selection, jumping: true };
    case "settled":
      return state.jumping ? { ...state, jumping: false } : state;
    case "scroll":
      return state.jumping || !state.pinned ? state : INITIAL_OUTLINE_PIN;
  }
}

export type OutlineTransition =
  | { phase: "idle"; shown: string | null }
  | { phase: "collapsing"; shown: string; next: string | null }
  | { phase: "expanding"; shown: string | null };

export type OutlineTransitionEvent =
  | { type: "section"; section: string | null; animate: boolean }
  | { type: "collapsed" }
  | { type: "expanded" };

export const INITIAL_OUTLINE_TRANSITION: OutlineTransition = { phase: "idle", shown: null };

export function reduceOutlineTransition(
  state: OutlineTransition,
  event: OutlineTransitionEvent
): OutlineTransition {
  switch (event.type) {
    case "section": {
      if (!event.animate) return { phase: "idle", shown: event.section };
      if (state.phase === "idle") {
        if (state.shown === event.section) return state;
        if (state.shown === null) return { phase: "idle", shown: event.section };
        return { phase: "collapsing", shown: state.shown, next: event.section };
      }
      if (state.phase === "collapsing") {
        if (event.section === state.next) return state;
        if (event.section === state.shown) return { phase: "expanding", shown: state.shown };
        return { phase: "collapsing", shown: state.shown, next: event.section };
      }
      if (event.section === state.shown) return state;
      if (state.shown === null) return { phase: "idle", shown: event.section };
      return { phase: "collapsing", shown: state.shown, next: event.section };
    }
    case "collapsed":
      if (state.phase !== "collapsing") return state;
      if (state.next === null) return { phase: "idle", shown: null };
      return { phase: "expanding", shown: state.next };
    case "expanded":
      if (state.phase !== "expanding") return state;
      return { phase: "idle", shown: state.shown };
  }
}
