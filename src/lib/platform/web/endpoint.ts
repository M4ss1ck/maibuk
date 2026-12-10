import type { EndpointAdapter } from "@/lib/platform/types";

export const webPluginEndpoint: EndpointAdapter = {
  async sync() {
    return { state: "off" };
  },
  async respond() {},
  async chunk() {
    return false;
  },
  async end() {},
};
