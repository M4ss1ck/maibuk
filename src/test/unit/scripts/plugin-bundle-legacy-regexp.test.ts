import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PLUGIN_DIR = resolve(import.meta.dirname, "../../../../plugins/maibuk-maps");

const pluginRequire = createRequire(join(PLUGIN_DIR, "index.tsx"));

function jsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(path);
    return entry.name.endsWith(".js") ? [path] : [];
  });
}

const PARSER_DIR = dirname(pluginRequire.resolve("path-data-parser"));
const ROUGH_BIN_DIR = dirname(pluginRequire.resolve("roughjs/bin/generator.js"));

describe("the sources the maibuk-maps bundle is built from", () => {
  it("read no legacy RegExp statics", () => {
    const parser = readFileSync(join(PARSER_DIR, "parser.js"), "utf8");
    expect(parser).toContain("Path data ended short");
    const offenders = [...jsFiles(PARSER_DIR), ...jsFiles(ROUGH_BIN_DIR)].filter((file) =>
      readFileSync(file, "utf8").includes("RegExp.$")
    );
    expect(offenders).toEqual([]);
  });
});
