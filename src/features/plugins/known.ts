import type { PluginManifest } from "@/features/plugins/types";

export const PLUGIN_KNOWN_STORAGE_KEY = "maibuk-plugins-known";

export interface KnownPlugin {
  pluginId: string;
  manifest: PluginManifest;
  builtIn: boolean;
  removed: boolean;
  dataSizeWarned?: boolean;
}

interface StoredKnown {
  version: 1;
  plugins: readonly KnownPlugin[];
}

function isManifest(value: unknown): value is PluginManifest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.name === "string";
}

function isKnown(value: unknown): value is KnownPlugin {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.pluginId === "string" &&
    typeof record.builtIn === "boolean" &&
    typeof record.removed === "boolean" &&
    isManifest(record.manifest)
  );
}

function read(): KnownPlugin[] {
  try {
    const raw = localStorage.getItem(PLUGIN_KNOWN_STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return [];
    const plugins = (parsed as { plugins?: unknown }).plugins;
    if (!Array.isArray(plugins)) return [];
    return plugins.filter(isKnown);
  } catch {
    return [];
  }
}

function write(plugins: KnownPlugin[]): void {
  localStorage.setItem(PLUGIN_KNOWN_STORAGE_KEY, serializeKnownPlugins(plugins));
}

function serializeKnownPlugins(plugins: readonly KnownPlugin[]): string {
  return JSON.stringify({ version: 1, plugins } satisfies StoredKnown);
}

export function listKnownPlugins(): KnownPlugin[] {
  return read();
}

export function getKnownPlugin(pluginId: string): KnownPlugin | null {
  return read().find((known) => known.pluginId === pluginId) ?? null;
}

export function saveKnownPlugin(known: KnownPlugin): void {
  write([...read().filter((current) => current.pluginId !== known.pluginId), known]);
}

export function markPluginRemoved(pluginId: string): void {
  const known = getKnownPlugin(pluginId);
  if (known === null || known.removed) return;
  write([
    ...read().filter((current) => current.pluginId !== pluginId),
    { ...known, removed: true },
  ]);
}

export function markPluginDataSizeWarned(pluginId: string): void {
  const known = getKnownPlugin(pluginId);
  if (known === null || known.dataSizeWarned === true) return;
  write([
    ...read().filter((current) => current.pluginId !== pluginId),
    { ...known, dataSizeWarned: true },
  ]);
}

export function clearKnownPlugins(): void {
  localStorage.removeItem(PLUGIN_KNOWN_STORAGE_KEY);
}
