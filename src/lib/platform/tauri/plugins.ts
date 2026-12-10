import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { IS_ANDROID } from "@/lib/platform";
import type { PluginDirectoryAdapter, PluginFolder } from "@/lib/platform/types";

interface PluginFolderFilePayload {
  path: string;
  bytes: string;
}

interface PluginFolderPayload {
  name: string;
  hash: string | null;
  files: PluginFolderFilePayload[];
}

interface InstalledPluginPayload {
  id: string;
  hash: string;
}

function decodeBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function createTauriPluginDirectory(): PluginDirectoryAdapter {
  const adapter: PluginDirectoryAdapter = {
    kind: IS_ANDROID ? "android" : "desktop",

    async listFolders(): Promise<string[]> {
      try {
        return await invoke<string[]>("list_plugin_folders");
      } catch (error) {
        console.warn("The Plugin Directory could not be listed", error);
        return [];
      }
    },

    async readFolder(name: string): Promise<PluginFolder | null> {
      try {
        const payload = await invoke<PluginFolderPayload | null>("read_plugin_folder", { name });
        if (!payload) return null;
        const folder: PluginFolder = {
          name: payload.name,
          files: payload.files.map((file) => ({
            path: file.path,
            bytes: decodeBase64(file.bytes),
          })),
        };
        if (payload.hash !== null) folder.hash = payload.hash;
        return folder;
      } catch (error) {
        console.warn(`The Plugin folder ${name} could not be read`, error);
        return null;
      }
    },

    async replaceFolder(name: string): Promise<boolean> {
      try {
        await invoke("replace_builtin_plugin_folder", { name });
        return true;
      } catch (error) {
        console.warn(`The Built-in Plugin folder ${name} could not be replaced`, error);
        return false;
      }
    },

    async addFromZip(): Promise<string | null> {
      const installed = await invoke<InstalledPluginPayload | null>("add_plugin_from_zip");
      return installed?.id ?? null;
    },

    async removeFolder(name: string): Promise<boolean> {
      try {
        return await invoke<boolean>("remove_plugin_folder", { id: name });
      } catch (error) {
        console.warn(`The Plugin folder ${name} could not be removed`, error);
        return false;
      }
    },

    watch(onChanged: (id: string) => void): () => void {
      void invoke("watch_plugin_directory").catch((error) => {
        console.warn("The Plugin Directory could not be watched", error);
      });
      let unlisten: UnlistenFn | null = null;
      let stopped = false;
      void listen<{ id: string }>("plugins://changed", (event) => {
        const id = event.payload?.id;
        if (typeof id === "string") onChanged(id);
      })
        .then((stop) => {
          if (stopped) stop();
          else unlisten = stop;
        })
        .catch((error) => {
          console.warn("The Plugin change listener could not be attached", error);
        });
      return () => {
        stopped = true;
        unlisten?.();
        unlisten = null;
        void invoke("unwatch_plugin_directory").catch(() => {});
      };
    },
  };

  if (!IS_ANDROID) {
    adapter.addFromFolder = async (): Promise<string | null> => {
      const installed = await invoke<InstalledPluginPayload | null>("add_plugin_from_folder");
      return installed?.id ?? null;
    };

    adapter.openDirectory = async (): Promise<void> => {
      await invoke("open_plugin_directory");
    };

    adapter.changeDirectory = async (): Promise<boolean> => {
      const picked = await invoke<string | null>("pick_plugin_directory", { defaultPath: null });
      return picked !== null;
    };
  }

  return adapter;
}
