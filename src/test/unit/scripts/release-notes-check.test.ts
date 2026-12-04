import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkChangelog,
  checkSection,
  loadContext,
  parseAvoidTerms,
  parseTermsFile,
} from "../../../../scripts/release-notes-check.mjs";

const ROOT = resolve(import.meta.dirname, "../../../..");
const CTX = { plugins: ["Clock", "Maps", "Reader"], banned: ["worker", "dashboard"] };

function rulesOf(
  text: string,
  rule: "prefix" | "order" | "length" | "banned",
  lang = "en",
  ctx = CTX
) {
  return checkSection(text, lang, ctx).filter((violation) => violation.rule === rule);
}

const GLOSSARY_FIXTURE = [
  "**Canvas**:",
  '_Avoid_: mind map, board, and "canvas" for the Cover Designer',
  "**Note**:",
  "_Avoid_: document, quick note",
  "**Other**:",
  '_Avoid_: version, app version, build, "account", (only in code), "two words, quoted", notes (those are Notes), and "Sin archivar" (reads as not Archived)',
].join("\n");

describe("parseTermsFile", () => {
  it("reads one term per line, lowercased, and ignores comments and blank lines", () => {
    expect(parseTermsFile("# heading\n\nFrame\n  Worker  \nE2E # inline\n")).toEqual([
      "frame",
      "worker",
      "e2e",
    ]);
  });

  it("seeds the rule 1 internal terms", () => {
    const terms = parseTermsFile(
      readFileSync(join(ROOT, "scripts/lib/release-notes-terms.txt"), "utf8")
    );

    expect(terms).toEqual(
      expect.arrayContaining([
        "frame",
        "worker",
        "sandbox",
        "webview",
        "renderer",
        "ime",
        "quickjs",
        "preact",
        "info dictionary",
        "page tree",
        "heartbeat",
        "jsdom",
        "e2e",
      ])
    );
  });
});

describe("parseAvoidTerms", () => {
  it("keeps unqualified entries of two or more words and drops every single word", () => {
    const terms = parseAvoidTerms(GLOSSARY_FIXTURE);

    expect(terms).toEqual(expect.arrayContaining(["mind map", "quick note", "app version"]));
    for (const dropped of [
      "board",
      "document",
      "version",
      "build",
      "account",
      "canvas",
      "canvas for the cover designer",
      "notes",
      "sin archivar",
      "two words",
      "only in code",
    ]) {
      expect(terms, dropped).not.toContain(dropped);
    }
  });

  // An _Avoid_ word is avoided for one concept, not everywhere: banning single
  // words banned plain English ("arrow keys", "cover grid", "how volume keys
  // work") that past Release Notes use correctly (#1032).
  it("bans no single plain word from the root glossary", () => {
    const terms = parseAvoidTerms(readFileSync(join(ROOT, "GLOSSARY.md"), "utf8"));

    expect(terms).toEqual(expect.arrayContaining(["context menu", "selection menu"]));
    expect(terms.filter((term) => !/\s/.test(term))).toEqual([]);
  });
});

describe("loadContext", () => {
  it("reads Built-in Plugin names in builtins.json order and the banned terms", () => {
    const ctx = loadContext(ROOT);

    expect(ctx.plugins).toEqual(["Echoes", "MCP Server", "Reader", "Maps", "Clock"]);
    expect(ctx.banned).toEqual(expect.arrayContaining(["worker", "context menu"]));
    for (const plain of ["arrow", "download", "grid", "notifications", "work", "document"]) {
      expect(ctx.banned, plain).not.toContain(plain);
    }
  });

  it("reads the glossary and manifests from the root it is given", () => {
    const root = mkdtempSync(join(tmpdir(), "release-notes-ctx-"));
    try {
      mkdirSync(join(root, "scripts/lib"), { recursive: true });
      mkdirSync(join(root, "plugins/maibuk-demo"), { recursive: true });
      writeFileSync(
        join(root, "plugins/builtins.json"),
        JSON.stringify({ plugins: ["maibuk-demo"] })
      );
      writeFileSync(
        join(root, "plugins/maibuk-demo/manifest.json"),
        JSON.stringify({ name: "Demo" })
      );
      writeFileSync(join(root, "GLOSSARY.md"), "**Demo**:\n_Avoid_: widget, gadget box\n");
      writeFileSync(join(root, "scripts/lib/release-notes-terms.txt"), "Frame\n");

      expect(loadContext(root)).toEqual({ plugins: ["Demo"], banned: ["frame", "gadget box"] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

// release.sh calls this from a terminal, whose stdin stays open with no data.
// Reading stdin there hung the release before any AI call.
describe("--banned", () => {
  it("prints the banned words without waiting on an open stdin", async () => {
    const child = spawn(process.execPath, [
      join(ROOT, "scripts/release-notes-check.mjs"),
      "--banned",
    ]);
    // stdin stays open on purpose: never child.stdin.end().
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    const code = await new Promise((done) => {
      const timer = setTimeout(() => {
        child.kill();
        done("timed out waiting on stdin");
        // time-budget: a stdin read never ends on its own; stop it under the 5s test timeout
      }, 3000);
      child.on("close", (exit) => {
        clearTimeout(timer);
        done(exit);
      });
    });

    expect(code).toBe(0);
    expect(out.split(", ")).toEqual(loadContext(ROOT).banned);
  });
});

describe("prefix rule", () => {
  it("accepts the English prefix and the Plugin API bullet", () => {
    const text =
      "### Added\n- Reader Plugin: Shelf rows show time left\n- Plugin API: Plugins can read files";

    expect(checkSection(text, "en", CTX)).toEqual([]);
  });

  it("flags a lowercase Plugin, an unknown name, and the other language's prefix", () => {
    const text = [
      "### Added",
      "- Reader plugin: Shelf rows",
      "- Unknown Plugin: Shelf rows",
      "- Plugin Reader: Shelf rows",
    ].join("\n");
    const violations = rulesOf(text, "prefix");

    expect(violations.map((violation) => violation.message)).toEqual([
      'use "Plugin" with a capital P',
      '"Unknown" is not a Built-in Plugin name',
      'use "<Name> Plugin: " in English',
    ]);
  });

  it("accepts Plugin <Name> and API de Plugin outside English", () => {
    const text =
      "### Added\n- Plugin Reader: La estantería muestra el tiempo\n- API de Plugin: Los Plugins pueden leer archivos";

    expect(checkSection(text, "es", CTX)).toEqual([]);
  });

  it("flags a lowercase plugin and the English prefix outside English", () => {
    const text = "### Added\n- plugin Reader: La estantería\n- Reader Plugin: La estantería";
    const violations = rulesOf(text, "prefix", "es");

    expect(violations.map((violation) => violation.message)).toEqual([
      'use "Plugin" with a capital P',
      'use "Plugin <Name>: " in this language',
    ]);
  });
});

describe("order rule", () => {
  it("accepts Maibuk bullets, then Plugin bullets by name, then the API bullet", () => {
    const text = [
      "### Fixed",
      "- A Maibuk change",
      "- Clock Plugin: a change",
      "- Maps Plugin: a change",
      "- Plugin API: a change",
    ].join("\n");

    expect(rulesOf(text, "order")).toEqual([]);
  });

  it("flags Maibuk bullets after Plugin bullets, unsorted Plugins, and an early API bullet", () => {
    expect(rulesOf("### Fixed\n- Reader Plugin: a\n- A Maibuk change", "order")[0].message).toMatch(
      /Maibuk bullets come before/
    );
    expect(rulesOf("### Fixed\n- Reader Plugin: a\n- Clock Plugin: b", "order")[0].message).toMatch(
      /alphabetical order/
    );
    expect(rulesOf("### Fixed\n- Plugin API: a\n- Reader Plugin: b", "order")[0].message).toMatch(
      /before the Plugin API bullet/
    );
  });

  it("starts the order again at each heading", () => {
    const text = "### Added\n- Reader Plugin: a\n\n### Fixed\n- Clock Plugin: b";

    expect(rulesOf(text, "order")).toEqual([]);
  });
});

describe("length rule", () => {
  it("accepts exactly 140 characters and flags 141 in English", () => {
    const atLimit = `### Changed\n- Reader Plugin: ${"a".repeat(125)}`;

    expect(rulesOf(atLimit, "length")).toEqual([]);
    const tooLong = `### Changed\n- Reader Plugin: ${"a".repeat(126)}`;

    expect(rulesOf(tooLong, "length")[0].message).toMatch(/141 characters; the limit is 140/);
  });

  it("does not apply the limit outside English", () => {
    const text = `### Changed\n- Plugin Reader: ${"a".repeat(200)}`;

    expect(rulesOf(text, "length", "es")).toEqual([]);
  });
});

describe("banned rule", () => {
  const ctx = loadContext(ROOT);

  it("flags an internal or glossary avoid word as a whole word, case-insensitively", () => {
    expect(rulesOf("### Fixed\n- The Worker restarts", "banned", "en", ctx)[0].message).toBe(
      'avoid the word "worker"'
    );
    expect(rulesOf("### Fixed\n- The Context Menu opens", "banned", "en", ctx)[0].message).toBe(
      'avoid the word "context menu"'
    );
    expect(rulesOf("### Fixed\n- Workers restarts", "banned", "en", ctx)).toEqual([]);
  });

  it("exempts text inside backticks and all languages but English", () => {
    expect(rulesOf("### Fixed\n- The `Worker` restarts", "banned", "en", ctx)).toEqual([]);
    expect(rulesOf("### Fixed\n- The Worker restarts", "banned", "es", ctx)).toEqual([]);
  });
});

describe("checkChangelog", () => {
  it("returns only failing Releases and stops at the Older releases line", () => {
    const text = [
      "# Changelog",
      "## [2.0.0] - 2026-01-01",
      "### Added",
      "- Reader Plugin: Fine",
      "## [1.0.0] - 2026-01-01",
      "### Fixed",
      "- Reader plugin: Bad",
      "> Older releases are listed elsewhere",
      "- Reader plugin: not part of a Release",
    ].join("\n");

    const result = checkChangelog(text, "en", CTX);

    expect(result).toHaveLength(1);
    expect(result[0].version).toBe("1.0.0");
    expect(result[0].violations.map((violation) => violation.rule)).toEqual(["prefix"]);
  });

  it("returns an empty array when every Release passes", () => {
    const text = "## [1.0.0]\n### Added\n- Reader Plugin: Fine";

    expect(checkChangelog(text, "en", CTX)).toEqual([]);
  });
});

describe("the 0.27.4 target section", () => {
  it("passes every rule in English", () => {
    const target = `### Added
- Reader Plugin: Shelf rows show each Document's file size and time left

### Changed
- Reader Plugin: a Document's menu shows its author, format, file size, progress, and time left
- Reader Plugin: large PDFs open faster

### Fixed
- Note and Chapter cards on a Canvas grow to show whole lines of their title and preview
- On launch, Maibuk opens straight to where you left off
- Reader Plugin: popovers and menus close when you press outside them
- Reader Plugin: on Android, the Tap Zone picker explains volume-key page turns
- Reader Plugin: the side panel button is named Contents, Bookmarks and Highlights
- Reader Plugin: Remove from Shelf names the Document's reading time
`;

    expect(checkSection(target, "en", loadContext(ROOT))).toEqual([]);
  });
});
