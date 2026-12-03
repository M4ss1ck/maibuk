import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPrTitle } from "../../../../scripts/pr-title-check.mjs";

const ROOT = resolve(import.meta.dirname, "../../../..");
const PLUGINS = [
  { id: "maibuk-echoes", name: "Echoes" },
  { id: "maibuk-mcp", name: "MCP Server" },
  { id: "maibuk-reader", name: "Reader" },
  { id: "maibuk-maps", name: "Maps" },
  { id: "maibuk-clock", name: "Clock" },
];

function runCli(title: string) {
  try {
    execFileSync(process.execPath, [join(ROOT, "scripts/pr-title-check.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PR_TITLE: title },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stderr: "" };
  } catch (error) {
    const failure = error as { status: number; stderr: string };
    return { status: failure.status, stderr: failure.stderr };
  }
}

describe("checkPrTitle", () => {
  it.each([
    "feat(reader): x",
    "fix(maps, reader): x",
    "chore: x",
    "feat(plugins): sandbox x",
    "feat!: break the API",
    "docs(plugins): explain titles",
  ])("accepts %s", (title) => {
    expect(checkPrTitle(title, PLUGINS)).toBeNull();
  });

  it.each([
    "Reader: Collections (#946)",
    "FEAT(reader): x",
    "feat(reader) x",
    "feat: ",
  ])("rejects %s as not a Conventional Commit", (title) => {
    expect(checkPrTitle(title, PLUGINS)).toMatch(/Conventional Commit/);
  });

  it("rejects a plugins scope naming a Built-in Plugin by id or manifest name", () => {
    expect(checkPrTitle("feat(plugins): maibuk-mcp Note write", PLUGINS)).toContain('use "mcp"');
    expect(checkPrTitle("feat(plugins): Reader Collections", PLUGINS)).toContain('use "reader"');
    expect(checkPrTitle("fix(plugins, maps): Maps shelf", PLUGINS)).toContain('use "maps"');
  });

  it("leaves Built-in Plugin scopes and subjects without a Plugin name alone", () => {
    expect(checkPrTitle("feat(reader): Shelf", PLUGINS)).toBeNull();
    expect(checkPrTitle("feat(plugins): a sandbox fix", PLUGINS)).toBeNull();
    expect(checkPrTitle("feat(plugins): preaders and readers", PLUGINS)).toBeNull();
  });
});

describe("pr-title CLI", () => {
  it("reads PR_TITLE and exits zero for a valid title", () => {
    expect(runCli("feat(reader): x").status).toBe(0);
  });

  it("prints the reason and exits one for a plugins scope naming a Plugin", () => {
    const result = runCli("feat(plugins): maibuk-mcp Note write");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('use "mcp"');
  });
});

describe("pr-title workflow", () => {
  const workflow = readFileSync(join(ROOT, ".github/workflows/pr-title.yml"), "utf8");

  it("runs on every title-bearing pull_request event", () => {
    expect(workflow).toMatch(
      /^on:\n {2}pull_request:\n {4}types: \[opened, edited, synchronize, reopened\]$/m
    );
  });

  it("checks out and sets up Node from the pinned version", () => {
    expect(workflow).toContain("uses: actions/checkout@");
    expect(workflow).toContain("uses: actions/setup-node@");
    expect(workflow).toContain('node-version-file: ".node-version"');
  });

  it("passes the title through env, never into the shell", () => {
    const titleExpression = ["PR_TITLE: $", "{{ github.event.pull_request.title }}"].join("");
    expect(workflow).toContain(titleExpression);

    const runLines = workflow.split("\n").filter((line) => line.trimStart().startsWith("run:"));
    expect(runLines).toHaveLength(1);
    expect(runLines[0].trim()).toBe("run: node scripts/pr-title-check.mjs");
    expect(runLines.join("\n")).not.toContain("github.event.pull_request.title");
    expect(workflow.indexOf(titleExpression)).toBeLessThan(
      workflow.indexOf("run: node scripts/pr-title-check.mjs")
    );
  });
});
