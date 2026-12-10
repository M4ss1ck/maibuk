import type { PluginSecretStore } from "@/features/plugins/secret-store";

const VALUES_KEY = "maibuk.pluginSecrets.v1";
const REMEMBER_KEY = "maibuk.pluginSecrets.remember.v1";

export interface WebPluginSecretStore extends PluginSecretStore {
  isRemembered(pluginId: string): boolean;
  setRemembered(pluginId: string, on: boolean): Promise<void>;
}

type PersistedValues = Record<string, Record<string, string>>;

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function writeJson(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
}

function removeKey(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {}
}

function readValues(storage: Storage): PersistedValues {
  const parsed = readJson<unknown>(storage, VALUES_KEY, {});
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const values: PersistedValues = {};
  for (const [pluginId, names] of Object.entries(parsed as Record<string, unknown>)) {
    if (names === null || typeof names !== "object" || Array.isArray(names)) continue;
    const record: Record<string, string> = {};
    for (const [name, value] of Object.entries(names as Record<string, unknown>)) {
      if (typeof value === "string") record[name] = value;
    }
    values[pluginId] = record;
  }
  return values;
}

function readRemembered(storage: Storage): string[] {
  const parsed = readJson<unknown>(storage, REMEMBER_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id): id is string => typeof id === "string");
}

function writeValues(storage: Storage, values: PersistedValues): void {
  if (Object.keys(values).length === 0) removeKey(storage, VALUES_KEY);
  else writeJson(storage, VALUES_KEY, values);
}

function writeRemembered(storage: Storage, ids: string[]): void {
  if (ids.length === 0) removeKey(storage, REMEMBER_KEY);
  else writeJson(storage, REMEMBER_KEY, ids);
}

export function createWebPluginSecretStore(storage: Storage = localStorage): WebPluginSecretStore {
  const memory = new Map<string, Map<string, string>>();
  const remembered = new Set<string>(readRemembered(storage));

  const restored = readValues(storage);
  for (const pluginId of remembered) {
    const names = restored[pluginId];
    if (names === undefined) continue;
    memory.set(pluginId, new Map(Object.entries(names)));
  }

  function persist(pluginId: string): void {
    const values = readValues(storage);
    const names = memory.get(pluginId);
    if (names === undefined || names.size === 0) delete values[pluginId];
    else values[pluginId] = Object.fromEntries(names);
    writeValues(storage, values);
  }

  return {
    async set(pluginId, name, value): Promise<void> {
      let names = memory.get(pluginId);
      if (!names) {
        names = new Map<string, string>();
        memory.set(pluginId, names);
      }
      names.set(name, value);
      if (remembered.has(pluginId)) persist(pluginId);
    },

    async delete(pluginId, name): Promise<void> {
      memory.get(pluginId)?.delete(name);
      if (remembered.has(pluginId)) persist(pluginId);
    },

    async listNames(pluginId): Promise<string[]> {
      return [...(memory.get(pluginId)?.keys() ?? [])].sort();
    },

    async read(pluginId, name): Promise<string | null> {
      return memory.get(pluginId)?.get(name) ?? null;
    },

    async clearPlugin(pluginId): Promise<void> {
      memory.delete(pluginId);
      remembered.delete(pluginId);
      const values = readValues(storage);
      delete values[pluginId];
      writeValues(storage, values);
      writeRemembered(storage, [...remembered]);
    },

    async clearAll(): Promise<void> {
      memory.clear();
      remembered.clear();
      removeKey(storage, VALUES_KEY);
      removeKey(storage, REMEMBER_KEY);
    },

    isRemembered(pluginId): boolean {
      return remembered.has(pluginId);
    },

    async setRemembered(pluginId, on): Promise<void> {
      if (on) {
        remembered.add(pluginId);
        persist(pluginId);
        writeRemembered(storage, [...remembered]);
        return;
      }
      remembered.delete(pluginId);
      const values = readValues(storage);
      delete values[pluginId];
      writeValues(storage, values);
      writeRemembered(storage, [...remembered]);
    },
  };
}
