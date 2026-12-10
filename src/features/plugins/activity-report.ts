export const PLUGIN_ACTIVITY_THROTTLE_MS = 1_000;

interface PluginActivityBridge {
  report(pluginId: string, version: string, at: number): void;
}

function androidActivityBridge(): PluginActivityBridge | undefined {
  return (globalThis.window as { MaibukPluginActivity?: PluginActivityBridge } | undefined)
    ?.MaibukPluginActivity;
}

export function createPluginActivityReporter(
  options: { bridge?: () => PluginActivityBridge | undefined; now?: () => number } = {}
): (pluginId: string, version: string) => void {
  const bridge = options.bridge ?? androidActivityBridge;
  const now = options.now ?? Date.now;
  const lastSent = new Map<string, number>();
  return (pluginId, version) => {
    const activity = bridge();
    if (!activity) return;
    const at = now();
    const last = lastSent.get(pluginId);
    if (last !== undefined && at - last < PLUGIN_ACTIVITY_THROTTLE_MS) return;
    lastSent.set(pluginId, at);
    try {
      activity.report(pluginId, version, at);
    } catch {}
  };
}

export const reportPluginActivity = createPluginActivityReporter();
