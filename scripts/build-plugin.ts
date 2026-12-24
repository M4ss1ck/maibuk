import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type Alias, build } from "vite";

const REPO_ROOT = resolve(import.meta.dirname, "..");

const PUBLISHED_BUNDLE = {
  external: [],
  experimental: { attachDebugInfo: "none" as const },
  output: { codeSplitting: false },
};

const skipDefaultWasmUrl = {
  name: "skip-default-wasm-url",
  enforce: "pre" as const,
  transform(code: string) {
    const next = code.replace(/new URL\((['"])[^'"]+\.wasm\1,\s*import\.meta\.url\)/g, "undefined");
    return next === code ? null : { code: next, map: null };
  },
};

function resolveEntry(sourceDir: string): string {
  for (const name of ["index.tsx", "index.ts"]) {
    const candidate = join(sourceDir, name);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`no entry (index.ts or index.tsx) in ${sourceDir}`);
}

export interface BuildPluginOptions {
  sourceDir: string;
  manifestPath: string;
  outDir: string;
  minify?: boolean;
  define?: Record<string, string>;
  alias?: Alias[];
}

interface BuildPluginFrameEntry {
  source: string;
  bundle: string;
}

interface BuildPluginManifest {
  id?: string;
  entry: string;
  frameEntry?: BuildPluginFrameEntry;
}

async function buildFrameEntry(options: {
  id: string | undefined;
  sourceDir: string;
  outDir: string;
  frameEntry: BuildPluginFrameEntry;
  minify: boolean;
  define: Record<string, string>;
  alias: Alias[] | undefined;
}): Promise<void> {
  const { id, sourceDir, outDir, frameEntry, minify, define, alias } = options;
  const source = join(sourceDir, frameEntry.source);
  if (!existsSync(source)) {
    throw new Error(
      `${id ?? sourceDir} declares frameEntry.source ${frameEntry.source}, but that file is missing`
    );
  }
  await build({
    configFile: false,
    logLevel: "warn",
    publicDir: false,
    plugins: [skipDefaultWasmUrl],
    define: { "process.env.NODE_ENV": JSON.stringify("production"), ...define },
    resolve: {
      alias: [{ find: "@", replacement: join(REPO_ROOT, "src") }, ...(alias ?? [])],
    },
    oxc: { jsx: { runtime: "automatic", importSource: "preact", development: false } },
    build: {
      outDir,
      emptyOutDir: false,
      minify,
      lib: {
        entry: source,
        formats: ["iife"],
        name: "MaibukFrame",
        fileName: () => frameEntry.bundle,
      },
      rolldownOptions: PUBLISHED_BUNDLE,
    },
  });
  const bundlePath = join(outDir, frameEntry.bundle);
  if (!existsSync(bundlePath)) {
    throw new Error(
      `built ${id ?? sourceDir} but ${frameEntry.bundle} is missing; the manifest frameEntry.bundle must match`
    );
  }
  const banner = `// Generated from ${frameEntry.source} by scripts/build-plugin.ts; do not edit.\n`;
  const bundled = readFileSync(bundlePath, "utf8");
  if (!bundled.startsWith(banner)) writeFileSync(bundlePath, banner + bundled);
}

export async function buildPlugin(options: BuildPluginOptions): Promise<void> {
  const { sourceDir, manifestPath, outDir, minify = true, define = {}, alias } = options;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as BuildPluginManifest;
  if (typeof manifest.entry !== "string" || manifest.entry === "") {
    throw new Error(`${manifestPath} declares no entry`);
  }
  await build({
    configFile: false,
    logLevel: "warn",
    publicDir: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production"), ...define },
    resolve: {
      alias: [{ find: "@", replacement: join(REPO_ROOT, "src") }, ...(alias ?? [])],
    },
    oxc: { jsx: { runtime: "automatic", development: false } },
    build: {
      outDir,
      emptyOutDir: true,
      minify,
      lib: {
        entry: resolveEntry(sourceDir),
        formats: ["es"],
        fileName: () => manifest.entry,
      },
      rolldownOptions: PUBLISHED_BUNDLE,
    },
  });
  if (!existsSync(join(outDir, manifest.entry))) {
    throw new Error(
      `built ${manifest.id ?? sourceDir} but ${manifest.entry} is missing; the manifest entry must match`
    );
  }
  await cp(manifestPath, join(outDir, "manifest.json"));
  for (const folder of ["assets", "locales"]) {
    const from = join(sourceDir, folder);
    if (existsSync(from)) await cp(from, join(outDir, folder), { recursive: true });
  }
  const frameEntry = manifest.frameEntry;
  if (frameEntry !== undefined) {
    if (
      typeof frameEntry?.source !== "string" ||
      frameEntry.source === "" ||
      typeof frameEntry.bundle !== "string" ||
      frameEntry.bundle === ""
    ) {
      throw new Error(`${manifestPath} declares an invalid frameEntry`);
    }
    await buildFrameEntry({
      id: manifest.id,
      sourceDir,
      outDir,
      frameEntry,
      minify,
      define,
      alias,
    });
  }
  const licenses = join(sourceDir, "LICENSES");
  if (existsSync(licenses)) await cp(licenses, join(outDir, "LICENSES"));
}

export interface BuildPluginFrameEntryOptions {
  sourceDir: string;
  manifestPath: string;
  outDir?: string;
  minify?: boolean;
}

export async function buildPluginFrameEntry(options: BuildPluginFrameEntryOptions): Promise<void> {
  const { sourceDir, manifestPath, outDir = sourceDir, minify = true } = options;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as BuildPluginManifest;
  const frameEntry = manifest.frameEntry;
  if (
    frameEntry === undefined ||
    typeof frameEntry.source !== "string" ||
    frameEntry.source === "" ||
    typeof frameEntry.bundle !== "string" ||
    frameEntry.bundle === ""
  ) {
    throw new Error(`${manifestPath} declares no valid frameEntry`);
  }
  await buildFrameEntry({
    id: manifest.id,
    sourceDir,
    outDir,
    frameEntry,
    minify,
    define: {},
    alias: undefined,
  });
}
