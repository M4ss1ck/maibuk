import { type Exclusion, GITHUB_ISSUE_URL, type MatrixRow } from "./types";

export type ProblemCode =
  | "duplicate-row"
  | "row-planned"
  | "row-no-spec"
  | "row-shortcut-untagged"
  | "not-accepted-without-issue"
  | "not-accepted-without-fail"
  | "unknown-term"
  | "unknown-shortcut"
  | "unknown-route"
  | "unknown-section"
  | "unknown-row-tag"
  | "term-uncovered"
  | "shortcut-uncovered"
  | "route-uncovered"
  | "skip-fixme-only"
  | "fail-without-issue"
  | "keyboard-contract"
  | "swallowed-wait"
  | "storage-outside-support"
  | "orphan-tag"
  | "pointer-outside-tag"
  | "row-no-pointer-spec";

export interface Problem {
  code: ProblemCode;
  message: string;
}

export interface SourceFile {
  path: string;
  source: string;
}

export interface GuardInput {
  rows: MatrixRow[];
  exclusions: Exclusion[];
  glossaryMd: string;
  shortcutRegistrySource: string;
  appRoutesSource: string;
  builtInPluginCommandIds: string[];
  specs: SourceFile[];
  otherE2eFiles: SourceFile[];
  allowPlanned: boolean;
}

export const STORAGE_ALLOWED = [
  "e2e/support/storage.ts",
  "e2e/support/fault.ts",
  "e2e/support/widget-frame.ts",
  "e2e/bombadil/device.ts",
];

export interface GlossaryTerm {
  term: string;
  section: string;
}

export function parseGlossaryTerms(md: string): GlossaryTerm[] {
  const terms: GlossaryTerm[] = [];
  let section = "";
  for (const line of md.split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      section = heading[1].trim();
      continue;
    }
    const term = /^\*\*(.+?)\*\*:/.exec(line);
    if (term) terms.push({ term: term[1], section });
  }
  return terms;
}

export function parseGlossarySections(md: string): string[] {
  return [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
}

function parseCommandEntries(source: string): { id: string; body: string }[] {
  const start = source.indexOf("export const COMMANDS = {");
  if (start === -1) throw new Error("command registry: `export const COMMANDS = {` not found");
  const end = source.indexOf("\n} as const", start);
  if (end === -1) throw new Error("command registry: closing `} as const` not found");
  const block = source.slice(start, end);
  const keys = [...block.matchAll(/^ {2}"([\w.]+)":/gm)];
  return keys.map((match, index) => ({
    id: match[1],
    body: block.slice(match.index, keys[index + 1]?.index ?? block.length),
  }));
}

export function parseShortcutIds(source: string): string[] {
  return parseCommandEntries(source).map((entry) => entry.id);
}

export function parsePluginCommandIds(pluginId: string, manifestSource: string): string[] {
  let manifest: { contributes?: { commands?: unknown } };
  try {
    manifest = JSON.parse(manifestSource) as typeof manifest;
  } catch {
    throw new Error(`plugin ${pluginId}: manifest is not valid JSON`);
  }
  const commands = Array.isArray(manifest.contributes?.commands)
    ? manifest.contributes.commands
    : [];
  return commands
    .map((command) => (command as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === "string")
    .map((id) => `plugin.${pluginId}.${id}`);
}

export function parseKeylessCommandIds(source: string): string[] {
  return parseCommandEntries(source)
    .filter(({ body }) => /\bdefaults:\s*\[\s*\]/.test(body) && !/\b(fixed|web):/.test(body))
    .map((entry) => entry.id);
}

export function parseAppRoutes(source: string): string[] {
  const routes = new Set<string>();
  for (const m of source.matchAll(/<Route\b([^>]*)>/g)) {
    const attrs = m[1];
    const path = /\bpath="([^"]*)"/.exec(attrs)?.[1];
    if (path !== undefined) routes.add(path.startsWith("/") ? path : `/${path}`);
    else if (/\bindex\b/.test(attrs)) routes.add("/");
  }
  return [...routes].sort();
}

export function sourceViews(source: string): { code: string; text: string } {
  let code = "";
  let text = "";
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      code += quote;
      text += quote;
      i++;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === "\\") {
          text += source.slice(i, i + 2);
          code += "  ";
          i += 2;
          continue;
        }
        text += source[i];
        code += source[i] === "\n" ? "\n" : " ";
        i++;
      }
      code += quote;
      text += quote;
      i++;
      continue;
    }
    code += c;
    text += c;
    i++;
  }
  return { code, text };
}

const TAG = /@(wf|sc):([\w.-]+)/g;

function callEnd(code: string, open: number): number {
  let depth = 1;
  let i = open;
  while (i < code.length && depth > 0) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")") depth--;
    i++;
  }
  return i;
}

interface Declaration {
  isDescribe: boolean;
  start: number;
  end: number;
  titleStart: number;
  titleEnd: number;
}

function declarations(code: string): Declaration[] {
  return [
    ...code.matchAll(/\btest(\.describe(?:\.(?:serial|parallel))?|\.fail)?\s*\(\s*(["'`])/g),
  ].map((m) => {
    const titleStart = (m.index ?? 0) + m[0].length;
    const titleEnd = code.indexOf(m[2], titleStart);
    const open = code.indexOf("(", m.index ?? 0) + 1;
    return {
      isDescribe: m[1]?.startsWith(".describe") ?? false,
      titleStart,
      titleEnd,
      end: callEnd(code, open),
      start: m.index ?? 0,
    };
  });
}

function declaredTags(
  code: string,
  text: string
): { wf: Set<string>; sc: Set<string>; titleRanges: [number, number][] } {
  const all = declarations(code);
  const tests = all.filter((d) => !d.isDescribe);
  const counted = all.filter(
    (d) => !d.isDescribe || tests.some((t) => t.start > d.start && t.start < d.end)
  );

  const wf = new Set<string>();
  const sc = new Set<string>();
  for (const d of counted) {
    for (const m of text.slice(d.titleStart, d.titleEnd).matchAll(TAG)) {
      (m[1] === "wf" ? wf : sc).add(m[2]);
    }
  }
  return { wf, sc, titleRanges: counted.map((d) => [d.titleStart, d.titleEnd]) };
}

const TOUCH_TAG = /@touch\b/;

function touchScope(
  code: string,
  text: string
): { ranges: [number, number][]; wholeFile: boolean } {
  const all = declarations(code);
  const ranges = all
    .filter((d) => TOUCH_TAG.test(text.slice(d.titleStart, d.titleEnd)))
    .map((d): [number, number] => [d.start, d.end]);
  const inRange = (at: number) => ranges.some(([from, to]) => at >= from && at < to);
  const tests = all.filter((d) => !d.isDescribe);
  return { ranges, wholeFile: tests.length > 0 && tests.every((t) => inRange(t.start)) };
}

const POINTER_TAG = /@pointer\b/;

const POINTER_HELPER_IMPORT =
  /\bimport\s+(?!type\b)\{([^}]*)\}\s*from\s*["'][^"']*support\/(?:pointer|frame-stroke)["']/g;

function pointerScope(
  code: string,
  text: string
): { ranges: [number, number][]; wholeFile: boolean } {
  const all = declarations(code);
  const ranges = all
    .filter((d) => POINTER_TAG.test(text.slice(d.titleStart, d.titleEnd)))
    .map((d): [number, number] => [d.start, d.end]);
  const inRange = (at: number) => ranges.some(([from, to]) => at >= from && at < to);
  const tests = all.filter((d) => !d.isDescribe);
  return { ranges, wholeFile: tests.length > 0 && tests.every((t) => inRange(t.start)) };
}

function pointerHelperCallsOutsideScope(code: string, text: string): number[] {
  const scope = pointerScope(code, text);
  if (scope.wholeFile) return [];
  const outside: number[] = [];
  for (const m of text.matchAll(POINTER_HELPER_IMPORT)) {
    const importEnd = (m.index ?? 0) + m[0].length;
    const locals = m[1]
      .split(",")
      .map(
        (name) =>
          name
            .trim()
            .split(/\s+as\s+/)
            .pop()
            ?.trim() ?? ""
      )
      .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name));
    for (const local of locals) {
      for (const call of code.matchAll(new RegExp(`(?<![\\w$.])${local}\\s*\\(`, "g"))) {
        const at = call.index ?? 0;
        if (at < importEnd) continue;
        if (scope.ranges.some(([from, to]) => at >= from && at < to)) continue;
        outside.push(at);
      }
    }
  }
  return outside.sort((a, b) => a - b);
}

function pointerRows(code: string, text: string): Set<string> {
  const all = declarations(code);
  const title = (d: Declaration) => text.slice(d.titleStart, d.titleEnd);
  const rows = new Set<string>();
  for (const test of all.filter((d) => !d.isDescribe)) {
    const around = all.filter((d) => d.isDescribe && d.start < test.start && d.end >= test.end);
    const scoped = [test, ...around];
    if (!scoped.some((d) => POINTER_TAG.test(title(d)))) continue;
    for (const d of scoped) {
      for (const m of title(d).matchAll(TAG)) if (m[1] === "wf") rows.add(m[2]);
    }
  }
  return rows;
}

function failCalls(text: string): string[] {
  const calls: string[] = [];
  for (const m of text.matchAll(/\btest\.fail\s*\(/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")") depth--;
      i++;
    }
    const args = text.slice(start, i - 1);
    const body = args.search(/\basync\b|=>/);
    calls.push(body === -1 ? args : args.slice(0, body));
  }
  return calls;
}

const BANNED_IN_SPECS: { pattern: RegExp; why: string; view?: "text" }[] = [
  {
    pattern:
      /\.(click|dblclick|hover|dragTo|check|uncheck|setChecked|selectOption|selectText|fill|clear|focus|blur|setInputFiles|pressSequentially)\s*\(/g,
    why: "pointer or programmatic interaction; drive it with page.keyboard",
  },
  {
    pattern: /(?<!keyboard)\.(press|type)\s*\(/g,
    why: "locator.press/type focuses the element for you; press keys on page.keyboard",
  },
  { pattern: /\bmouse\s*\./g, why: "pointer input" },
  { pattern: /\.dispatchEvent\s*\(/g, why: "synthetic event" },
  {
    pattern:
      /\.(evaluate|evaluateHandle|evaluateAll|addInitScript|exposeFunction|exposeBinding|newCDPSession|\$eval|\$\$eval)\s*\(/g,
    why: "page script can reach app state; setup belongs in e2e/support/",
  },
  {
    pattern: /\bimport\s+(?!type\b)[^;]*?from\s*["']@playwright\/test["']/g,
    why: 'import test/expect from "../support/test" so every test gets its prepared device',
    view: "text",
  },
  { pattern: /\bretries\s*:/g, why: "retries hide flakes; the suite runs with retries 0" },
];

const TOUCH_IN_SPECS: { pattern: RegExp; scope: "test" | "file"; view?: "text" }[] = [
  { pattern: /\.tap\s*\(/g, scope: "test" },
  { pattern: /\btouchscreen\s*\./g, scope: "test" },
  {
    pattern: /\bimport\s+(?!type\b)[^;]*?from\s*["'][^"']*support\/touch["']/g,
    scope: "file",
    view: "text",
  },
];

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

export function checkCoverage(input: GuardInput): Problem[] {
  const problems: Problem[] = [];
  const add = (code: ProblemCode, message: string) => problems.push({ code, message });

  const glossaryTerms = parseGlossaryTerms(input.glossaryMd);
  const termNames = new Set(glossaryTerms.map((t) => t.term));
  const sections = new Set(parseGlossarySections(input.glossaryMd));
  const shortcutIds = parseShortcutIds(input.shortcutRegistrySource);
  const shippedCommandIds = [...shortcutIds, ...input.builtInPluginCommandIds];
  const shortcutSet = new Set(shippedCommandIds);
  const keyless = new Set(parseKeylessCommandIds(input.shortcutRegistrySource));
  const routes = parseAppRoutes(input.appRoutesSource);
  const routeSet = new Set(routes);

  const specTags = input.specs.map((spec) => {
    const { code, text } = sourceViews(spec.source);
    for (const { pattern, why, view } of BANNED_IN_SPECS) {
      const scanned = view === "text" ? text : code;
      for (const m of scanned.matchAll(pattern)) {
        add(
          "keyboard-contract",
          `${spec.path}:${lineOf(scanned, m.index ?? 0)} uses \`${m[0].trim()}\`: ${why}`
        );
      }
    }
    for (const m of code.matchAll(/\.waitFor\s*\([^)]*\)\s*\.catch\s*\(/g)) {
      add(
        "swallowed-wait",
        `${spec.path}:${lineOf(code, m.index ?? 0)} swallows a waitFor failure: assert the expected state instead of catching the timeout`
      );
    }
    const touch = touchScope(code, text);
    for (const { pattern, scope, view } of TOUCH_IN_SPECS) {
      const scanned = view === "text" ? text : code;
      for (const m of scanned.matchAll(pattern)) {
        const at = m.index ?? 0;
        const allowed =
          touch.wholeFile ||
          (scope === "test" && touch.ranges.some(([from, to]) => at >= from && at < to));
        if (allowed) continue;
        add(
          "keyboard-contract",
          `${spec.path}:${lineOf(scanned, at)} uses \`${m[0].trim()}\`: touch input belongs only in ${
            scope === "file" ? "a spec whose every test is" : "a test or describe"
          } tagged @touch (the phone project)`
        );
      }
    }
    for (const at of pointerHelperCallsOutsideScope(code, text)) {
      add(
        "pointer-outside-tag",
        `${spec.path}:${lineOf(code, at)} calls a pointer helper outside a test or describe tagged @pointer`
      );
    }
    for (const m of code.matchAll(
      /\b(?:test|it|describe)(?:\.describe)?(?:\.(?:serial|parallel))?\.(skip|fixme|only)\b/g
    )) {
      add(
        "skip-fixme-only",
        `${spec.path}:${lineOf(code, m.index ?? 0)} uses \`${m[0]}\`: coverage may not be skipped or focused`
      );
    }
    const fails = failCalls(text);
    for (const args of fails) {
      if (!GITHUB_ISSUE_URL.test(args)) {
        add(
          "fail-without-issue",
          `${spec.path} has test.fail() without a GitHub issue URL (https://github.com/M4ss1ck/maibuk/issues/N)`
        );
      }
    }
    const { wf, sc, titleRanges } = declaredTags(code, text);
    for (const m of text.matchAll(TAG)) {
      const at = m.index ?? 0;
      if (titleRanges.some(([from, to]) => at >= from && at < to)) continue;
      add(
        "orphan-tag",
        `${spec.path}:${lineOf(text, at)} has \`${m[0]}\` outside the title of a declared test or of a describe that declares one; it counts as no coverage`
      );
    }
    for (const id of sc) {
      if (!shortcutSet.has(id))
        add("unknown-shortcut", `${spec.path} tags @sc:${id}, not a registry id`);
    }
    return {
      path: spec.path,
      wf,
      sc,
      pointerWf: pointerRows(code, text),
      failIssues: fails.flatMap((f) => f.match(GITHUB_ISSUE_URL) ?? []),
    };
  });

  const rowIds = new Set<string>();
  for (const row of input.rows) {
    if (rowIds.has(row.id)) add("duplicate-row", `matrix row ${row.id} appears twice`);
    rowIds.add(row.id);

    for (const term of row.terms) {
      if (!termNames.has(term))
        add("unknown-term", `row ${row.id} lists "${term}", not a GLOSSARY.md term`);
    }
    for (const id of row.shortcuts) {
      if (!shortcutSet.has(id))
        add("unknown-shortcut", `row ${row.id} lists ${id}, not a registry id`);
    }
    for (const route of row.routes) {
      if (!routeSet.has(route))
        add("unknown-route", `row ${row.id} lists ${route}, not an App.tsx route`);
    }

    if (row.status === "planned") {
      if (!input.allowPlanned) {
        add(
          "row-planned",
          `row ${row.id} is planned: no spec yet (pass --allow-planned while building)`
        );
      }
      continue;
    }

    const carriers = specTags.filter((s) => s.wf.has(row.id));
    if (carriers.length === 0) {
      add("row-no-spec", `row ${row.id} is ${row.status} but no spec carries @wf:${row.id}`);
      continue;
    }
    for (const id of row.shortcuts) {
      if (!carriers.some((s) => s.sc.has(id))) {
        add(
          "row-shortcut-untagged",
          `row ${row.id} covers ${id} but no spec carrying @wf:${row.id} tags @sc:${id}`
        );
      }
    }
    if (row.tags.includes("pointer") && !carriers.some((s) => s.pointerWf.has(row.id))) {
      add(
        "row-no-pointer-spec",
        `row ${row.id} is tagged pointer but no test tagged @pointer carries @wf:${row.id}`
      );
    }
    if (row.status === "not-accepted") {
      if (!row.issue || !GITHUB_ISSUE_URL.test(row.issue)) {
        add(
          "not-accepted-without-issue",
          `row ${row.id} is not-accepted without a GitHub issue URL`
        );
      } else if (!carriers.some((s) => s.failIssues.includes(row.issue as string))) {
        add(
          "not-accepted-without-fail",
          `row ${row.id} is not-accepted but no spec carrying it has test.fail() citing ${row.issue}`
        );
      }
    }
  }

  for (const spec of specTags) {
    for (const id of spec.wf) {
      if (!rowIds.has(id))
        add("unknown-row-tag", `${spec.path} tags @wf:${id}, which no matrix row has`);
    }
  }

  const excludedSections = new Set<string>();
  const excluded = {
    term: new Set<string>(),
    shortcut: new Set<string>(),
    route: new Set<string>(),
  };
  for (const exclusion of input.exclusions) {
    switch (exclusion.kind) {
      case "context-section":
        if (!sections.has(exclusion.section)) {
          add(
            "unknown-section",
            `exclusion names GLOSSARY.md section "${exclusion.section}", which does not exist`
          );
        }
        excludedSections.add(exclusion.section);
        break;
      case "term":
        for (const item of exclusion.items) {
          if (!termNames.has(item))
            add("unknown-term", `exclusion lists "${item}", not a GLOSSARY.md term`);
          excluded.term.add(item);
        }
        break;
      case "shortcut":
        for (const item of exclusion.items) {
          if (!shortcutSet.has(item))
            add("unknown-shortcut", `exclusion lists ${item}, not a registry id`);
          excluded.shortcut.add(item);
        }
        break;
      case "route":
        for (const item of exclusion.items) {
          if (!routeSet.has(item))
            add("unknown-route", `exclusion lists ${item}, not an App.tsx route`);
          excluded.route.add(item);
        }
        break;
      case "behavior":
        break;
    }
  }

  const rowTerms = new Set(input.rows.flatMap((r) => r.terms));
  for (const { term, section } of glossaryTerms) {
    if (excludedSections.has(section) || excluded.term.has(term) || rowTerms.has(term)) continue;
    add(
      "term-uncovered",
      `GLOSSARY.md term "${term}" (${section}) has no matrix row and no exclusion`
    );
  }
  const rowShortcuts = new Set(input.rows.flatMap((r) => r.shortcuts));
  for (const id of shippedCommandIds) {
    if (keyless.has(id) || excluded.shortcut.has(id) || rowShortcuts.has(id)) continue;
    add("shortcut-uncovered", `shortcut ${id} has no matrix row and no exclusion`);
  }
  const rowRoutes = new Set(input.rows.flatMap((r) => r.routes));
  for (const route of routes) {
    if (excluded.route.has(route) || rowRoutes.has(route)) continue;
    add("route-uncovered", `route ${route} has no matrix row and no exclusion`);
  }

  for (const file of [...input.specs, ...input.otherE2eFiles]) {
    if (STORAGE_ALLOWED.includes(file.path)) continue;
    const { code } = sourceViews(file.source);
    for (const m of code.matchAll(/\b(indexedDB|localStorage|sessionStorage)\b/g)) {
      add(
        "storage-outside-support",
        `${file.path}:${lineOf(code, m.index ?? 0)} touches ${m[1]}; only ${STORAGE_ALLOWED.join(" and ")} may`
      );
    }
  }

  return problems;
}
