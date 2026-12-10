import type { PluginFetchAdapter } from "@/lib/platform/types";

export const webPluginFetch: PluginFetchAdapter = (url, init) => globalThis.fetch(url, init);
