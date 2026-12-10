import type { PluginRuntime } from "@/features/plugins/types";

const runKeys = new WeakMap<PluginRuntime, number>();
let nextRunKey = 0;

export function pluginRunKey(runtime: PluginRuntime): number {
  let key = runKeys.get(runtime);
  if (key === undefined) {
    nextRunKey += 1;
    key = nextRunKey;
    runKeys.set(runtime, key);
  }
  return key;
}
