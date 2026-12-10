import { useEffect, useState } from "react";
import {
  getPluginLifecycle,
  onPluginLifecycleInstalled,
} from "@/features/plugins/lifecycle-instance";
import { readStoppedPlugin, type StoppedPlugin } from "@/features/plugins/stopped";
import type { PluginLifecycle } from "@/features/plugins/types";

export function useInstalledPluginLifecycle(): PluginLifecycle | null {
  const [lifecycle, setLifecycle] = useState<PluginLifecycle | null>(() => getPluginLifecycle());
  useEffect(() => onPluginLifecycleInstalled(() => setLifecycle(getPluginLifecycle())), []);
  return lifecycle;
}

export function usePluginLifecycleRevision(lifecycle: PluginLifecycle | null): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!lifecycle) return;
    return lifecycle.subscribe(() => setRevision((current) => current + 1));
  }, [lifecycle]);
  return revision;
}

export function usePluginLaunchScanned(lifecycle: PluginLifecycle | null): boolean {
  const [scanned, setScanned] = useState(() => lifecycle?.launchScanned() ?? false);
  useEffect(() => {
    if (!lifecycle) return;
    setScanned(lifecycle.launchScanned());
    return lifecycle.onLaunchScanned(() => setScanned(true));
  }, [lifecycle]);
  return scanned;
}

export function usePluginSurface(
  pluginId: string | null | undefined,
  surface: string,
  enabled = true
): void {
  const lifecycle = useInstalledPluginLifecycle();
  useEffect(() => {
    if (!enabled || !pluginId || !lifecycle) return;
    lifecycle.surfaceReached(pluginId, surface);
    return () => lifecycle.surfaceLeft(pluginId, surface);
  }, [lifecycle, pluginId, surface, enabled]);
}

export function useStoppedPlugin(pluginId: string): StoppedPlugin | null {
  const lifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(lifecycle);
  usePluginLaunchScanned(lifecycle);
  return readStoppedPlugin(lifecycle, pluginId);
}
