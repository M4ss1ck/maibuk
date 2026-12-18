import type { RemoteMutationRecord } from "@remote-dom/core";
import { ThreadMessagePort } from "@quilted/threads";
import { useEffect, useRef, useState } from "react";
import { openPluginUiMount } from "@/features/plugins/remote-ui/mount";
import { createPluginRemoteUi, type PluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import type { PluginRuntime } from "@/features/plugins/types";
import type { PluginUiMountKind } from "@/plugin-sdk/protocol";

export function usePluginRemoteUi(
  runtime: Pick<PluginRuntime, "broker" | "manifest" | "files" | "sendFrame">,
  pageId: string,
  onViolation: (violation: PluginUiViolation) => void,
  kind: PluginUiMountKind = "page"
): { ui: PluginRemoteUi | null; mounted: boolean; failed: boolean } {
  const handler = useRef(onViolation);
  handler.current = onViolation;
  const [ui, setUi] = useState<PluginRemoteUi | null>(null);
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const created = createPluginRemoteUi({
      onViolation: (violation) => handler.current(violation),
      frameHost: runtime,
      pluginId: runtime.manifest.id,
    });
    const mount = openPluginUiMount(runtime.broker, pageId, kind);
    mount.port.start();
    const thread = new ThreadMessagePort(mount.port, {
      exports: {
        mutate: (records: readonly RemoteMutationRecord[]) => created.connection.mutate(records),
        call: (id: string, method: string, ...args: readonly unknown[]) =>
          created.connection.call(id, method, ...args),
      },
    });
    setUi(created);
    mount.mounted.then(
      () => {
        if (!cancelled) setMounted(true);
      },
      () => {
        if (!cancelled) setFailed(true);
      }
    );
    return () => {
      cancelled = true;
      void mount.unmount();
      thread.close();
      created.dispose();
      setUi(null);
      setMounted(false);
      setFailed(false);
    };
  }, [runtime, pageId, kind]);

  return { ui, mounted, failed };
}
