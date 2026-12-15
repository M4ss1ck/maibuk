import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  externalAliases,
  testFallbackResolver,
  tsconfigForCheck,
  tsconfigPaths,
  writeGeneratedConfigs,
} from "../../../../../scripts/plugin/config";

const MAIBUK_ROOT = "/home/author/maibuk checkout";
const PLUGIN_ROOT = "/home/author/my plugin";
const WINDOWS_MAIBUK_ROOT = "C:\\Users\\test\\Maibuk";
const WINDOWS_PLUGIN_ROOT = "C:\\Users\\test\\my plugin";
const REAL_MAIBUK_ROOT = resolve(import.meta.dirname, "../../../../..");

const roots: string[] = [];

function tempDir(prefix = "maibuk plugin config "): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function aliasMap(maibukRoot: string): Map<string | RegExp, string> {
  return new Map(
    externalAliases(maibukRoot).map((entry) => [entry.find, entry.replacement] as const)
  );
}

function generatedPathStrings(config: {
  compilerOptions: { paths: Record<string, string[]> };
  include?: string[];
  files?: string[];
}): string[] {
  return [
    ...(config.include ?? []),
    ...(config.files ?? []),
    ...Object.values(config.compilerOptions.paths).flat(),
  ];
}

function joinedPathWithForwardSlashes(...parts: string[]): string {
  return join(...parts).replaceAll("\\", "/");
}

describe("externalAliases()", () => {
  it("maps the SDK entry and each public subpath to the checkout", () => {
    const aliases = aliasMap(MAIBUK_ROOT);

    expect(aliases.get("@maibuk/plugin-sdk")).toBe(join(MAIBUK_ROOT, "src/plugin-sdk/index.ts"));
    for (const name of ["ui", "ui-serve", "ui-table", "worker-ui", "protocol", "api.generated"]) {
      expect(aliases.get(`@maibuk/plugin-sdk/${name}`)).toBe(
        join(MAIBUK_ROOT, "src/plugin-sdk", name)
      );
    }
  });

  it("maps the test kit, the internal @ alias, and React to Maibuk's copy", () => {
    const aliases = aliasMap(MAIBUK_ROOT);

    expect(aliases.get("@maibuk/plugin-test-kit")).toBe(
      join(MAIBUK_ROOT, "src/features/plugins/test-kit.ts")
    );
    expect(aliases.get("@")).toBe(join(MAIBUK_ROOT, "src"));
    expect(aliases.get("react")).toBe(join(MAIBUK_ROOT, "node_modules/react"));
    expect(aliases.get("react-dom")).toBe(join(MAIBUK_ROOT, "node_modules/react-dom"));
  });

  it("lists a subpath alias before the SDK entry so the first match wins", () => {
    const finds = externalAliases(MAIBUK_ROOT).map((entry) => entry.find);

    expect(finds.indexOf("@maibuk/plugin-sdk/ui")).toBeLessThan(
      finds.indexOf("@maibuk/plugin-sdk")
    );
  });

  it("keeps a root path with spaces intact", () => {
    for (const entry of externalAliases(MAIBUK_ROOT)) {
      expect(entry.replacement).toContain("maibuk checkout");
      expect(entry.replacement).not.toContain("\\ ");
    }
  });
});

describe("testFallbackResolver()", () => {
  it("is a pre plugin named for the checkout fallback", () => {
    const plugin = testFallbackResolver(REAL_MAIBUK_ROOT);

    expect(plugin.name).toBe("maibuk-plugin-test-fallback");
    expect(plugin.enforce).toBe("pre");
    expect(typeof plugin.resolveId).toBe("function");
  });

  it("resolves an allowlisted bare specifier from the checkout when nothing else does", async () => {
    const root = tempDir();
    const plugin = testFallbackResolver(REAL_MAIBUK_ROOT);
    const resolveId = plugin.resolveId as unknown as (
      this: { resolve: () => Promise<null> },
      source: string,
      importer: string,
      options: Record<string, unknown>
    ) => Promise<{ id: string } | null>;
    const context = { resolve: async () => null };

    const vitest = await resolveId.call(context, "vitest", join(root, "index.test.ts"), {});
    expect(vitest?.id).toContain("vitest");

    expect(await resolveId.call(context, "./helper", join(root, "index.test.ts"), {})).toBeNull();
  });
});

describe("tsconfigForCheck()", () => {
  it("mirrors Maibuk's compiler options with absolute paths (TypeScript 7 removed baseUrl) so a Plugin typecheck does not reject host code reached through the SDK (#915 ES2023 lib)", () => {
    const config = tsconfigForCheck(PLUGIN_ROOT, MAIBUK_ROOT) as {
      compilerOptions: Record<string, unknown>;
      include: string[];
    };
    const { compilerOptions } = config;

    const hostConfig = readFileSync("tsconfig.json", "utf8");
    expect(hostConfig).toContain(`"target": "${compilerOptions.target}"`);
    expect(hostConfig).toContain(
      `"lib": ${JSON.stringify(compilerOptions.lib).replaceAll(",", ", ")}`
    );
    expect(compilerOptions.strict).toBe(true);
    expect(compilerOptions.noEmit).toBe(true);
    expect(compilerOptions).not.toHaveProperty("baseUrl");
    expect(config.include).toEqual([
      "../**/*.ts",
      "../**/*.tsx",
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/**/*.d.ts"),
      joinedPathWithForwardSlashes(
        MAIBUK_ROOT,
        "node_modules/@testing-library/jest-dom/types/vitest.d.ts"
      ),
    ]);
  });

  it("maps the public entries, React's declarations, and a Plugin-only `*` fallback", () => {
    const paths = (
      tsconfigForCheck(PLUGIN_ROOT, MAIBUK_ROOT) as {
        compilerOptions: { paths: Record<string, string[]> };
      }
    ).compilerOptions.paths;

    expect(paths["@maibuk/plugin-sdk"]).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/plugin-sdk/index.ts"),
    ]);
    expect(paths["@maibuk/plugin-sdk/ui"]).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/plugin-sdk/ui.tsx"),
    ]);
    expect(paths["@maibuk/plugin-test-kit"]).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/features/plugins/test-kit.ts"),
    ]);
    expect(paths["@/*"]).toEqual([joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/*")]);
    expect(paths.react).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "node_modules/@types/react"),
    ]);
    expect(paths["react/jsx-runtime"]).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "node_modules/@types/react/jsx-runtime"),
    ]);
    expect(paths["*"]).toEqual([joinedPathWithForwardSlashes(PLUGIN_ROOT, "node_modules/*")]);
  });

  it("emits forward slashes in include and paths for Windows-style roots with a space in the plugin root", () => {
    const config = tsconfigForCheck(WINDOWS_PLUGIN_ROOT, WINDOWS_MAIBUK_ROOT) as {
      compilerOptions: { paths: Record<string, string[]> };
      include: string[];
    };

    for (const value of generatedPathStrings(config)) {
      expect(value).not.toContain("\\");
    }
    expect(config.include).toContain("C:/Users/test/Maibuk/src/**/*.d.ts");
    expect(config.include).toContain(
      "C:/Users/test/Maibuk/node_modules/@testing-library/jest-dom/types/vitest.d.ts"
    );
    expect(config.compilerOptions.paths["*"]).toEqual(["C:/Users/test/my plugin/node_modules/*"]);
    expect(config.compilerOptions.paths["@maibuk/plugin-sdk"]).toEqual([
      "C:/Users/test/Maibuk/src/plugin-sdk/index.ts",
    ]);
  });
});

describe("tsconfigPaths()", () => {
  it("holds paths, types, and the jest-dom Vitest matcher declarations for the editor", () => {
    const config = tsconfigPaths(PLUGIN_ROOT, MAIBUK_ROOT) as {
      compilerOptions: Record<string, unknown>;
      files: string[];
    };

    expect(Object.keys(config)).toEqual(["compilerOptions", "files"]);
    expect(Object.keys(config.compilerOptions)).toEqual(["paths", "types"]);
    expect(config.compilerOptions.types).toEqual(["node", "react", "react-dom"]);
    expect((config.compilerOptions.paths as Record<string, string[]>)["@/*"]).toEqual([
      joinedPathWithForwardSlashes(MAIBUK_ROOT, "src/*"),
    ]);
    expect(config.files).toEqual([
      joinedPathWithForwardSlashes(
        MAIBUK_ROOT,
        "node_modules/@testing-library/jest-dom/types/vitest.d.ts"
      ),
    ]);
  });

  it("emits forward slashes in files and paths for Windows-style roots with a space in the plugin root", () => {
    const config = tsconfigPaths(WINDOWS_PLUGIN_ROOT, WINDOWS_MAIBUK_ROOT) as {
      compilerOptions: { paths: Record<string, string[]> };
      files: string[];
    };

    for (const value of generatedPathStrings(config)) {
      expect(value).not.toContain("\\");
    }
    expect(config.files).toEqual([
      "C:/Users/test/Maibuk/node_modules/@testing-library/jest-dom/types/vitest.d.ts",
    ]);
    expect(config.compilerOptions.paths["*"]).toEqual(["C:/Users/test/my plugin/node_modules/*"]);
    expect(config.compilerOptions.paths["@/*"]).toEqual(["C:/Users/test/Maibuk/src/*"]);
  });
});

describe("writeGeneratedConfigs()", () => {
  it("writes both configs into <plugin>/.maibuk/ with spaces intact", async () => {
    const pluginRoot = join(tempDir(), "my plugin");
    mkdirSync(pluginRoot, { recursive: true });

    const { checkConfigPath, pathsConfigPath } = await writeGeneratedConfigs(
      pluginRoot,
      MAIBUK_ROOT
    );

    expect(checkConfigPath).toBe(join(pluginRoot, ".maibuk/tsconfig.check.json"));
    expect(pathsConfigPath).toBe(join(pluginRoot, ".maibuk/tsconfig.paths.json"));
    expect(JSON.parse(readFileSync(checkConfigPath, "utf8"))).toEqual(
      tsconfigForCheck(pluginRoot, MAIBUK_ROOT)
    );
    expect(JSON.parse(readFileSync(pathsConfigPath, "utf8"))).toEqual(
      tsconfigPaths(pluginRoot, MAIBUK_ROOT)
    );
  });
});
