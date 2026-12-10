import { invoke } from "@tauri-apps/api/core";
import { IS_ANDROID } from "@/lib/platform";
import type { PluginFileSaver } from "@/lib/platform/types";
import { bytesToBase64 } from "@/plugin-sdk/protocol";

export const SAVE_TOKEN_HEADER = "x-save-token";

export const SAVE_JSON_CHUNK_BYTES = 512 * 1024;

function osMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createTauriPluginFileSaver(): PluginFileSaver {
  return {
    async save(name, _mimeType, blob): Promise<"saved" | "cancelled"> {
      const token = await invoke<number | null>("plugin_files_save_begin", { name });
      if (token === null) return "cancelled";
      try {
        const reader = blob.stream().getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (IS_ANDROID) {
              for (let offset = 0; offset < value.length; offset += SAVE_JSON_CHUNK_BYTES) {
                const chunk = value.subarray(offset, offset + SAVE_JSON_CHUNK_BYTES);
                await invoke("plugin_files_save_write", {
                  token,
                  data: bytesToBase64(chunk),
                });
              }
            } else {
              await invoke("plugin_files_save_write", value, {
                headers: { [SAVE_TOKEN_HEADER]: String(token) },
              });
            }
          }
        } finally {
          reader.releaseLock();
        }
        await invoke("plugin_files_save_commit", { token });
        return "saved";
      } catch (error) {
        await invoke("plugin_files_save_abort", { token }).catch(() => undefined);
        throw new Error(osMessage(error));
      }
    },
  };
}
