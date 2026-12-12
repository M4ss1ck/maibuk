import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../../..");
const adrDir = join(root, "docs/adr");

const MAX_ENTRY_WORDS = 120;

const FILE_EXTENSION = /\.(tsx?|mjs|cjs|jsx?|json|rs|css|html|md|toml|ya?ml|sh)$/;
const TEST_PATH = /^(e2e\/|src\/test\/)|\.(test|spec)\.[cm]?[jt]sx?$|\/__tests__\//;

type Entry = { file: string; title: string; body: string; governs: string[] };

function governedPaths(line: string): string[] {
  return [...line.matchAll(/`([^`]+)`/g)]
    .map((match) => match[1].trim().split(/[ #:(]/)[0])
    .filter((token) => token.includes("/") || FILE_EXTENSION.test(token));
}

function decisionEntries(file: string, text: string): Entry[] {
  const starts = [...text.matchAll(/^### /gm)].map((match) => match.index ?? 0);
  return starts.map((start, index) => {
    const block = text.slice(start, starts[index + 1] ?? text.length);
    const lines = block.split("\n");
    const governsLines = lines.filter((line) => line.startsWith("Governs:"));
    return {
      file,
      title: lines[0].slice(4).trim(),
      body: lines
        .slice(1)
        .filter((line) => !line.startsWith("Governs:"))
        .join(" "),
      governs: governsLines.flatMap(governedPaths),
    };
  });
}

function adrFiles(): string[] {
  return readdirSync(adrDir).filter((name) => /^\d{4}-.*\.md$/.test(name));
}

function allEntries(): Entry[] {
  return adrFiles()
    .filter((name) => name.endsWith("-decisions.md"))
    .flatMap((name) => decisionEntries(name, readFileSync(join(adrDir, name), "utf8")));
}

const label = (entry: Entry) => `${entry.file} › ${entry.title}`;

describe("ADR records", () => {
  it("gives every ADR its own number", () => {
    const seen = new Map<string, string[]>();
    for (const name of adrFiles()) {
      const number = name.slice(0, 4);
      seen.set(number, [...(seen.get(number) ?? []), name]);
    }
    expect([...seen.values()].filter((names) => names.length > 1)).toEqual([]);
  });

  it("names on every decision entry the files it governs", () => {
    expect(
      allEntries()
        .filter((entry) => entry.governs.length === 0)
        .map(label)
    ).toEqual([]);
  });

  it("governs only files that exist", () => {
    const missing = allEntries().flatMap((entry) =>
      entry.governs
        .filter((path) => !existsSync(join(root, path)))
        .map((path) => `${label(entry)}: ${path}`)
    );
    expect(missing).toEqual([]);
  });

  it("records no decision that governs only test code", () => {
    const testOnly = allEntries().filter((entry) =>
      entry.governs.every((path) => TEST_PATH.test(path))
    );
    expect(testOnly.filter((entry) => entry.governs.length > 0).map(label)).toEqual([]);
  });

  it(`keeps every decision entry within ${MAX_ENTRY_WORDS} words`, () => {
    const long = allEntries()
      .map((entry) => ({ entry, words: entry.body.split(/\s+/).filter(Boolean).length }))
      .filter(({ words }) => words > MAX_ENTRY_WORDS)
      .map(({ entry, words }) => `${label(entry)} (${words})`);
    expect(long).toEqual([]);
  });
});

describe("governedPaths", () => {
  it("keeps paths and root files and drops symbols", () => {
    expect(
      governedPaths(
        "Governs: `src/lib/db/compact.ts` (`compactLibrary`), `vite.config.ts`, `Shared.sink`, `src-tauri/src/lib.rs::init`"
      )
    ).toEqual(["src/lib/db/compact.ts", "vite.config.ts", "src-tauri/src/lib.rs"]);
  });
});

describe("decisionEntries", () => {
  it("splits entries at ### headings and reads each Governs line", () => {
    const text =
      "# Area decisions\n\nIntro.\n\n### First\n\nWhy one.\n\nGoverns: `a/b.ts`\n\n### Second\n\nWhy two.\n";
    const entries = decisionEntries("x.md", text);
    expect(
      entries.map(({ title, body, governs }) => ({ title, body: body.trim(), governs }))
    ).toEqual([
      { title: "First", body: "Why one.", governs: ["a/b.ts"] },
      { title: "Second", body: "Why two.", governs: [] },
    ]);
  });
});
