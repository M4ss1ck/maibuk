import type { PluginBroker } from "@/features/plugins/types";
import {
  PLUGIN_UI_MOUNT_REQUEST,
  PLUGIN_UI_UNMOUNT_REQUEST,
  type PluginUiMountKind,
} from "@/plugin-sdk/protocol";

export interface PluginUiMount {
  port: MessagePort;
  surface: string;
  mounted: Promise<void>;
  unmount(): Promise<void>;
}

let nextSurface = 0;

export function openPluginUiMount(
  broker: Pick<PluginBroker, "request" | "stopped">,
  page: string,
  kind: PluginUiMountKind = "page"
): PluginUiMount {
  const channel = new MessageChannel();
  const surface = `${kind}:${page}#${++nextSurface}`;
  const mounted = broker
    .request(PLUGIN_UI_MOUNT_REQUEST, { surface, kind, page, port: channel.port2 }, [channel.port2])
    .then(() => undefined);
  mounted.catch(() => {});
  let closed = false;
  return {
    port: channel.port1,
    surface,
    mounted,
    unmount() {
      if (closed) return Promise.resolve();
      closed = true;
      const settled = broker.stopped
        ? Promise.resolve()
        : broker.request(PLUGIN_UI_UNMOUNT_REQUEST, { surface }).then(
            () => undefined,
            () => undefined
          );
      channel.port1.close();
      return settled;
    },
  };
}
