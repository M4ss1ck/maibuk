import type { PluginLifecycle } from "@/features/plugins/types";

let installedLifecycle: PluginLifecycle | null = null;
const installedListeners = new Set<() => void>();

export function getPluginLifecycle(): PluginLifecycle | null {
  return installedLifecycle;
}

export function setPluginLifecycleInstance(lifecycle: PluginLifecycle | null): void {
  installedLifecycle = lifecycle;
  if (lifecycle === null) return;
  for (const listener of [...installedListeners]) listener();
}

export function onPluginLifecycleInstalled(listener: () => void): () => void {
  installedListeners.add(listener);
  return () => {
    installedListeners.delete(listener);
  };
}

export function resetPluginLifecycleForTests(): void {
  installedLifecycle?.dispose();
  installedLifecycle = null;
}
