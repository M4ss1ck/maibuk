import { usePluginSurface } from "@/hooks/usePluginSurface";

export function PluginSurface({ pluginId, surface }: { pluginId: string; surface: string }) {
  usePluginSurface(pluginId, surface);
  return null;
}
