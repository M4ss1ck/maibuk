import { fetch } from "@tauri-apps/plugin-http";
import type { PluginFetchAdapter } from "@/lib/platform/types";

export const tauriPluginFetch: PluginFetchAdapter = (url, init) =>
  fetch(url, { ...init, maxRedirections: 0 });
