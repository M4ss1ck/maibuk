import { useCallback, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useInstalledPluginLifecycle, usePluginLifecycleRevision } from "@/hooks/usePluginSurface";
import { pluginRunKey } from "@/components/plugins/plugin-run-key";
import { PluginRemoteUiSurface } from "@/features/plugins/remote-ui/surface";
import { usePluginRemoteUi } from "@/features/plugins/remote-ui/use-plugin-remote-ui";
import type { PluginLifecycle, PluginRuntime } from "@/features/plugins/types";
import type { PluginUiMountKind } from "@/plugin-sdk/protocol";

export function stopRemoteUi(lifecycle: PluginLifecycle | null, pluginId: string): void {
  lifecycle?.stop(pluginId, "remote-ui-limit");
}

function PluginRemoteUiRun({
  runtime,
  pageId,
  kind,
  pending,
  onStop,
}: {
  runtime: PluginRuntime;
  pageId: string;
  kind: PluginUiMountKind;
  pending: ReactNode;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const { ui, mounted, failed } = usePluginRemoteUi(runtime, pageId, onStop, kind);
  if (failed) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t("plugins.ui.couldNotDisplay")}
      </p>
    );
  }
  return (
    <>
      {!mounted && pending}
      {ui && <PluginRemoteUiSurface ui={ui} onError={onStop} />}
    </>
  );
}

export function PluginRemoteUiBoundary({
  pluginId,
  pageId,
  kind = "page",
  pending = null,
}: {
  pluginId: string;
  pageId: string;
  kind?: PluginUiMountKind;
  pending?: ReactNode;
}) {
  const lifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(lifecycle);
  const lifecycleRef = useRef(lifecycle);
  lifecycleRef.current = lifecycle;

  const stop = useCallback(() => {
    stopRemoteUi(lifecycleRef.current, pluginId);
  }, [pluginId]);

  const runtime = lifecycle?.runtime(pluginId) ?? null;
  const status = lifecycle?.state(pluginId)?.status ?? null;
  if (status === "starting") return pending;
  if (runtime === null || (status !== "ready" && status !== "unavailable")) return null;
  return (
    <PluginRemoteUiRun
      key={pluginRunKey(runtime)}
      runtime={runtime}
      pageId={pageId}
      kind={kind}
      pending={pending}
      onStop={stop}
    />
  );
}
