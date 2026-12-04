import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SANDBOX_DIR = join(process.cwd(), "src/lib/sandbox");

// The shared layer must not depend on the Plugin feature or its components:
// Plugin Frames and bootstrap use it, Canvas Widgets will too.
const FORBIDDEN_IMPORTS = [
  /from\s*["']@\/features\//,
  /from\s*["']@\/components\/plugins/,
  /import\s*["']@\/features\//,
  /import\s*["']@\/components\/plugins/,
];

function sandboxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sandboxFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("the shared sandbox boundary", () => {
  it("has no import from the Plugin feature or any other feature", () => {
    const files = sandboxFiles(SANDBOX_DIR);
    expect(files.sort()).toEqual([join(SANDBOX_DIR, "csp.ts"), join(SANDBOX_DIR, "document.ts")]);

    const violations = files.flatMap((path) => {
      const source = readFileSync(path, "utf8");
      return FORBIDDEN_IMPORTS.filter((pattern) => pattern.test(source)).map(
        (pattern) => `${path}: forbidden import ${String(pattern)}`
      );
    });
    expect(violations).toEqual([]);
  });
});
