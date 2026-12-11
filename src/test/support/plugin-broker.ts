import { createPluginBroker } from "@/features/plugins/broker";
import { createPluginHandlers } from "@/features/plugins/handlers";
import type { PluginManifest, PluginPermissionId } from "@/features/plugins/types";
import { createPluginClient, type PluginClient } from "@/plugin-sdk";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

export const LIBRARY_WRITE_MANIFEST: PluginManifest = {
  ...PLUGIN_MANIFEST,
  permissions: { required: ["library:read", "library:write"], optional: [] },
};

export interface ConnectedPlugin {
  client: PluginClient;
  close: () => void;
}

export function connectPluginBroker(options: {
  manifest: PluginManifest;
  declared: readonly PluginPermissionId[];
  granted: () => Iterable<PluginPermissionId>;
  isLibraryAvailable?: () => boolean;
  trackLibraryWork?: <T>(work: Promise<T>) => Promise<T>;
}): ConnectedPlugin {
  const channel = new MessageChannel();
  createPluginBroker({
    pluginId: options.manifest.id,
    port: channel.port1,
    declared: options.declared,
    granted: options.granted,
    isLibraryAvailable: options.isLibraryAvailable ?? (() => true),
    ...(options.trackLibraryWork === undefined
      ? {}
      : { trackLibraryWork: options.trackLibraryWork }),
    handlers: createPluginHandlers(options.manifest),
  });
  const client = createPluginClient(channel.port2);
  return {
    client,
    close() {
      channel.port1.close();
      channel.port2.close();
    },
  };
}

export function connectLibraryWritePlugin(options: {
  granted: readonly PluginPermissionId[];
  isLibraryAvailable?: () => boolean;
}): ConnectedPlugin {
  return connectPluginBroker({
    manifest: LIBRARY_WRITE_MANIFEST,
    declared: ["library:read", "library:write"],
    granted: () => options.granted,
    ...(options.isLibraryAvailable === undefined
      ? {}
      : { isLibraryAvailable: options.isLibraryAvailable }),
  });
}
