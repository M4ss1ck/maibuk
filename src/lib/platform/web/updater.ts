import type { UpdaterAdapter } from "@/lib/platform/types";

export const webUpdater: UpdaterAdapter = {
  async bundleType() {
    return "unknown";
  },
  async check() {
    return null;
  },
  async downloadAndInstall() {},
  async download() {},
  async install() {},
  async close() {},
};
