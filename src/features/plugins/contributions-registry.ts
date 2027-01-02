import type { PluginIconSpec } from "@/features/plugins/inline-icon";

import i18n from "@/i18n";
import { PLUGIN_TARGETS } from "@/features/plugins/manifest-constants";
import type { PluginContributionId } from "@/features/plugins/types";
import type { Language } from "@/features/settings/types";
import type { PluginCommandId } from "@/lib/shortcut-registry";

export type BuiltInPluginTarget = (typeof PLUGIN_TARGETS)[number];
export type PluginTarget = BuiltInPluginTarget | `plugin.${string}.${string}`;

export interface PluginPageDef {
  pluginId: string;
  displayName: string;
  localId: string;
  id: PluginContributionId;
  title: string;
  frame?: string;
  hideTitle?: true;
  hideBack?: true;
  commandId: PluginCommandId;
  icon?: PluginIconSpec;
}

export interface PluginSidebarEntryDef {
  pluginId: string;
  displayName: string;
  pageId: string;
  pageRoute: string;
  title: string;
  icon?: PluginIconSpec;
  commandId: PluginCommandId;
  seeded?: true;
}

export interface PluginCanvasReferenceSourceDef {
  pluginId: string;
  displayName: string;
  localId: string;
  id: PluginContributionId;
  label: string;
  icon: PluginIconSpec;
  preview?: "landscape" | "portrait";
}

export interface PluginToolDef {
  pluginId: string;
  displayName: string;
  localId: string;
  id: PluginContributionId;
  summary: string;
  description: string;
  input: Record<string, unknown>;
  writes: boolean;
}

export interface PluginItemMenuEntryDef {
  pluginId: string;
  displayName: string;
  commandId: PluginCommandId;
  localId: string;
  label: string;
  targets: readonly PluginTarget[];
}

export interface PluginCommandDef {
  id: PluginCommandId;
  pluginId: string;
  localId: string;
  contexts: readonly string[];
  targets?: readonly PluginTarget[];
  pageId?: string;
}

export interface RegisteredContributions {
  pluginId: string;
  displayName: string;
  commands: readonly PluginCommandDef[];
  pages: readonly PluginPageDef[];
  sidebarEntries: readonly PluginSidebarEntryDef[];
  itemMenuEntries: readonly PluginItemMenuEntryDef[];
  canvasReferenceSources: readonly PluginCanvasReferenceSourceDef[];
  tools: readonly PluginToolDef[];
  token: symbol;
  seeded?: true;
}

export function pluginPageRoute(pluginId: string, pageId: string): string {
  return `/plugin/${pluginId}/${pageId}`;
}

const contributions = new Map<string, RegisteredContributions>();
const listeners = new Set<() => void>();
const knownPluginNames = new Map<string, string>();
const knownCanvasReferenceSources = new Map<string, PluginCanvasReferenceSourceDef>();
let cachedPages: PluginPageDef[] | null = null;
let cachedSidebar: PluginSidebarEntryDef[] | null = null;
let cachedCanvasReferenceSources: PluginCanvasReferenceSourceDef[] | null = null;
const cachedItemMenu = new Map<PluginTarget, PluginItemMenuEntryDef[]>();

export function notifyContributionsChange(): void {
  cachedPages = null;
  cachedSidebar = null;
  cachedCanvasReferenceSources = null;
  cachedItemMenu.clear();
  for (const listener of [...listeners]) listener();
}

export function onPluginContributionsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRegisteredContributions(pluginId: string): RegisteredContributions | undefined {
  return contributions.get(pluginId);
}

export function setRegisteredContributions(
  pluginId: string,
  record: RegisteredContributions
): void {
  contributions.set(pluginId, record);
  knownPluginNames.set(pluginId, record.displayName);
  for (const source of record.canvasReferenceSources) {
    knownCanvasReferenceSources.set(source.id, source);
  }
}

export function getKnownPluginName(pluginId: string): string | undefined {
  return knownPluginNames.get(pluginId);
}

export function getKnownCanvasReferenceSource(
  sourceId: string
): PluginCanvasReferenceSourceDef | undefined {
  return knownCanvasReferenceSources.get(sourceId);
}

export function deleteRegisteredContributions(pluginId: string): void {
  contributions.delete(pluginId);
}

export function seedPluginSidebarEntries(entries: readonly PluginSidebarEntryDef[]): void {
  const byPlugin = new Map<string, PluginSidebarEntryDef[]>();
  for (const entry of entries) {
    if (contributions.has(entry.pluginId)) continue;
    const list = byPlugin.get(entry.pluginId) ?? [];
    list.push({ ...entry, seeded: true });
    byPlugin.set(entry.pluginId, list);
  }
  if (byPlugin.size === 0) return;
  for (const [pluginId, sidebarEntries] of byPlugin) {
    contributions.set(pluginId, {
      pluginId,
      displayName: sidebarEntries[0].displayName,
      commands: [],
      pages: [],
      sidebarEntries,
      itemMenuEntries: [],
      canvasReferenceSources: [],
      tools: [],
      token: Symbol(pluginId),
      seeded: true,
    });
  }
  notifyContributionsChange();
}

export function dropSeededPluginContributions(
  keep: (pluginId: string) => boolean = () => false
): void {
  let dropped = false;
  for (const [pluginId, record] of contributions) {
    if (record.seeded !== true || keep(pluginId)) continue;
    contributions.delete(pluginId);
    dropped = true;
  }
  if (dropped) notifyContributionsChange();
}

function isMaibukOwner(pluginId: string): boolean {
  return pluginId === "maibuk" || pluginId.startsWith("maibuk-");
}

function compareOwners(
  a: { displayName: string; pluginId: string },
  b: { displayName: string; pluginId: string }
): number {
  const aMaibuk = isMaibukOwner(a.pluginId) ? 0 : 1;
  const bMaibuk = isMaibukOwner(b.pluginId) ? 0 : 1;
  if (aMaibuk !== bMaibuk) return aMaibuk - bMaibuk;
  const byName = a.displayName.localeCompare(b.displayName);
  if (byName !== 0) return byName;
  return a.pluginId.localeCompare(b.pluginId);
}

export function getPluginPages(): PluginPageDef[] {
  if (cachedPages !== null) return cachedPages;
  const records = [...contributions.values()].sort(compareOwners);
  cachedPages = records.flatMap((record) => [...record.pages]);
  return cachedPages;
}

export function getPluginSidebarEntries(): PluginSidebarEntryDef[] {
  if (cachedSidebar !== null) return cachedSidebar;
  const records = [...contributions.values()].sort(compareOwners);
  cachedSidebar = records.flatMap((record) => [...record.sidebarEntries]);
  return cachedSidebar;
}

export function getPluginCanvasReferenceSources(): PluginCanvasReferenceSourceDef[] {
  if (cachedCanvasReferenceSources !== null) return cachedCanvasReferenceSources;
  const records = [...contributions.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName)
  );
  cachedCanvasReferenceSources = records.flatMap((record) => [...record.canvasReferenceSources]);
  return cachedCanvasReferenceSources;
}

export function getPluginTools(): PluginToolDef[] {
  return [...contributions.values()].sort(compareOwners).flatMap((record) => [...record.tools]);
}

export function getPluginItemMenuEntries(kind: PluginTarget): PluginItemMenuEntryDef[] {
  const cached = cachedItemMenu.get(kind);
  if (cached !== undefined) return cached;
  const records = [...contributions.values()].sort(compareOwners);
  const entries = records
    .flatMap((record) => [...record.itemMenuEntries])
    .filter((entry) => entry.targets.includes(kind));
  cachedItemMenu.set(kind, entries);
  return entries;
}

export function getPluginCommands(pluginId: string): PluginCommandDef[] {
  return [...(contributions.get(pluginId)?.commands ?? [])];
}

export function getPluginCommand(pluginId: string, localId: string): PluginCommandDef | undefined {
  return contributions.get(pluginId)?.commands.find((command) => command.localId === localId);
}

export function getPluginPage(pluginId: string, pageId: string): PluginPageDef | undefined {
  return contributions.get(pluginId)?.pages.find((page) => page.localId === pageId);
}

export function currentUILanguage(): Language {
  const raw = i18n.resolvedLanguage ?? i18n.language ?? "en";
  return raw.split("-")[0] === "es" ? "es" : "en";
}

export function resetPluginContributionsForTests(): void {
  contributions.clear();
  knownPluginNames.clear();
  knownCanvasReferenceSources.clear();
  notifyContributionsChange();
}
