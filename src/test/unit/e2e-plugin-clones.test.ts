import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { seedFoldersFor } from "../../../e2e/plugins-bench/webkitgtk";
import {
  clonePluginId,
  clonePluginManifest,
  clonePluginSeeds,
  clonePluginVariants,
  pluginFolderFiles,
} from "../../../e2e/support/storage";

const SOURCE_MANIFEST = readFileSync(
  join(process.cwd(), "e2e/fixtures/plugin-sources/fixture-everything/manifest.json"),
  "utf8"
);

const tempDirs: string[] = [];

function writePluginDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "maibuk-plugin-clone-"));
  tempDirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("clonePluginId", () => {
  it("names each copy <from>-clone-NN, zero-padded to two digits, growing past 99", () => {
    expect(clonePluginId("fixture-everything-on-demand", 1)).toBe(
      "fixture-everything-on-demand-clone-01"
    );
    expect(clonePluginId("fixture-bench", 20)).toBe("fixture-bench-clone-20");
    expect(clonePluginId("fixture-bench", 100)).toBe("fixture-bench-clone-100");
  });
});

describe("clonePluginManifest", () => {
  const id = "fixture-everything-clone-03";
  const name = "Fixture Everything Clone 3";
  const clone = JSON.parse(clonePluginManifest(SOURCE_MANIFEST, id, name)) as {
    id: string;
    name: string;
    contributes?: { commands?: Record<string, unknown>[]; pages?: unknown };
  };
  const source = JSON.parse(SOURCE_MANIFEST) as {
    contributes?: { commands?: Record<string, unknown>[]; pages?: unknown };
  };

  it("rewrites only the id and the name", () => {
    expect(clone.id).toBe(id);
    expect(clone.name).toBe(name);
    expect(clone.contributes?.pages).toEqual(source.contributes?.pages);
  });

  it("drops every Command's default and web Shortcuts so clones never collide", () => {
    const sourceCommands = source.contributes?.commands ?? [];
    expect(sourceCommands.some((command) => command.defaults !== undefined)).toBe(true);
    const commands = clone.contributes?.commands ?? [];
    expect(commands.length).toBe(sourceCommands.length);
    for (const command of commands) {
      expect(command.defaults).toBeUndefined();
      expect(command.web).toBeUndefined();
    }
  });

  it("stays a manifest the real validator accepts", () => {
    const result = parsePluginManifest(clonePluginManifest(SOURCE_MANIFEST, id, name));
    if (!result.ok) throw new Error(JSON.stringify(result.problems, null, 2));
    expect(result.manifest.id).toBe(id);
    expect(result.manifest.name).toBe(name);
  });
});

describe("clonePluginVariants", () => {
  it("yields one clone per index with the shared id, manifest, and seeded folder files", () => {
    const dir = writePluginDir({
      "manifest.json": SOURCE_MANIFEST,
      "index.js": "export const a = 1;",
      "assets/icon.svg": "<svg/>",
    });
    const sourceName = (JSON.parse(SOURCE_MANIFEST) as { name: string }).name;

    const clones = clonePluginVariants("fixture-everything", 3, dir);

    expect(clones.map((clone) => clone.id)).toEqual([
      "fixture-everything-clone-01",
      "fixture-everything-clone-02",
      "fixture-everything-clone-03",
    ]);
    for (const [offset, clone] of clones.entries()) {
      const manifest = JSON.parse(clone.manifest) as { id: string; name: string };
      expect(manifest.id).toBe(clone.id);
      expect(manifest.name).toBe(`${sourceName} Clone ${offset + 1}`);
      const files = new Map(clone.files.map((file) => [file.path, file.bytes]));
      expect([...files.keys()].sort()).toEqual(["assets/icon.svg", "index.js", "manifest.json"]);
      expect(new TextDecoder().decode(files.get("index.js"))).toBe("export const a = 1;");
      const seeded = JSON.parse(new TextDecoder().decode(files.get("manifest.json"))) as {
        id: string;
        platforms?: string[];
      };
      expect(seeded.id).toBe(clone.id);
      expect(seeded.platforms).toEqual(["web", "desktop"]);
    }
  });

  it("gives every clone its own file objects", () => {
    const dir = writePluginDir({ "manifest.json": SOURCE_MANIFEST, "index.js": "x" });
    const [first, second] = clonePluginVariants("fixture-everything", 2, dir);
    expect(first.files).not.toBe(second.files);
    expect(first.files.find((file) => file.path === "index.js")).not.toBe(
      second.files.find((file) => file.path === "index.js")
    );
  });

  it("yields nothing for no clones", () => {
    const dir = writePluginDir({ "manifest.json": SOURCE_MANIFEST });
    expect(clonePluginVariants("fixture-everything", 0, dir)).toEqual([]);
  });

  it("throws when the fixture has no built manifest", () => {
    expect(() =>
      clonePluginVariants("fixture-everything", 1, join(tmpdir(), "maibuk-missing-clone"))
    ).toThrow(/has no built manifest/);
  });
});

describe("pluginFolderFiles", () => {
  it("reads the built directory and adds the desktop platform to the manifest", () => {
    const dir = writePluginDir({ "manifest.json": SOURCE_MANIFEST, "index.js": "x" });
    const files = pluginFolderFiles(dir);
    expect(files.map((file) => file.path).sort()).toEqual(["index.js", "manifest.json"]);
    const manifest = JSON.parse(
      new TextDecoder().decode(files.find((file) => file.path === "manifest.json")?.bytes)
    ) as { platforms?: string[] };
    expect(manifest.platforms).toEqual(["web", "desktop"]);
  });

  it("throws when the fixture directory is missing", () => {
    expect(() => pluginFolderFiles(join(tmpdir(), "maibuk-missing-folder"))).toThrow(/is missing/);
  });

  it("names the fixture directory when its manifest is missing", () => {
    const dir = writePluginDir({ "index.js": "x" });
    expect(() => pluginFolderFiles(dir)).toThrow(new RegExp(`${dir}.*no manifest\\.json`));
  });
});

describe("clonePluginSeeds", () => {
  it("uses the shared clone ids and leaves the web manifest without the desktop platform", () => {
    const seeds = [...clonePluginSeeds("tracer", 2)];
    expect(seeds.map((seed) => seed.name)).toEqual(["tracer-clone-01", "tracer-clone-02"]);
    for (const seed of seeds) {
      const manifest = JSON.parse(seed.files?.["manifest.json"] ?? "") as {
        id: string;
        platforms?: string[];
      };
      expect(manifest.id).toBe(seed.name);
      expect(manifest.platforms).toEqual(["web"]);
    }
  });

  it("renames the name in each clone's locale files", () => {
    const dir = writePluginDir({
      "manifest.json": SOURCE_MANIFEST,
      "locales/en.json": JSON.stringify({ name: "Fixture Everything" }),
    });
    const seeds = [...clonePluginSeeds("fixture-everything", 2, dir)];
    expect(
      seeds.map(
        (seed) => (JSON.parse(seed.files?.["locales/en.json"] ?? "") as { name: string }).name
      )
    ).toEqual(["Fixture Everything Clone 1", "Fixture Everything Clone 2"]);
  });
});

describe("seedFoldersFor", () => {
  function writeBuiltPlugins(root: string, ids: string[]): void {
    for (const id of ids) {
      const dir = join(root, "e2e/.output/plugins", id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "manifest.json"), SOURCE_MANIFEST);
    }
  }

  it("seeds one folder per clone using the shared clone ids", async () => {
    const root = mkdtempSync(join(tmpdir(), "maibuk-seed-folders-"));
    tempDirs.push(root);
    writeBuiltPlugins(root, ["fixture-everything-on-demand"]);

    const folders = await seedFoldersFor(root, { kind: "launch", config: "installed20" });

    expect(folders).toHaveLength(20);
    expect(folders.map((folder) => folder.id)).toEqual(
      Array.from({ length: 20 }, (_, index) =>
        clonePluginId("fixture-everything-on-demand", index + 1)
      )
    );
  });

  it("seeds a plain folder with the desktop platform added", async () => {
    const root = mkdtempSync(join(tmpdir(), "maibuk-seed-folders-"));
    tempDirs.push(root);
    writeBuiltPlugins(root, ["fixture-bench"]);

    const [folder] = await seedFoldersFor(root, { kind: "startToReady", id: "fixture-bench" });

    expect(folder.id).toBe("fixture-bench");
    const manifest = JSON.parse(
      new TextDecoder().decode(folder.files.find((file) => file.path === "manifest.json")?.bytes)
    ) as { platforms?: string[] };
    expect(manifest.platforms).toEqual(["web", "desktop"]);
  });
});
