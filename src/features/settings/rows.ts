import { IS_ANDROID, IS_DESKTOP, IS_WEB } from "@/lib/platform";
import {
  LOCAL_ID_PATTERN,
  PLUGIN_ID_PATTERN,
  PLUGIN_PREFIX,
  collapseContributionRenames,
  isPluginContributionId,
  localIdOfContribution,
  pluginIdOfContribution,
} from "@/features/plugins/ids";
import type { LocaleArrayKey, LocaleStringKey } from "@/lib/locale-keys";

export type SettingsPlatform = "web" | "desktop" | "android";

export type SettingsReveal =
  | { kind: "advanced" }
  | { kind: "pasteCleanupAdvanced" }
  | { kind: "dictationLanguage" }
  | { kind: "plugin"; pluginId: string };

export interface SettingsRowDef {
  id: string;
  labelKey: LocaleStringKey;
  descriptionKey?: LocaleStringKey;
  keywordsKey?: LocaleArrayKey;
  platforms?: readonly SettingsPlatform[];
  reveal?: SettingsReveal;
}

export interface SettingsSectionDef {
  id: string;
  labelKey: LocaleStringKey;
  rows: readonly SettingsRowDef[];
}

export function currentSettingsPlatform(): SettingsPlatform {
  if (IS_ANDROID) return "android";
  if (IS_DESKTOP) return "desktop";
  if (IS_WEB) return "web";
  return "web";
}

export function rowOnPlatform(
  row: SettingsRowDef | PluginSettingsRowDef,
  platform: SettingsPlatform
): boolean {
  return row.platforms === undefined || row.platforms.includes(platform);
}

export type PluginCardRowId = `pluginCard.${string}`;

const PLUGIN_CARD_PREFIX = "pluginCard.";

export function pluginCardRowId(pluginId: string): PluginCardRowId {
  return `${PLUGIN_CARD_PREFIX}${pluginId}`;
}

export function pluginIdOfCardRow(id: string): string | null {
  if (!id.startsWith(PLUGIN_CARD_PREFIX)) return null;
  const pluginId = id.slice(PLUGIN_CARD_PREFIX.length);
  return PLUGIN_ID_PATTERN.test(pluginId) ? pluginId : null;
}

export type PluginSettingsRowId = `plugin.${string}.${string}`;

export function isPluginSettingsRowId(value: string): value is PluginSettingsRowId {
  return isPluginContributionId(value);
}

export function pluginIdOfSettingsRow(value: string): string | null {
  return pluginIdOfContribution(value);
}

export function localIdOfSettingsRow(value: string): string | null {
  return localIdOfContribution(value);
}

export interface PluginSettingsRowDeclaration {
  id: string;
  label: string;
  description?: string;
  keywords?: readonly string[];
  platforms?: readonly SettingsPlatform[];
}

export interface PluginSettingsRowDef {
  id: PluginSettingsRowId;
  pluginId: string;
  localId: string;
  label: string;
  description?: string;
  keywords?: readonly string[];
  platforms?: readonly SettingsPlatform[];
  reveal: { kind: "plugin"; pluginId: string };
}

export interface PluginCardRowDef {
  id: PluginCardRowId;
  reveal: { kind: "plugin"; pluginId: string };
}

export interface PluginSettingsRegistration {
  displayName: string;
  rows: readonly PluginSettingsRowDeclaration[];
  rowRenames?: Readonly<Record<string, string>>;
}

export interface PluginSettingsOwner {
  pluginId: string;
  displayName: string;
}

interface RegisteredSettingsPlugin {
  pluginId: string;
  displayName: string;
  order: number;
  renames: Readonly<Record<string, string>>;
  rows: readonly PluginSettingsRowDef[];
}

const settingsPlugins = new Map<string, RegisteredSettingsPlugin>();
let settingsRegistrationOrder = 0;
const settingsRowsListeners = new Set<() => void>();
let cachedOwners: PluginSettingsOwner[] | null = null;

function notifySettingsRowsChange(): void {
  cachedOwners = null;
  for (const listener of [...settingsRowsListeners]) listener();
}

export function onSettingsRowsChange(listener: () => void): () => void {
  settingsRowsListeners.add(listener);
  return () => {
    settingsRowsListeners.delete(listener);
  };
}

export function registerPluginSettingsRows(
  pluginId: string,
  registration: PluginSettingsRegistration
): () => void {
  if (!PLUGIN_ID_PATTERN.test(pluginId)) {
    throw new Error(`Invalid Plugin id "${pluginId}"`);
  }
  if (typeof registration.displayName !== "string" || registration.displayName.trim() === "") {
    throw new Error(`Plugin "${pluginId}" needs a display name`);
  }
  const declared = new Set<string>();
  const rows: PluginSettingsRowDef[] = [];
  for (const declaration of registration.rows) {
    if (!LOCAL_ID_PATTERN.test(declaration.id)) {
      throw new Error(`Plugin row id "${declaration.id}" is outside this Plugin's namespace`);
    }
    if (declared.has(declaration.id)) {
      throw new Error(`Duplicate Plugin row id "${declaration.id}"`);
    }
    declared.add(declaration.id);
    if (typeof declaration.label !== "string" || declaration.label.trim() === "") {
      throw new Error(`Plugin row "${declaration.id}" needs a label`);
    }
    rows.push({
      id: `${PLUGIN_PREFIX}${pluginId}.${declaration.id}` as PluginSettingsRowId,
      pluginId,
      localId: declaration.id,
      label: declaration.label,
      ...(declaration.description !== undefined ? { description: declaration.description } : {}),
      ...(declaration.keywords !== undefined ? { keywords: declaration.keywords } : {}),
      ...(declaration.platforms !== undefined ? { platforms: declaration.platforms } : {}),
      reveal: { kind: "plugin", pluginId },
    });
  }
  const renames = collapseContributionRenames(registration.rowRenames ?? {}, declared, "row");
  const previous = settingsPlugins.get(pluginId);
  const token = Symbol(pluginId);
  const record: RegisteredSettingsPlugin & { token: symbol } = {
    pluginId,
    displayName: registration.displayName,
    order: previous?.order ?? settingsRegistrationOrder++,
    renames,
    rows,
    token,
  };
  settingsPlugins.set(pluginId, record);
  notifySettingsRowsChange();
  return () => {
    const current = settingsPlugins.get(pluginId) as
      | (RegisteredSettingsPlugin & { token?: symbol })
      | undefined;
    if (current?.token !== token) return;
    settingsPlugins.delete(pluginId);
    notifySettingsRowsChange();
  };
}

function registeredSettingsPlugins(): RegisteredSettingsPlugin[] {
  return [...settingsPlugins.values()].sort((a, b) => a.order - b.order);
}

function isMaibukOwner(pluginId: string): boolean {
  return pluginId === "maibuk" || pluginId.startsWith("maibuk-");
}

export function getPluginSettingsOwners(): PluginSettingsOwner[] {
  if (cachedOwners !== null) return cachedOwners;
  const owners = registeredSettingsPlugins().map((plugin) => ({
    pluginId: plugin.pluginId,
    displayName: plugin.displayName,
  }));
  owners.sort((a, b) => {
    const aMaibuk = isMaibukOwner(a.pluginId) ? 0 : 1;
    const bMaibuk = isMaibukOwner(b.pluginId) ? 0 : 1;
    if (aMaibuk !== bMaibuk) return aMaibuk - bMaibuk;
    const byName = a.displayName.localeCompare(b.displayName);
    if (byName !== 0) return byName;
    return a.pluginId.localeCompare(b.pluginId);
  });
  cachedOwners = owners;
  return owners;
}

export function getPluginSettingsRows(pluginId: string): PluginSettingsRowDef[] {
  return [...(settingsPlugins.get(pluginId)?.rows ?? [])];
}

export function getAllPluginSettingsRows(): PluginSettingsRowDef[] {
  return getPluginSettingsOwners().flatMap((owner) => getPluginSettingsRows(owner.pluginId));
}

export function findPluginSettingsRow(
  id: string
): { pluginId: string; displayName: string; row: PluginSettingsRowDef } | undefined {
  const pluginId = pluginIdOfSettingsRow(id);
  if (pluginId === null) return undefined;
  const plugin = settingsPlugins.get(pluginId);
  if (!plugin) return undefined;
  const row = plugin.rows.find((candidate) => candidate.id === id);
  if (!row) return undefined;
  return { pluginId, displayName: plugin.displayName, row };
}

export function resolvePluginSettingsRowRename(value: string): string {
  const pluginId = pluginIdOfSettingsRow(value);
  if (pluginId === null) return value;
  const localId = localIdOfSettingsRow(value);
  const renamed = localId === null ? undefined : settingsPlugins.get(pluginId)?.renames[localId];
  return renamed === undefined ? value : `${PLUGIN_PREFIX}${pluginId}.${renamed}`;
}
