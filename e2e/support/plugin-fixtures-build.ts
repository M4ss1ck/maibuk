import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildPlugin } from "../../scripts/build-plugin";
import { SELF_NAVIGATION_SETTLED } from "./frame";

export const REPO_ROOT = resolve(import.meta.dirname, "../..");
export const PLUGIN_SOURCES_DIR = resolve(REPO_ROOT, "e2e/fixtures/plugin-sources");
export const PLUGIN_BUILD_DIR = resolve(REPO_ROOT, "e2e/.output/plugins");

const REQUEST_LOG_ORIGIN_PLACEHOLDER = "__REQUEST_LOG_ORIGIN__";
const SELF_NAVIGATION_SETTLED_PLACEHOLDER = "__SELF_NAVIGATION_SETTLED__";

interface FixturePlugin {
  source: string;
  repoSource?: boolean;
  manifest: string;
  output: string;
  copyFolders?: readonly string[];
  manifestPatch?: Readonly<Record<string, unknown>>;
}

const FIXTURE_PLUGINS: readonly FixturePlugin[] = [
  { source: "remote-ui", manifest: "manifest.json", output: "remote-ui" },
  { source: "fixture-hostile", manifest: "manifest.json", output: "fixture-hostile" },
  { source: "fixture-healthy", manifest: "manifest.json", output: "fixture-healthy" },
  { source: "fixture-everything", manifest: "manifest.json", output: "fixture-everything" },
  {
    source: "fixture-everything",
    manifest: "manifest.on-demand.json",
    output: "fixture-everything-on-demand",
  },
  { source: "fixture-bench", manifest: "manifest.json", output: "fixture-bench" },
  { source: "fixture-endpoint", manifest: "manifest.json", output: "fixture-endpoint" },
  {
    source: "fixture-frame",
    manifest: "manifest.json",
    output: "fixture-frame",
    copyFolders: ["ui"],
  },
  { source: "fixture-stopped", manifest: "manifest.json", output: "fixture-stopped" },
  {
    source: "plugins/maibuk-echoes",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-echoes",
  },
  {
    source: "plugins/maibuk-reader",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-reader",
  },
  {
    source: "plugins/maibuk-maps",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-maps",
  },
  {
    source: "plugins/maibuk-clock",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-clock",
  },
  {
    source: "plugins/maibuk-spreadsheets",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-spreadsheets",
  },
  {
    source: "plugins/maibuk-mcp",
    repoSource: true,
    manifest: "manifest.json",
    output: "maibuk-mcp",
    manifestPatch: { platforms: ["desktop", "web"] },
  },
];

export const PLUGIN_FIXTURE_FOLDERS: readonly string[] = FIXTURE_PLUGINS.map(
  (fixture) => fixture.output
);

export async function buildPluginFixtures(requestLog: { origin: string }): Promise<void> {
  await mkdir(PLUGIN_BUILD_DIR, { recursive: true });
  await Promise.all(FIXTURE_PLUGINS.map((fixture) => buildFixturePlugin(fixture, requestLog)));
}

async function buildFixturePlugin(
  fixture: FixturePlugin,
  requestLog: { origin: string }
): Promise<void> {
  const sourceDir = fixture.repoSource
    ? resolve(REPO_ROOT, fixture.source)
    : resolve(PLUGIN_SOURCES_DIR, fixture.source);
  const outDir = resolve(PLUGIN_BUILD_DIR, fixture.output);
  await buildPlugin({
    sourceDir,
    manifestPath: resolve(sourceDir, fixture.manifest),
    outDir,
    minify: false,
    define:
      fixture.source === "fixture-hostile"
        ? { [REQUEST_LOG_ORIGIN_PLACEHOLDER]: JSON.stringify(requestLog.origin) }
        : undefined,
  });
  await copyFixtureFolders(fixture, sourceDir, outDir, requestLog.origin);

  if (fixture.manifestPatch !== undefined) {
    patchBuiltManifest(outDir, fixture.manifestPatch);
  }
}

function patchBuiltManifest(outDir: string, patch: Readonly<Record<string, unknown>>): void {
  const manifestPath = resolve(outDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  writeFileSync(manifestPath, `${JSON.stringify({ ...manifest, ...patch }, null, 2)}\n`);
}

async function copyFixtureFolders(
  fixture: FixturePlugin,
  sourceDir: string,
  outDir: string,
  origin: string
): Promise<void> {
  for (const folder of fixture.copyFolders ?? []) {
    const to = resolve(outDir, folder);
    await cp(resolve(sourceDir, folder), to, { recursive: true });
    substituteMarkers(to, {
      [REQUEST_LOG_ORIGIN_PLACEHOLDER]: origin,
      [SELF_NAVIGATION_SETTLED_PLACEHOLDER]: SELF_NAVIGATION_SETTLED,
    });
  }
}

function substituteMarkers(dir: string, markers: Readonly<Record<string, string>>): void {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const text = readFileSync(file, "utf8");
    let replaced = text;
    for (const [marker, value] of Object.entries(markers)) {
      replaced = replaced.split(marker).join(value);
    }
    if (replaced !== text) writeFileSync(file, replaced);
  }
}
