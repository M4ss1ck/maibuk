import { invoke } from "@tauri-apps/api/core";
import type {
  PluginDroppedFile,
  PluginFileGrant,
  PluginFileGrantStore,
  PluginFileStat,
  PluginFolderPick,
} from "@/lib/platform/types";
import { PluginApiError, type PluginApiErrorCode } from "@/plugin-sdk/protocol";

const REFUSALS: readonly (readonly [string, PluginApiErrorCode])[] = [
  ["file-missing:", "file-missing"],
  ["invalid-params:", "invalid-params"],
];

function refusal(error: unknown): unknown {
  const text = error instanceof Error ? error.message : String(error);
  for (const [prefix, code] of REFUSALS) {
    if (text.startsWith(prefix)) {
      return new PluginApiError({ code, message: text.slice(prefix.length).trim() });
    }
  }
  return error instanceof Error ? error : new Error(text);
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return args === undefined ? await invoke<T>(command) : await invoke<T>(command, args);
  } catch (error) {
    throw refusal(error);
  }
}

export function createTauriPluginFileGrantStore(): PluginFileGrantStore {
  return {
    async pick(pluginId: string, extensions: readonly string[]): Promise<PluginFileGrant | null> {
      return call<PluginFileGrant | null>("plugin_files_pick", {
        pluginId,
        extensions: [...extensions],
      });
    },

    async pickMany(
      pluginId: string,
      extensions: readonly string[]
    ): Promise<PluginFileGrant[] | null> {
      return call<PluginFileGrant[] | null>("plugin_files_pick_many", {
        pluginId,
        extensions: [...extensions],
      });
    },

    async pickFolder(
      pluginId: string,
      extensions: readonly string[]
    ): Promise<PluginFolderPick | null> {
      return call<PluginFolderPick | null>("plugin_files_pick_folder", {
        pluginId,
        extensions: [...extensions],
      });
    },

    async drop(pluginId: string, files: readonly PluginDroppedFile[]): Promise<PluginFileGrant[]> {
      const paths = files.flatMap((entry) => ("path" in entry ? [entry.path] : []));
      if (paths.length === 0) return [];
      return call<PluginFileGrant[]>("plugin_files_drop", { pluginId, paths });
    },

    async read(
      pluginId: string,
      grant: string,
      offset: number,
      length: number
    ): Promise<ArrayBuffer> {
      return call<ArrayBuffer>("plugin_files_read", { pluginId, grant, offset, length });
    },

    async stat(pluginId: string, grant: string): Promise<PluginFileStat> {
      return call<PluginFileStat>("plugin_files_stat", { pluginId, grant });
    },

    async requestAccess(): Promise<boolean> {
      return true;
    },

    async release(pluginId: string, grant: string): Promise<void> {
      await call<void>("plugin_files_release", { pluginId, grant });
    },

    async list(pluginId: string): Promise<PluginFileGrant[]> {
      return call<PluginFileGrant[]>("plugin_files_list", { pluginId });
    },

    async clearPlugin(pluginId: string): Promise<void> {
      await call<void>("plugin_files_clear_plugin", { pluginId });
    },

    async clearAll(): Promise<void> {
      await call<void>("plugin_files_clear_all");
    },
  };
}
