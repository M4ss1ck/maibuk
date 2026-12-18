import type { RemoteConnection } from "@remote-dom/core";
import { RemoteReceiver } from "@remote-dom/core/receivers";
import type { RemoteComponentRendererMap } from "@remote-dom/react/host";
import { release, retain } from "@quilted/threads";
import type { PluginFrameHost } from "@/components/plugins/PluginFrame";
import { createPluginUiComponents } from "@/features/plugins/remote-ui/components";
import {
  createValidatedConnection,
  type PluginUiViolation,
} from "@/features/plugins/remote-ui/validate";

export interface PluginRemoteUi {
  receiver: RemoteReceiver;
  connection: RemoteConnection;
  components: RemoteComponentRendererMap;
  readonly disposed: boolean;
  dispose(): void;
}

export function createPluginRemoteUi(options: {
  onViolation: (violation: PluginUiViolation) => void;
  frameHost?: PluginFrameHost;
  pluginId?: string;
  now?: () => number;
}): PluginRemoteUi {
  const receiver = new RemoteReceiver({ retain, release });
  let disposed = false;
  let report: (violation: PluginUiViolation) => void = options.onViolation;
  const connection = createValidatedConnection({
    receiver,
    onViolation: (violation) => {
      if (!disposed) report(violation);
    },
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  const components = createPluginUiComponents(options.frameHost, options.pluginId);
  return {
    receiver,
    connection,
    components,
    get disposed() {
      return disposed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      components.clear();
      report = () => {};
    },
  };
}
