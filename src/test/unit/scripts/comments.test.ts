import { describe, expect, it } from "vitest";
import {
  classificationProblems,
  countComments,
  excludedPatterns,
  findComments,
  isCheckedFile,
  isGenerated,
  isMarker,
  linesShed,
  ratchetProblems,
  stripComments,
  tightenedBaseline,
} from "../../../../scripts/comments.mjs";

const texts = (source: string, file: string) =>
  findComments(source, file).map((comment) => comment.text);

describe("isMarker()", () => {
  it("keeps the directives tools read", () => {
    for (const body of [
      " biome-ignore lint/style/noParameterAssign: reason",
      " biome-ignore-all lint: generated",
      " @ts-expect-error the DOM lib lacks it",
      '/ <reference types="vite/client" />',
      "* @vitest-environment jsdom ",
      "#__PURE__",
      "@__PURE__",
      " @vite-ignore ",
      "* @jsxImportSource preact ",
      " SAFETY: the pointer is valid for the call",
      " deprecated-api: the only Safari IME signal",
      " command-exempt: a drag handle, not an action",
      " time-budget: the WASM model loads for 20 s",
    ]) {
      expect(isMarker(body), body).toBe(true);
    }
  });

  it("reads a directive on the continuation line of a multi-line JSDoc block", () => {
    for (const body of [
      "*\n * @ts-expect-error the DOM lib lacks it\n ",
      "*\n * @vitest-environment jsdom\n ",
      "*\n * @jsxImportSource preact\n ",
    ]) {
      expect(isMarker(body), body).toBe(true);
    }
  });

  it("treats prose, dead ESLint directives, and lookalikes as comments", () => {
    for (const body of [
      " Saves the Chapter",
      " eslint-disable-next-line @typescript-eslint/no-explicit-any",
      "* Uses biome-ignore elsewhere ",
      " see deprecated-api: below",
      " biome-ignored this rule once",
      " @jsxfoo",
    ]) {
      expect(isMarker(body), body).toBe(false);
    }
  });
});

describe("findComments() in TypeScript", () => {
  it("skips comment lookalikes in strings, templates, regexes, and URLs", () => {
    const source = [
      'const a = "// not a comment";',
      "const b = `/* nor $" + "{a} this */`;",
      "const c = /\\/\\/ no/;",
      'const d = "https://example.com";',
      "const e = 1; // real",
    ].join("\n");
    expect(texts(source, "a.ts")).toEqual(["// real"]);
  });

  it("gives each comment a file:line:column id and flags markers", () => {
    const source = "const a = 1;\n  // first\n// biome-ignore lint: x\nconst b = 2;\n";
    const comments = findComments(source, "src/a.ts");
    expect(comments.map((c) => [c.id, c.marker])).toEqual([
      ["src/a.ts:2:3", false],
      ["src/a.ts:3:1", true],
    ]);
  });

  it("reads JSX comments in .tsx files", () => {
    const source = "export const A = () => (\n  <div>\n    {/* hi */}\n  </div>\n);\n";
    expect(texts(source, "a.tsx")).toEqual(["/* hi */"]);
  });

  it("names the file when it cannot parse", () => {
    expect(() => findComments("f(a b);\n", "src/broken.ts")).toThrow(/^src\/broken\.ts: /);
  });

  it("counts only comments that are not markers", () => {
    expect(countComments("// a\n// @ts-expect-error x\nconst a = 1; /* b */\n", "a.ts")).toBe(2);
  });
});

describe("SAFETY markers", () => {
  it("keeps SAFETY comments only in Rust files", () => {
    const source = "// SAFETY: the pointer is valid\nconst a = 1;\n";
    expect(findComments(source, "a.ts")[0].marker).toBe(false);
    expect(findComments(source, "a.rs")[0].marker).toBe(true);
  });
});

describe("findComments() in Rust", () => {
  it("skips strings, raw strings, chars, and lifetimes", () => {
    const source = [
      'let a = "// no";',
      'let b = r#"/* no */"#;',
      "let c = '/';",
      "let d = '\\'';",
      "fn e<'a>(x: &'a str) -> &'a str { x } // yes",
      "/* outer /* nested */ still */",
      "/// doc",
      "//! inner doc",
    ].join("\n");
    expect(texts(source, "src-tauri/src/a.rs")).toEqual([
      "// yes",
      "/* outer /* nested */ still */",
      "/// doc",
      "//! inner doc",
    ]);
  });
});

describe("findComments() in CSS", () => {
  it("reads block comments and skips strings and protocol-relative URLs", () => {
    const source = '/* a */\n.x { background: url(//cdn/x.png); content: "/* no */"; }\n';
    expect(texts(source, "a.css")).toEqual(["/* a */"]);
  });
});

describe("stripComments()", () => {
  it("drops whole-line comments with their line and keeps markers", () => {
    const source = "// gone\nconst a = 1;\n// @ts-expect-error kept\nconst b: number = '';\n";
    expect(stripComments(source, "a.ts")).toBe(
      "const a = 1;\n// @ts-expect-error kept\nconst b: number = '';\n"
    );
  });

  it("drops a trailing comment and the space before it", () => {
    expect(stripComments("const a = 1; // why\nconst b = 2;\n", "a.ts")).toBe(
      "const a = 1;\nconst b = 2;\n"
    );
  });

  it("drops a leading inline block comment and the space after it", () => {
    expect(stripComments("/** @type {number} */ const a = 1;\n", "a.js")).toBe("const a = 1;\n");
  });

  it("replaces a mid-line block comment with a space, or a newline when it spans lines", () => {
    expect(stripComments("f(a, /* b */ c);\n", "a.ts")).toBe("f(a, c);\n");
    expect(stripComments("typeof/* b */x;\n", "a.ts")).toBe("typeof x;\n");
    expect(stripComments("return a /* x\n y */ + b;\n", "a.ts")).toBe("return a\n+ b;\n");
  });

  it("removes a JSX comment with its braces", () => {
    const source =
      "const A = () => (\n  <div>\n    {/* hi */}\n    <b>{/* x */}</b>\n  </div>\n);\n";
    expect(stripComments(source, "a.tsx")).toBe(
      "const A = () => (\n  <div>\n    <b></b>\n  </div>\n);\n"
    );
  });

  it("keeps the braces of an empty block that only held a comment", () => {
    expect(stripComments("try { f(); } catch { /* offline */ }\n", "a.ts")).toBe(
      "try { f(); } catch { }\n"
    );
    expect(stripComments("const noop = () => {\n  // nothing\n};\n", "a.ts")).toBe(
      "const noop = () => {\n};\n"
    );
  });

  it("folds the blank line a removed run leaves between two blank lines", () => {
    const source = "a();\n\n// one\n// two\n\nb();\n";
    expect(stripComments(source, "a.ts")).toBe("a();\n\nb();\n");
  });

  it("drops a file header and the blank line under it, keeping a shebang", () => {
    expect(stripComments("/**\n * Header.\n */\n\nimport x from 'x';\n", "a.ts")).toBe(
      "import x from 'x';\n"
    );
    expect(stripComments("#!/usr/bin/env node\n// header\n\nrun();\n", "a.mjs")).toBe(
      "#!/usr/bin/env node\nrun();\n"
    );
  });

  it("leaves blank lines inside template literals alone", () => {
    const source = "// x\nconst t = `a\n\n\n\nb`;\n";
    expect(stripComments(source, "a.ts")).toBe("const t = `a\n\n\n\nb`;\n");
  });

  it("deletes only the comments the predicate picks", () => {
    const source = "// keep\n// drop\nconst a = 1;\n";
    const out = stripComments(source, "a.ts", (c) => c.text === "// drop");
    expect(out).toBe("// keep\nconst a = 1;\n");
  });

  it("returns the source unchanged when nothing is removed", () => {
    const source = "const a = 1;\n";
    expect(stripComments(source, "a.ts")).toBe(source);
  });

  it("strips Rust and CSS comments", () => {
    expect(stripComments("/// doc\nfn a() {} // tail\n", "a.rs")).toBe("fn a() {}\n");
    expect(stripComments("/* a */\n.x { color: red; /* b */ }\n", "a.css")).toBe(
      ".x { color: red; }\n"
    );
  });
});

describe("linesShed()", () => {
  it("counts the lines a rewrite removed", () => {
    expect(linesShed("a\nb\nc\n", "a\n")).toBe(2);
  });
});

describe("excludedPatterns() and isCheckedFile()", () => {
  const excluded = excludedPatterns({
    files: {
      includes: ["**", "!!**/dist", "!src/api.generated.ts", "!!plugins/*/vendor"],
    },
  });

  it("checks the code files Biome checks", () => {
    for (const file of ["src/a.ts", "src/b.tsx", "scripts/c.mjs", "src-tauri/src/d.rs", "e.css"]) {
      expect(isCheckedFile(file, excluded), file).toBe(true);
    }
  });

  it("skips Biome's ignored paths and non-code files", () => {
    for (const file of [
      "dist/a.js",
      "plugins/x/dist/a.js",
      "src/api.generated.ts",
      "plugins/maibuk-maps/vendor/lib.js",
      "README.md",
      "src/locales/en.json",
    ]) {
      expect(isCheckedFile(file, excluded), file).toBe(false);
    }
  });
});

describe("isGenerated()", () => {
  it("recognizes a codegen header that says not to edit the file", () => {
    expect(
      isGenerated("// Generated by `pnpm generate:plugin-ui`. Do not edit.\n\nexport {};\n")
    ).toBe(true);
    expect(
      isGenerated(
        "/**\n * Generated by scripts/build.ts.\n * Do not edit by hand.\n */\nexport {};\n"
      )
    ).toBe(true);
  });

  it("does not treat ordinary headers or later mentions as generated", () => {
    expect(
      isGenerated("// Generated from frame/entry.ts by scripts/build-plugin.ts; do not edit.\n")
    ).toBe(true);
    expect(isGenerated("// Generated with figlet. Do not edit.\nexport {};\n")).toBe(true);
    expect(isGenerated("// Generated by hand, edit freely.\nexport {};\n")).toBe(false);
    expect(isGenerated("export {};\n// Generated by x. Do not edit.\n")).toBe(false);
  });
});

describe("ratchetProblems()", () => {
  it("passes when every file matches its baseline", () => {
    expect(ratchetProblems({ "a.ts": 2, "b.ts": 0 }, { "a.ts": 2 })).toEqual([]);
  });

  it("fails a file that gained comments, including a new file", () => {
    expect(ratchetProblems({ "a.ts": 3, "new.ts": 1 }, { "a.ts": 2 })).toEqual([
      "a.ts: 3 comments, the baseline allows 2",
      "new.ts: 1 comments, the baseline allows 0",
    ]);
  });

  it("fails a stale baseline so it tightens in the same change", () => {
    expect(ratchetProblems({ "a.ts": 1 }, { "a.ts": 2, "gone.ts": 4 })).toEqual([
      "a.ts: 1 comments, below the baseline's 2",
      "gone.ts: in the baseline but no longer checked",
    ]);
  });
});

describe("tightenedBaseline()", () => {
  it("lowers counts, drops clean and deleted files, and never raises", () => {
    expect(
      tightenedBaseline(
        { "a.ts": 1, "b.ts": 5, "c.ts": 0, "new.ts": 2 },
        { "a.ts": 3, "b.ts": 2, "gone.ts": 9 }
      )
    ).toEqual({ "a.ts": 1, "b.ts": 2 });
  });
});

describe("classificationProblems()", () => {
  const ids = ["src/plugin-sdk/index.ts:3:1", "src/lib/a.ts:1:1"];

  it("passes a slice classified once each", () => {
    expect(
      classificationProblems(ids, [
        { id: ids[0], category: "contract", target: "docs/plugins/endpoint.md" },
        { id: ids[1], category: "tautology" },
      ])
    ).toEqual([]);
  });

  it("refuses contract outside the Plugin SDK", () => {
    expect(
      classificationProblems(ids, [
        { id: ids[0], category: "tautology" },
        { id: ids[1], category: "contract", target: "api-table" },
      ])
    ).toEqual(["src/lib/a.ts:1:1: contract is only for comments under src/plugin-sdk/"]);
  });

  it("refuses a contract target that is generated or outside the Plugin docs", () => {
    for (const target of ["docs/plugins/api-reference.md", "docs/adr/0001-x.md", "README.md"]) {
      const problems = classificationProblems(
        [ids[0]],
        [{ id: ids[0], category: "contract", target }]
      );
      expect(problems, target).toHaveLength(1);
    }
    for (const target of ["api-table", "ui-table", "docs/plugins/host-rendered-ui.md"]) {
      expect(
        classificationProblems([ids[0]], [{ id: ids[0], category: "contract", target }]),
        target
      ).toEqual([]);
    }
  });

  it("reports missing, duplicate, foreign, and uncategorized rows", () => {
    expect(
      classificationProblems(ids, [
        { id: ids[0], category: "decision" },
        { id: ids[0], category: "decision" },
        { id: "src/other.ts:1:1", category: "nonsense" },
      ])
    ).toEqual([
      "src/plugin-sdk/index.ts:3:1: classified twice",
      "src/other.ts:1:1: not in the slice",
      'src/other.ts:1:1: unknown category "nonsense"',
      "src/lib/a.ts:1:1: not classified",
    ]);
  });
});
