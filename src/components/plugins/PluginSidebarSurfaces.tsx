import type { PluginSidebarEntryDef } from "@/features/plugins/contributions-registry";
import { usePluginSurface } from "@/hooks/usePluginSurface";

export function PluginSidebarSurfaces({ entries }: { entries: readonly PluginSidebarEntryDef[] }) {
  return (
    <>
      {entries.map((entry) => (
        <SidebarSurface key={entry.pageRoute} pluginId={entry.pluginId} pageId={entry.pageId} />
      ))}
    </>
  );
}

function SidebarSurface({ pluginId, pageId }: { pluginId: string; pageId: string }) {
  usePluginSurface(pluginId, `sidebar:${pageId}`);
  return null;
}
