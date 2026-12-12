import { describe, test } from "vitest";
import { savePluginApproval } from "@/features/plugins/approvals";
import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import { createPluginLifecycle } from "@/features/plugins/lifecycle";
import type { PluginDirectoryAdapter } from "@/lib/platform/types";
import {
  fakePluginFrame,
  installMicrotaskMessageChannel,
  pluginFolder,
} from "@/test/support/plugin-fixtures";

installMicrotaskMessageChannel();

const folder = pluginFolder({}, { id: "bench", name: "Bench" });
savePluginApproval({
  pluginId: "bench",
  pinnedHash: await hashPluginDirectory(folder.files),
  granted: [],
  enabled: true,
  approvedVersion: "",
  approvedPermissions: { required: [], optional: [] },
  approvedFiles: {},
});

const directory: PluginDirectoryAdapter = {
  kind: "web",
  listFolders: async () => ["bench"],
  readFolder: async (name) => (name === "bench" ? folder : null),
};

const dataVersions = new Map<string, number>();

const lifecycle = createPluginLifecycle({
  directory,
  createFrame: () => fakePluginFrame(),
  scheduleIdle: (work) => work(),
  whenLaunchSettled: async () => undefined,
  dataVersions: {
    get: async (pluginId) => dataVersions.get(pluginId) ?? null,
    set: async (pluginId, version) => {
      dataVersions.set(pluginId, version);
    },
  },
});
await lifecycle.launch();

describe("plugin start", () => {
  test("host start: ready", async ({ bench }) => {
    await bench("host start: ready", async () => {
      await lifecycle.start("bench", "enable");
      lifecycle.stop("bench");
    }).run();
  });
});
