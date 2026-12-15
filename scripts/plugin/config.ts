import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { Alias, Plugin } from "vite";

export const SDK_PACKAGE = "@maibuk/plugin-sdk";

export const TEST_KIT_PACKAGE = "@maibuk/plugin-test-kit";

const SDK_SUBPATHS = [
  { name: "ui", file: "ui.tsx" },
  { name: "ui-serve", file: "ui-serve.tsx" },
  { name: "ui-table", file: "ui-table.ts" },
  { name: "worker-ui", file: "worker-ui.tsx" },
  { name: "protocol", file: "protocol.ts" },
  { name: "api.generated", file: "api.generated.ts" },
] as const;

const TEST_FALLBACK_PACKAGES = ["vitest", "@testing-library/", "react", "react-dom"] as const;

const PLUGIN_TYPES = ["node", "react", "react-dom"] as const;

const JEST_DOM_VITEST_TYPES = "node_modules/@testing-library/jest-dom/types/vitest.d.ts";

export function externalAliases(maibukRoot: string): Alias[] {
  const src = join(maibukRoot, "src");
  const modules = join(maibukRoot, "node_modules");
  return [
    ...SDK_SUBPATHS.map(({ name }) => ({
      find: `${SDK_PACKAGE}/${name}`,
      replacement: join(src, "plugin-sdk", name),
    })),
    { find: SDK_PACKAGE, replacement: join(src, "plugin-sdk", "index.ts") },
    { find: TEST_KIT_PACKAGE, replacement: join(src, "features", "plugins", "test-kit.ts") },
    { find: "@", replacement: src },
    { find: "react-dom", replacement: join(modules, "react-dom") },
    { find: "react", replacement: join(modules, "react") },
  ];
}

function isTestFallbackPackage(specifier: string): boolean {
  return TEST_FALLBACK_PACKAGES.some(
    (prefix) =>
      specifier === prefix ||
      (prefix.endsWith("/") ? specifier.startsWith(prefix) : specifier.startsWith(`${prefix}/`))
  );
}

export function testFallbackResolver(maibukRoot: string): Plugin {
  const requireFromMaibuk = createRequire(join(maibukRoot, "package.json"));
  return {
    name: "maibuk-plugin-test-fallback",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (importer === undefined || !isTestFallbackPackage(source)) return null;
      let resolved: unknown = null;
      try {
        resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      } catch {
        resolved = null;
      }
      if (resolved) return null;
      try {
        return { id: requireFromMaibuk.resolve(source) };
      } catch {
        return null;
      }
    },
  };
}

function toForwardSlashes(value: string): string {
  return value.replaceAll("\\", "/");
}

function pluginPaths(pluginRoot: string, maibukRoot: string): Record<string, string[]> {
  const src = join(maibukRoot, "src");
  const modules = join(maibukRoot, "node_modules");
  const types = join(modules, "@types");
  const paths: Record<string, string[]> = {};
  for (const { name, file } of SDK_SUBPATHS) {
    paths[`${SDK_PACKAGE}/${name}`] = [join(src, "plugin-sdk", file)];
  }
  paths[SDK_PACKAGE] = [join(src, "plugin-sdk", "index.ts")];
  paths[TEST_KIT_PACKAGE] = [join(src, "features", "plugins", "test-kit.ts")];
  paths["@/*"] = [join(src, "*")];
  paths.react = [join(types, "react")];
  paths["react-dom"] = [join(types, "react-dom")];
  paths["react/jsx-runtime"] = [join(types, "react", "jsx-runtime")];
  paths["react-dom/client"] = [join(types, "react-dom", "client")];
  paths.vitest = [join(modules, "vitest")];
  paths["@testing-library/*"] = [join(modules, "@testing-library", "*")];
  paths["*"] = [join(pluginRoot, "node_modules", "*")];
  for (const key of Object.keys(paths)) {
    paths[key] = paths[key].map((value) => toForwardSlashes(value));
  }
  return paths;
}

const MIRRORED_COMPILER_OPTIONS = {
  target: "ES2022",
  useDefineForClassFields: true,
  lib: ["ES2023", "DOM", "DOM.Iterable"],
  module: "ESNext",
  skipLibCheck: true,
  moduleResolution: "bundler",
  allowImportingTsExtensions: true,
  resolveJsonModule: true,
  isolatedModules: true,
  noEmit: true,
  jsx: "react-jsx",
  strict: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  noFallthroughCasesInSwitch: true,
} as const;

export function tsconfigForCheck(pluginRoot: string, maibukRoot: string): Record<string, unknown> {
  return {
    compilerOptions: {
      ...MIRRORED_COMPILER_OPTIONS,
      paths: pluginPaths(pluginRoot, maibukRoot),
    },
    include: [
      "../**/*.ts",
      "../**/*.tsx",
      toForwardSlashes(join(maibukRoot, "src", "**/*.d.ts")),
      toForwardSlashes(join(maibukRoot, JEST_DOM_VITEST_TYPES)),
    ],
  };
}

export function tsconfigPaths(pluginRoot: string, maibukRoot: string): Record<string, unknown> {
  return {
    compilerOptions: {
      paths: pluginPaths(pluginRoot, maibukRoot),
      types: [...PLUGIN_TYPES],
    },
    files: [toForwardSlashes(join(maibukRoot, JEST_DOM_VITEST_TYPES))],
  };
}

export interface GeneratedConfigs {
  checkConfigPath: string;
  pathsConfigPath: string;
}

export async function writeGeneratedConfigs(
  pluginRoot: string,
  maibukRoot: string
): Promise<GeneratedConfigs> {
  const dir = join(pluginRoot, ".maibuk");
  await mkdir(dir, { recursive: true });
  const checkConfigPath = join(dir, "tsconfig.check.json");
  const pathsConfigPath = join(dir, "tsconfig.paths.json");
  await writeFile(
    checkConfigPath,
    `${JSON.stringify(tsconfigForCheck(pluginRoot, maibukRoot), null, 2)}\n`
  );
  await writeFile(
    pathsConfigPath,
    `${JSON.stringify(tsconfigPaths(pluginRoot, maibukRoot), null, 2)}\n`
  );
  return { checkConfigPath, pathsConfigPath };
}
