import { describe, expect, it } from "vitest";
import {
  classify,
  commentHash,
  extractComments,
  isDirectiveText,
  isGenerated,
  looksTautological,
} from "../../../../scripts/comments/lib.mjs";

const root = process.cwd();

function comment(text: string, overrides: Record<string, unknown> = {}) {
  const [parsed] = extractComments("sample.ts", text);
  return { ...parsed, before: [], after: [], ...overrides };
}

describe("extractComments()", () => {
  it("finds line and block comments and ignores comment-like text in strings", () => {
    const source = [
      'const url = "https://example.com//not-a-comment";',
      "const template = `// not a comment`;",
      "const pattern = /a\\/\\/b/;",
      "// real line comment",
      "/** real block comment */",
    ].join("\n");
    expect(extractComments("sample.ts", source).map((item) => item.normalised)).toEqual([
      "real line comment",
      "real block comment",
    ]);
  });

  it("marks a JSX expression container comment", () => {
    const [item] = extractComments("sample.tsx", "<div>{/* hello */}</div>");
    expect(item.jsxExpression).toBe(true);
    expect(item.normalised).toBe("hello");
  });

  it("keeps line numbers for multi-line blocks", () => {
    const [item] = extractComments("sample.ts", "const a = 1;\n/**\n * two\n */\nconst b = 2;");
    expect(item.startLine).toBe(2);
    expect(item.endLine).toBe(4);
    expect(item.lineCount).toBe(3);
  });
});

describe("directives", () => {
  it("exempts the pragmas a tool reads", () => {
    for (const text of [
      "// @vitest-environment jsdom",
      "// @ts-expect-error the adapter is optional",
      "// biome-ignore lint/suspicious/noExplicitAny: fixture",
      "/* @__PURE__ */",
      "// deprecated-api: execCommand keeps the native undo stack",
      "// time-budget: the production deadline",
      "// command-exempt: a submenu value",
      '/// <reference types="vite/client" />',
    ]) {
      expect(isDirectiveText(text), text).toBe(true);
    }
  });

  it("does not exempt ordinary prose", () => {
    expect(isDirectiveText("// The dialog closes on Escape.")).toBe(false);
    expect(isDirectiveText("// @mentions are rendered as chips.")).toBe(false);
  });

  it("exempts the first licence header only", () => {
    const [first, second] = extractComments(
      "sample.ts",
      "/* Copyright 2026 Maibuk */\n/* Copyright notice, repeated */"
    );
    expect(first.exempt).toBe(true);
    expect(first.exemptReason).toBe("license");
    expect(second.exempt).toBe(false);
  });

  it("does not mistake a first block comment that mentions a licence for the header", () => {
    const [item] = extractComments(
      "sample.ts",
      "/* Directives and licence headers never need a ledger entry. */"
    );
    expect(item.exempt).toBe(false);
  });
});

describe("classify()", () => {
  it("calls an empty comment a tautology", () => {
    expect(classify(comment("//"), root).category).toBe("tautology");
  });

  it("calls a divider a tautology", () => {
    expect(classify(comment("// -------------------"), root).category).toBe("tautology");
  });

  it("calls a TODO an excuse", () => {
    expect(classify(comment("// TODO: replace the polling loop"), root).category).toBe("excuse");
  });

  it("calls a missing referenced path stale", () => {
    const result = classify(comment("// See src/features/gone/missing.ts"), root);
    expect(result.category).toBe("stale");
  });

  it("calls an ADR reference a decision", () => {
    expect(classify(comment("// Writes stay serialized (ADR 0003)."), root).category).toBe(
      "decision"
    );
  });

  it("calls an issue reference a decision", () => {
    expect(classify(comment("// The seam exists for the E2E lane (#442)."), root).category).toBe(
      "decision"
    );
  });

  it("leaves prose it cannot judge for review", () => {
    expect(
      classify(comment("// The Shelf keeps the last opened row focused."), root).category
    ).toBe("review");
  });
});

describe("looksTautological()", () => {
  it("matches a comment made only of the declaration's own words", () => {
    expect(
      looksTautological(
        comment("// The file system", {
          after: ["export async function getFileSystem() {"],
        })
      )
    ).toBe(true);
  });

  it("keeps a comment that adds a word the code does not carry", () => {
    expect(
      looksTautological(
        comment("// The file system factory the web build swaps out", {
          after: ["export async function getFileSystem() {"],
        })
      )
    ).toBe(false);
  });
});

describe("isGenerated()", () => {
  it("skips build output, vendored bundles, local scratch, and generated tables", () => {
    for (const file of [
      "node_modules/x/index.js",
      "dist/app.js",
      "e2e/.output/tr/x.ts",
      "e2e/scratch-local/explore.spec.ts",
      "plugins/maibuk-reader/assets/ui/reader.js",
      "src/plugin-sdk/api.generated.ts",
      "src/features/symbols/data/chars.ts",
    ]) {
      expect(isGenerated(file), file).toBe(true);
    }
  });

  it("keeps ordinary source, including a plugin's own UI source", () => {
    expect(isGenerated("src/features/notes/write.ts")).toBe(false);
    expect(isGenerated("plugins/maibuk-maps/assets/ui/map.js")).toBe(false);
  });
});

describe("commentHash()", () => {
  it("is stable across line moves and changes with the text", () => {
    const first = comment("// Same text");
    const moved = comment("const x = 1;\n// Same text");
    const changed = comment("// Same text, changed");
    expect(commentHash(first)).toBe(commentHash(moved));
    expect(commentHash(first)).not.toBe(commentHash(changed));
  });
});
