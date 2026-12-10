import "@remote-dom/core/polyfill";
import "@remote-dom/react/polyfill";
import {
  countRemoteNode,
  enableRemoteElementCount,
  setRemoteElementLimitHandler,
} from "@/plugin-sdk/ui-node-budget";
import { PLUGIN_UI_NODE_LIMIT_MARKER } from "@/plugin-sdk/ui-node-limit";
import { PLUGIN_ERROR_MESSAGE } from "@/plugin-sdk/protocol";

enableRemoteElementCount();
const makeTextNode = document.createTextNode.bind(document);
document.createTextNode = (data: string) => {
  countRemoteNode();
  return makeTextNode(data);
};
setRemoteElementLimitHandler(() => {
  (self as unknown as { postMessage(data: unknown): void }).postMessage({
    kind: PLUGIN_ERROR_MESSAGE.kind,
    message: PLUGIN_UI_NODE_LIMIT_MARKER,
  });
});

export * from "@/plugin-sdk/ui-serve";

import { RemoteRootElement } from "@remote-dom/core/elements";
import type { RemoteConnection } from "@remote-dom/core";
import {
  servePluginUi as serveUi,
  type PluginUiAttach,
  type ServePluginUiOptions,
} from "@/plugin-sdk/ui-serve";
import type { PluginClient } from "@/plugin-sdk/index";

function remoteRoot(): PluginUiAttach {
  return (connection: RemoteConnection) => {
    if (customElements.get("remote-root") === undefined) {
      customElements.define("remote-root", RemoteRootElement);
    }
    const root = document.createElement("remote-root") as RemoteRootElement;
    root.connect(connection);
    return { container: root, flush: () => {}, detach: () => {} };
  };
}

export function servePluginUi(
  client: Pick<PluginClient, "onHostRequest">,
  options: Omit<ServePluginUiOptions, "attach">
): void {
  serveUi(client, { ...options, attach: remoteRoot() });
}
