// Guard self-tests (node:test, run by `pnpm test:e2e` before Playwright; not
// discoverable by Vitest). Each case feeds one bad fixture and expects the
// guard to reject it with the named reason; the baseline proves a clean
// input passes, so a guard that rejects everything fails here too.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkCoverage,
  type GuardInput,
  parseAppRoutes,
  parseKeylessCommandIds,
  parsePluginCommandIds,
  parseShortcutIds,
  type ProblemCode,
  sourceViews,
} from "./coverage";
import type { MatrixRow } from "./types";

const GLOSSARY = `# App

## Library

**Book**:
A long work.

**Gallery**:
Where Books are browsed.

## Sync

**Push**:
Upload.
`;

const REGISTRY = `import { x } from "y";
export const COMMANDS = {
  "home.newBook": { labelKey: "a", contexts: ["bookList"], defaults: [["Mod+n"]] },
  "editor.save": {
    labelKey: "b",
    contexts: ["editor"],
    defaults: [["Mod+s"]],
  },
  "noteItem.duplicate": { labelKey: "c", contexts: ["noteItem"], defaults: [] },
} as const;
`;

const APP = `
<Routes>
  <Route path="/" element={<Layout />}>
    <Route index element={<Home />} />
  </Route>
  <Route path="book/:bookId" element={<BookEditor />} />
</Routes>`;

const ISSUE = "https://github.com/M4ss1ck/maibuk/issues/999";

function row(overrides: Partial<MatrixRow> = {}): MatrixRow {
  return {
    id: "books-create",
    area: "books",
    workflow: "create a Book",
    edges: [],
    terms: ["Book", "Gallery"],
    shortcuts: ["home.newBook", "editor.save"],
    routes: ["/", "/book/:bookId"],
    fixture: "empty",
    tags: [],
    status: "accepted",
    ...overrides,
  };
}

const GOOD_SPEC = `import { expect, test } from "../support/test";
test.describe("books-create @wf:books-create @sc:home.newBook @sc:editor.save", () => {
  test("creates", async ({ page }) => {
    await page.keyboard.press("ControlOrMeta+n");
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
`;

function input(overrides: Partial<GuardInput> = {}): GuardInput {
  return {
    rows: [row()],
    exclusions: [
      { kind: "context-section", section: "Sync", reason: "out of scope", owner: "Vitest" },
    ],
    glossaryMd: GLOSSARY,
    shortcutRegistrySource: REGISTRY,
    appRoutesSource: APP,
    builtInPluginCommandIds: [],
    specs: [{ path: "e2e/specs/books.spec.ts", source: GOOD_SPEC }],
    otherE2eFiles: [],
    allowPlanned: false,
    ...overrides,
  };
}

function codes(overrides: Partial<GuardInput>): ProblemCode[] {
  return checkCoverage(input(overrides)).map((p) => p.code);
}

function specWith(body: string): Partial<GuardInput> {
  return {
    specs: [
      {
        path: "e2e/specs/books.spec.ts",
        source: GOOD_SPEC.replace('await expect(page.getByRole("dialog")).toBeVisible();', body),
      },
    ],
  };
}

describe("parsers", () => {
  it("reads registry ids, including multi-line entries", () => {
    assert.deepEqual(parseShortcutIds(REGISTRY), [
      "home.newBook",
      "editor.save",
      "noteItem.duplicate",
    ]);
  });

  it("finds the Commands that ship with no key, and only those", () => {
    const withFixed = REGISTRY.replace(
      "} as const;",
      `  "tutorial.skip": { labelKey: "d", contexts: ["global"], defaults: [], fixed: [["Escape"]] },
  "bookList.newBook": { labelKey: "e", contexts: ["bookList"], defaults: [], web: [["Alt+n"]] },
} as const;`
    );
    assert.deepEqual(parseKeylessCommandIds(withFixed), ["noteItem.duplicate"]);
  });

  it("reads App.tsx routes as absolute patterns, index as /", () => {
    assert.deepEqual(parseAppRoutes(APP), ["/", "/book/:bookId"]);
  });

  it("derives Built-in Plugin Command ids as plugin.<pluginId>.<localId>", () => {
    const manifest = `{ "id": "alpha", "contributes": { "commands": [
      { "id": "doThing" }, { "id": "openPage" }
    ] } }`;
    assert.deepEqual(parsePluginCommandIds("alpha", manifest), [
      "plugin.alpha.doThing",
      "plugin.alpha.openPage",
    ]);
  });

  it("derives no ids from a manifest that declares no commands", () => {
    assert.deepEqual(parsePluginCommandIds("alpha", `{ "id": "alpha" }`), []);
  });

  it("keeps tags in strings but blanks strings and comments for API scans", () => {
    const { code, text } = sourceViews(`test("do not click( @wf:a"); // .click(\nx.y();`);
    assert.match(text, /@wf:a/);
    assert.doesNotMatch(code, /click/);
    assert.doesNotMatch(text, /\/\/ \.click/);
  });
});

describe("checkCoverage", () => {
  it("accepts a clean matrix and spec", () => {
    assert.deepEqual(checkCoverage(input()), []);
  });

  it("rejects a GLOSSARY.md term with no row and no exclusion", () => {
    assert.deepEqual(codes({ rows: [row({ terms: ["Book"] })] }), ["term-uncovered"]);
  });

  it("rejects a term that is not in GLOSSARY.md", () => {
    assert.ok(
      codes({ rows: [row({ terms: ["Book", "Gallery", "Bok"] })] }).includes("unknown-term")
    );
  });

  it("does not require terms of an excluded section, but rejects excluding a missing section", () => {
    assert.deepEqual(codes({}), []);
    assert.ok(
      codes({
        exclusions: [{ kind: "context-section", section: "Synk", reason: "r", owner: "o" }],
      }).includes("unknown-section")
    );
  });

  it("rejects a shortcut with no row and no exclusion", () => {
    const result = codes({ rows: [row({ shortcuts: ["home.newBook"] })] });
    assert.deepEqual(result, ["shortcut-uncovered"]);
  });

  it("accepts an excluded shortcut", () => {
    assert.deepEqual(
      codes({
        rows: [row({ shortcuts: ["home.newBook"] })],
        exclusions: [
          { kind: "context-section", section: "Sync", reason: "r", owner: "o" },
          { kind: "shortcut", items: ["editor.save"], reason: "r", owner: "o" },
        ],
      }),
      []
    );
  });

  it("rejects a row shortcut no spec carrying the row tags with @sc:", () => {
    const spec = GOOD_SPEC.replace(" @sc:editor.save", "");
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/books.spec.ts", source: spec }] }), [
      "row-shortcut-untagged",
    ]);
  });

  it("rejects an @sc: tag that is not a registry id", () => {
    const spec = GOOD_SPEC.replace("@sc:editor.save", "@sc:editor.save @sc:editor.sav");
    assert.ok(
      codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] }).includes("unknown-shortcut")
    );
  });

  it("rejects an app route with no row", () => {
    assert.deepEqual(codes({ rows: [row({ routes: ["/"] })] }), ["route-uncovered"]);
  });

  it("rejects a row route that App.tsx does not declare", () => {
    assert.ok(
      codes({ rows: [row({ routes: ["/", "/book/:bookId", "/books"] })] }).includes("unknown-route")
    );
  });

  it("rejects an accepted row whose @wf: tag no spec carries", () => {
    const spec = GOOD_SPEC.replace("@wf:books-create", "@wf:other");
    const result = codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] });
    assert.ok(result.includes("row-no-spec"));
    assert.ok(result.includes("unknown-row-tag"));
  });

  it("does not count a tag that only appears in a comment", () => {
    const spec = `// @wf:books-create @sc:home.newBook @sc:editor.save\n${GOOD_SPEC.replace(
      "books-create @wf:books-create @sc:home.newBook @sc:editor.save",
      "books-create"
    )}`;
    assert.ok(
      codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] }).includes("row-no-spec")
    );
  });

  // Audit of #225: a spec reduced to `const orphan = "@wf:books-create ..."`
  // declared no test yet passed the guard.
  it("does not count tags in a string that titles no test", () => {
    const spec = `const orphan = "@wf:books-create @sc:home.newBook @sc:editor.save";\n`;
    const result = codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] });
    assert.ok(result.includes("row-no-spec"), result.join());
    assert.ok(result.includes("orphan-tag"), result.join());
  });

  it("does not count tags on a describe that declares no test", () => {
    const spec = `import { test } from "../support/test";
test.describe("books-create @wf:books-create @sc:home.newBook @sc:editor.save", () => {
  const steps = ["test(" + "x" + ")"];
});
`;
    const result = codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] });
    assert.ok(result.includes("row-no-spec"), result.join());
    assert.ok(result.includes("orphan-tag"), result.join());
  });

  it("does not count tags in a string argument that is not the title", () => {
    const spec = GOOD_SPEC.replace(
      "books-create @wf:books-create @sc:home.newBook @sc:editor.save",
      "books-create"
    ).replace(
      'test("creates"',
      'test("creates", { annotation: { type: "x", description: "@wf:books-create" } }'
    );
    const result = codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] });
    assert.ok(result.includes("row-no-spec"), result.join());
  });

  it("counts tags on a test title, a test.fail title, and a nested describe", () => {
    const onTest = `import { expect, test } from "../support/test";
test("creates @wf:books-create @sc:home.newBook @sc:editor.save", async ({ page }) => {
  await expect(page).toBeTruthy();
});
`;
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: onTest }] }), []);
    const onFail = onTest
      .replace('test("creates', 'test.fail("creates')
      .replace(
        "async ({ page })",
        `{ annotation: { type: "issue", description: "${ISSUE}" } }, async ({ page })`
      );
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: onFail }] }), []);
    const nested = `import { expect, test } from "../support/test";
test.describe.serial("outer @wf:books-create @sc:home.newBook", () => {
  test.describe("inner @sc:editor.save", () => {
    test("creates", async ({ page }) => {
      await expect(page).toBeTruthy();
    });
  });
});
`;
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: nested }] }), []);
  });

  it("rejects planned rows unless --allow-planned", () => {
    const planned = { rows: [row({ status: "planned" })], specs: [] };
    assert.deepEqual(codes(planned), ["row-planned"]);
    assert.deepEqual(codes({ ...planned, allowPlanned: true }), []);
  });

  it("rejects duplicate row ids", () => {
    assert.ok(codes({ rows: [row(), row()] }).includes("duplicate-row"));
  });

  for (const [label, body] of [
    ["test.skip", 'test.skip("x", async () => {});'],
    ["test.fixme", 'test.fixme("x", async () => {});'],
    ["test.only", 'test.only("x", async () => {});'],
    ["test.describe.only", 'test.describe.only("x", () => {});'],
    ["test.describe.skip", 'test.describe.skip("x", () => {});'],
    ["conditional test.skip", 'test.skip(browserName === "webkit", "nope");'],
  ] as const) {
    it(`rejects ${label}`, () => {
      assert.deepEqual(codes(specWith(body)), ["skip-fixme-only"]);
    });
  }

  it("rejects test.fail() without a GitHub issue URL", () => {
    assert.deepEqual(codes(specWith('test.fail(true, "broken");')), ["fail-without-issue"]);
  });

  it("accepts test.fail() citing an issue", () => {
    assert.deepEqual(codes(specWith(`test.fail(true, "${ISSUE}: undecided");`)), []);
  });

  it("rejects a test.fail() declaration whose issue only appears in its body", () => {
    const body = `test.fail("gap", async ({ page }) => { await page.goto("${ISSUE}"); });`;
    assert.deepEqual(codes(specWith(body)), ["fail-without-issue"]);
  });

  it("rejects a not-accepted row without an issue, or whose spec has no matching test.fail", () => {
    assert.ok(
      codes({ rows: [row({ status: "not-accepted" })] }).includes("not-accepted-without-issue")
    );
    assert.ok(
      codes({ rows: [row({ status: "not-accepted", issue: ISSUE })] }).includes(
        "not-accepted-without-fail"
      )
    );
    assert.deepEqual(
      codes({
        rows: [row({ status: "not-accepted", issue: ISSUE })],
        ...specWith(`test.fail(true, "${ISSUE}");`),
      }),
      []
    );
  });

  for (const call of [
    'await page.getByRole("button").click();',
    'await page.getByRole("button").dblclick();',
    'await page.getByRole("button").hover();',
    'await page.getByRole("textbox").fill("x");',
    'await page.getByRole("textbox").focus();',
    'await page.getByRole("textbox").press("Enter");',
    'await page.getByRole("textbox").type("x");',
    'await page.getByRole("checkbox").check();',
    'await page.getByRole("combobox").selectOption("a");',
    'await page.locator("input").setInputFiles("a.txt");',
    "await page.mouse.click(1, 2);",
    "await page.touchscreen.tap(1, 2);",
    'await page.getByRole("button").tap();',
    "await page.context().newCDPSession(page);",
    'await page.getByRole("button").dispatchEvent("click");',
    "await page.evaluate(() => 1);",
    'await page.$eval("x", (e) => e);',
    "await page.addInitScript(() => {});",
  ]) {
    it(`rejects \`${call}\` in a spec`, () => {
      const result = codes(specWith(call));
      assert.ok(result.length > 0);
      assert.ok(
        result.every((code) => code === "keyboard-contract"),
        result.join()
      );
    });
  }

  it("allows keyboard presses and file choosers opened by keys", () => {
    const body = `await page.keyboard.press("Tab");
    await page.keyboard.type("hello");
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await (await chooser).setFiles("a.epub");`;
    assert.deepEqual(codes(specWith(body)), []);
  });

  describe("touch input", () => {
    const TOUCH_SPEC = `import { expect, test } from "../support/test";
import { longPress } from "../support/touch";
async function openMenu(page) {
  await page.getByRole("button", { name: "Open" }).tap();
}
test.describe("books-create @touch @wf:books-create @sc:home.newBook @sc:editor.save", () => {
  test("taps", async ({ page }) => {
    await openMenu(page);
    await page.touchscreen.tap(1, 2);
    await longPress(page, page.getByRole("row"));
  });
});
`;
    const touchSpec = (source: string) => ({
      specs: [{ path: "e2e/specs/phone.spec.ts", source }],
    });

    it("allows taps, the touchscreen, and the touch helpers in a spec whose every test is @touch", () => {
      assert.deepEqual(codes(touchSpec(TOUCH_SPEC)), []);
    });

    it("allows a tap inside a @touch test of a mixed spec", () => {
      const spec = `${GOOD_SPEC}
test("taps @touch", async ({ page }) => {
  await page.getByRole("button").tap();
});
`;
      assert.deepEqual(codes(touchSpec(spec)), []);
    });

    it("rejects the touch helpers in a spec with a test that is not @touch", () => {
      const spec = `import { longPress } from "../support/touch";
${GOOD_SPEC}
test("long-presses @touch", async ({ page }) => {
  await longPress(page, page.getByRole("row"));
});
`;
      assert.deepEqual(codes(touchSpec(spec)), ["keyboard-contract"]);
    });

    it("rejects a tap in a test that is not @touch, even beside a @touch one", () => {
      const spec = `${GOOD_SPEC}
test("taps @touch", async ({ page }) => {
  await page.getByRole("button").tap();
});
test("taps without the tag", async ({ page }) => {
  await page.touchscreen.tap(1, 2);
});
`;
      // `.tap(` and `touchscreen.` are both reported.
      assert.deepEqual(codes(touchSpec(spec)), ["keyboard-contract", "keyboard-contract"]);
    });

    it("does not read @touch from a comment or a string outside a title", () => {
      const spec = TOUCH_SPEC.replace("books-create @touch", "books-create").replace(
        "async function openMenu(page) {",
        'const tag = "@touch"; // @touch\nasync function openMenu(page) {'
      );
      const result = codes(touchSpec(spec));
      assert.ok(result.length >= 3, result.join());
      assert.ok(
        result.every((code) => code === "keyboard-contract"),
        result.join()
      );
    });

    it("still rejects mouse, click, and page script in a @touch spec", () => {
      for (const call of [
        "await page.mouse.click(1, 2);",
        'await page.getByRole("button").click();',
        "await page.evaluate(() => 1);",
      ]) {
        const spec = TOUCH_SPEC.replace("await page.touchscreen.tap(1, 2);", call);
        const result = codes(touchSpec(spec));
        assert.ok(result.length > 0, call);
        assert.ok(
          result.every((code) => code === "keyboard-contract"),
          `${call}: ${result.join()}`
        );
      }
    });
  });

  describe("pointer input", () => {
    const POINTER_SPEC = `import { expect, test } from "../support/test";
import { dragLayer, clickStage as click } from "../support/pointer";
async function place(page) {
  await click(page, 0.5, 0.5);
}
test.describe("books-create @pointer @wf:books-create @sc:home.newBook @sc:editor.save", () => {
  test("drags", async ({ page }) => {
    await place(page);
    await dragLayer(page, 10, 20);
  });
});
`;
    const pointerSpec = (source: string, rows = [row()]) => ({
      rows,
      specs: [{ path: "e2e/specs/stage.spec.ts", source }],
    });

    it("allows the pointer helpers, aliased or not, in a spec whose every test is @pointer", () => {
      assert.deepEqual(codes(pointerSpec(POINTER_SPEC)), []);
    });

    it("allows the Maps Frame helpers the same way", () => {
      const spec = POINTER_SPEC.replace('"../support/pointer"', '"../support/frame-stroke"');
      assert.deepEqual(codes(pointerSpec(spec)), []);
    });

    it("allows a pointer helper inside a @pointer test of a mixed spec", () => {
      const spec = `import { dragLayer } from "../support/pointer";
${GOOD_SPEC}
test("drags @pointer", async ({ page }) => {
  await dragLayer(page, 1, 2);
});
`;
      assert.deepEqual(codes(pointerSpec(spec)), []);
    });

    it("rejects a pointer helper called from a test that is not @pointer", () => {
      const spec = `import { dragLayer } from "../support/pointer";
${GOOD_SPEC}
test("drags @pointer", async ({ page }) => {
  await dragLayer(page, 1, 2);
});
test("drags without the tag", async ({ page }) => {
  await dragLayer(page, 3, 4);
});
`;
      assert.deepEqual(codes(pointerSpec(spec)), ["pointer-outside-tag"]);
    });

    it("rejects a mixed spec's local wrapper that calls a pointer helper outside a @pointer test", () => {
      const spec = `import { dragLayer } from "../support/pointer";
async function nudge(page) {
  await dragLayer(page, 1, 2);
}
${GOOD_SPEC}
test("drags @pointer", async ({ page }) => {
  await nudge(page);
});
`;
      assert.deepEqual(codes(pointerSpec(spec)), ["pointer-outside-tag"]);
    });

    it("ignores a type-only import of the pointer helpers", () => {
      const spec = `import type { StagePoint } from "../support/pointer";
${GOOD_SPEC}`;
      assert.deepEqual(codes(pointerSpec(spec)), []);
    });

    it("still rejects mouse and page script written in a @pointer spec itself", () => {
      for (const call of ["await page.mouse.click(1, 2);", "await page.evaluate(() => 1);"]) {
        const spec = POINTER_SPEC.replace("await dragLayer(page, 10, 20);", call);
        const result = codes(pointerSpec(spec));
        assert.ok(result.length > 0, call);
        assert.ok(
          result.every((code) => code === "keyboard-contract"),
          `${call}: ${result.join()}`
        );
      }
    });

    it("requires a @pointer test carrying the row for a row tagged pointer", () => {
      const pointerRow = row({ tags: ["pointer"] });
      assert.deepEqual(codes(pointerSpec(GOOD_SPEC, [pointerRow])), ["row-no-pointer-spec"]);
      assert.deepEqual(codes(pointerSpec(POINTER_SPEC, [pointerRow])), []);
    });

    it("counts a @pointer test inside a describe that carries the row", () => {
      const spec = `import { dragLayer } from "../support/pointer";
import { expect, test } from "../support/test";
test.describe("books-create @wf:books-create @sc:home.newBook @sc:editor.save", () => {
  test("types", async ({ page }) => {
    await page.keyboard.press("Enter");
  });
  test("drags @pointer", async ({ page }) => {
    await dragLayer(page, 1, 2);
  });
});
`;
      assert.deepEqual(codes(pointerSpec(spec, [row({ tags: ["pointer"] })])), []);
    });

    it("does not count a @pointer test that carries another row", () => {
      const spec = `${GOOD_SPEC}
test("drags @pointer @wf:other", async ({ page }) => {
  await page.keyboard.press("Enter");
});
`;
      const rows = [row({ tags: ["pointer"] }), row({ id: "other", terms: [], shortcuts: [] })];
      assert.deepEqual(codes(pointerSpec(spec, rows)), ["row-no-pointer-spec"]);
    });
  });

  it("rejects importing @playwright/test directly in a spec", () => {
    const spec = GOOD_SPEC.replace('"../support/test"', '"@playwright/test"');
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] }), [
      "keyboard-contract",
    ]);
  });

  it("allows a type-only import from @playwright/test", () => {
    const spec = `import type { Page } from "@playwright/test";\n${GOOD_SPEC}`;
    assert.deepEqual(codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] }), []);
  });

  it("rejects retries in a spec", () => {
    assert.deepEqual(codes(specWith("test.describe.configure({ retries: 2 });")), [
      "keyboard-contract",
    ]);
  });

  describe("Built-in Plugin Commands", () => {
    const PLUGIN = "plugin.alpha.doThing";
    const withPlugin = () => ({
      builtInPluginCommandIds: [PLUGIN],
      rows: [row({ shortcuts: ["home.newBook", "editor.save", PLUGIN] })],
    });

    it("accepts an @sc: tag naming a Built-in Plugin Command", () => {
      const spec = GOOD_SPEC.replace("@sc:editor.save", `@sc:editor.save @sc:${PLUGIN}`);
      assert.deepEqual(
        codes({
          ...withPlugin(),
          specs: [{ path: "e2e/specs/b.spec.ts", source: spec }],
        }),
        []
      );
    });

    it("rejects an @sc: tag naming a Plugin Command that is not built in", () => {
      const spec = GOOD_SPEC.replace("@sc:editor.save", "@sc:editor.save @sc:plugin.ghost.doThing");
      assert.ok(
        codes({ specs: [{ path: "e2e/specs/b.spec.ts", source: spec }] }).includes(
          "unknown-shortcut"
        )
      );
    });

    it("rejects a Built-in Plugin Command with no matrix row and no exclusion", () => {
      assert.deepEqual(codes({ builtInPluginCommandIds: [PLUGIN] }), ["shortcut-uncovered"]);
    });

    it("accepts an excluded Built-in Plugin Command", () => {
      assert.deepEqual(
        codes({
          builtInPluginCommandIds: [PLUGIN],
          exclusions: [
            { kind: "context-section", section: "Sync", reason: "r", owner: "o" },
            { kind: "shortcut", items: [PLUGIN], reason: "r", owner: "o" },
          ],
        }),
        []
      );
    });

    it("rejects a row listing a Built-in Plugin Command no spec tags", () => {
      assert.deepEqual(codes(withPlugin()), ["row-shortcut-untagged"]);
    });
  });

  it("rejects storage access outside the support helpers", () => {
    assert.deepEqual(codes(specWith("const x = localStorage;")), ["storage-outside-support"]);
    assert.deepEqual(
      codes({
        otherE2eFiles: [{ path: "e2e/support/keyboard.ts", source: "indexedDB.open('x');" }],
      }),
      ["storage-outside-support"]
    );
    assert.deepEqual(
      codes({
        otherE2eFiles: [{ path: "e2e/support/storage.ts", source: "indexedDB.open('x');" }],
      }),
      []
    );
  });
});
