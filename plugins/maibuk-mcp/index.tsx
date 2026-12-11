import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { installRandomUuid } from "./crypto-shim";
import { PLUGIN_READY_MESSAGE, createPluginClient } from "@/plugin-sdk";
import { startMcp } from "./plugin";

installRandomUuid();

interface McpWorkerScope {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(message: unknown): void;
}

const worker = self as unknown as McpWorkerScope;

worker.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (port === undefined) return;
  startMcp(createPluginClient(port), servePluginUi);
  worker.postMessage({ kind: PLUGIN_READY_MESSAGE.kind });
});
