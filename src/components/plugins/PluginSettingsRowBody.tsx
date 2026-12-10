import { Suspense, lazy } from "react";
import { usePluginSurface } from "@/hooks/usePluginSurface";

const PluginRemoteUiBoundary = lazy(() =>
  import("@/features/plugins/remote-ui").then((module) => ({
    default: module.PluginRemoteUiBoundary,
  }))
);

const LOADING = <span hidden data-settings-loading="plugin" />;

export function PluginSettingsRowBody({ pluginId, rowId }: { pluginId: string; rowId: string }) {
  usePluginSurface(pluginId, `settingsRow:${rowId}`);
  return (
    <Suspense fallback={LOADING}>
      <PluginRemoteUiBoundary
        pluginId={pluginId}
        pageId={rowId}
        kind="settingsRow"
        pending={LOADING}
      />
    </Suspense>
  );
}
