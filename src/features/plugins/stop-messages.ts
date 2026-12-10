export const PLUGIN_STOP_MESSAGE_KEYS = {
  "startup-timeout": "plugins.stopped.startupTimeout",
  unresponsive: "plugins.stopped.unresponsive",
  throttled: "plugins.stopped.throttled",
  "remote-ui-limit": "plugins.stopped.remoteUiLimit",
  "out-of-memory": "plugins.stopped.outOfMemory",
  crashed: "plugins.stopped.crashed",
} as const;

export type PluginStopMessageReason = keyof typeof PLUGIN_STOP_MESSAGE_KEYS;

export type PluginStopMessageKey = (typeof PLUGIN_STOP_MESSAGE_KEYS)[PluginStopMessageReason];

export function hasStopMessage(reason: string): reason is PluginStopMessageReason {
  return reason in PLUGIN_STOP_MESSAGE_KEYS;
}

export function pluginStopMessageKey(reason: string): PluginStopMessageKey | null {
  return hasStopMessage(reason) ? PLUGIN_STOP_MESSAGE_KEYS[reason] : null;
}
