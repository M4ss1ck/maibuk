export interface PluginSecretStore {
  set(pluginId: string, name: string, value: string): Promise<void>;
  delete(pluginId: string, name: string): Promise<void>;
  listNames(pluginId: string): Promise<string[]>;
  read(pluginId: string, name: string): Promise<string | null>;
  clearPlugin(pluginId: string): Promise<void>;
  clearAll(): Promise<void>;
  isRemembered?(pluginId: string): boolean;
  setRemembered?(pluginId: string, on: boolean): Promise<void>;
}

let installedStore: PluginSecretStore | null = null;

export function registerPluginSecretStore(store: PluginSecretStore | null): void {
  installedStore = store;
}

export function getPluginSecretStore(): PluginSecretStore | null {
  return installedStore;
}

export function createMemoryPluginSecretStore(): PluginSecretStore {
  const byPlugin = new Map<string, Map<string, string>>();
  return {
    async set(pluginId, name, value): Promise<void> {
      let secrets = byPlugin.get(pluginId);
      if (!secrets) {
        secrets = new Map<string, string>();
        byPlugin.set(pluginId, secrets);
      }
      secrets.set(name, value);
    },
    async delete(pluginId, name): Promise<void> {
      byPlugin.get(pluginId)?.delete(name);
    },
    async listNames(pluginId): Promise<string[]> {
      return [...(byPlugin.get(pluginId)?.keys() ?? [])].sort();
    },
    async read(pluginId, name): Promise<string | null> {
      return byPlugin.get(pluginId)?.get(name) ?? null;
    },
    async clearPlugin(pluginId): Promise<void> {
      byPlugin.delete(pluginId);
    },
    async clearAll(): Promise<void> {
      byPlugin.clear();
    },
  };
}
