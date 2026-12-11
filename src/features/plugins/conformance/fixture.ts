import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import type { PluginFolder, PluginFolderFile } from "@/features/plugins/types";

import { FIXTURE_HEALTHY_ID, FIXTURE_HOSTILE_ID } from "@/features/plugins/conformance/checks";

export { FIXTURE_HEALTHY_ID, FIXTURE_HOSTILE_ID };

const RAW_HOSTILE_FILES = import.meta.glob("../../../../e2e/.output/plugins/fixture-hostile/**/*", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

const RAW_HEALTHY_FILES = import.meta.glob("../../../../e2e/.output/plugins/fixture-healthy/**/*", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

function fixtureGlob(pluginId: string): Record<string, string> {
  return pluginId === FIXTURE_HEALTHY_ID ? RAW_HEALTHY_FILES : RAW_HOSTILE_FILES;
}

function toPluginFiles(glob: Record<string, string>, pluginId: string): PluginFolderFile[] {
  const marker = `/plugins/${pluginId}/`;
  const encoder = new TextEncoder();
  return Object.entries(glob).map(([key, source]) => {
    const normalized = key.replace(/\\/g, "/");
    const at = normalized.lastIndexOf(marker);
    if (at === -1) throw new Error(`Unexpected fixture path: ${key}`);
    return { path: normalized.slice(at + marker.length), bytes: encoder.encode(source) };
  });
}

export function loadFixtureFiles(pluginId: string): PluginFolderFile[] {
  return toPluginFiles(fixtureGlob(pluginId), pluginId);
}

export async function loadFixture(
  pluginId: string
): Promise<{ folder: PluginFolder; pinnedHash: string }> {
  const files = loadFixtureFiles(pluginId);
  if (files.length === 0) {
    throw new Error(
      `The ${pluginId} fixture is not built; build e2e fixtures before the conformance build`
    );
  }
  return {
    folder: { name: pluginId, files },
    pinnedHash: await hashPluginDirectory(files),
  };
}

export function loadFixtureHostile(): Promise<{ folder: PluginFolder; pinnedHash: string }> {
  return loadFixture(FIXTURE_HOSTILE_ID);
}

export function loadFixtureHealthy(): Promise<{ folder: PluginFolder; pinnedHash: string }> {
  return loadFixture(FIXTURE_HEALTHY_ID);
}
