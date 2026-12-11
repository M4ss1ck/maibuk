import { createPluginClient } from "@/plugin-sdk";

export const start = (port: Parameters<typeof createPluginClient>[0]): void => {
  createPluginClient(port);
};
