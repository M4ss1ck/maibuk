import { createPluginClient } from "@/plugin-sdk";

addEventListener("message", (event) => {
  const port = (event as MessageEvent).ports[0];
  if (port) createPluginClient(port as unknown as Parameters<typeof createPluginClient>[0]);
});
