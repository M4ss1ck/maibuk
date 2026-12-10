export function benchMarksEnabled(): boolean {
  return import.meta.env.DEV || import.meta.env.VITE_PLUGIN_BENCH === "1";
}

export function pluginHighlightsMeasureName(pluginId: string): string {
  return `plugin.highlights:${pluginId}`;
}

export function pluginHeartbeatMissMarkName(pluginId: string): string {
  return `plugin.heartbeat-miss:${pluginId}`;
}
