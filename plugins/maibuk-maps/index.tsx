import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { PLUGIN_READY_MESSAGE, createPluginClient } from "@/plugin-sdk";
import { startMaps } from "./runtime";

interface MapsWorkerScope {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(message: unknown): void;
}

const worker = self as unknown as MapsWorkerScope;

worker.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (port === undefined) return;
  startMaps(createPluginClient(port), servePluginUi);
  worker.postMessage({ kind: PLUGIN_READY_MESSAGE.kind });
});
