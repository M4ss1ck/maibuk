#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PROJECTS = ["tsconfig.json", "e2e/tsconfig.json", "scripts/tsconfig.deprecations.json"];

const GATED_ROOTS = ["src/", "plugins/", "scripts/", "e2e/"];

const MARKER = /^(\s*)\/\/\s*deprecated-api:(.*)$/;

export function isGatedFile(file) {
  const path = file.split("\\").join("/");
  if (!GATED_ROOTS.some((root) => path.startsWith(root))) return false;
  return !path.split("/").some((part) => part === "node_modules" || part === "vendor");
}

export function gatedFilesByProject({ root, projects }) {
  const seen = new Set();
  return projects.map((project) => {
    const gated = project.filter((file) => !seen.has(file) && isGatedFile(relative(root, file)));
    for (const file of gated) seen.add(file);
    return gated;
  });
}

function lineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return starts;
}

function position(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: pos - starts[lo] + 1 };
}

export function deprecationProblems({ root, files, diagnostics, readSource }) {
  const problems = [];
  const sources = new Map();
  const read = (path) => {
    if (!sources.has(path)) {
      const text = readSource(path);
      sources.set(path, { lines: text.split("\n"), starts: lineStarts(text) });
    }
    return sources.get(path);
  };

  const usedMarkers = new Set();
  const seen = new Set();
  for (const diagnostic of diagnostics) {
    if (!diagnostic.reportsDeprecated || !diagnostic.fileName) continue;
    const file = relative(root, diagnostic.fileName).split("\\").join("/");
    if (!isGatedFile(file)) continue;
    const { lines, starts } = read(diagnostic.fileName);
    const { line, column } = position(starts, diagnostic.pos);
    const key = `${file}:${line}:${column} ${diagnostic.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const marker = MARKER.exec(lines[line - 2] ?? "");
    if (marker && marker[2].trim() !== "") {
      usedMarkers.add(`${file}:${line - 1}`);
      continue;
    }
    problems.push({ file, line, column, message: diagnostic.text });
  }

  for (const path of files) {
    const file = relative(root, path).split("\\").join("/");
    if (!isGatedFile(file)) continue;
    read(path).lines.forEach((text, index) => {
      const marker = MARKER.exec(text);
      if (!marker) return;
      const line = index + 1;
      const column = marker[1].length + 1;
      if (marker[2].trim() === "") {
        problems.push({ file, line, column, message: "deprecated-api marker needs a reason" });
      } else if (!usedMarkers.has(`${file}:${line}`)) {
        problems.push({
          file,
          line,
          column,
          message: "unused deprecated-api marker (nothing deprecated on the next line)",
        });
      }
    });
  }

  return problems
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column)
    .map(({ file, line, column, message }) => `${file}:${line}:${column} ${message}`);
}

async function main() {
  const root = resolve(fileURLToPath(import.meta.url), "../..");
  const { API } = await import("typescript/unstable/sync");
  const api = new API({ cwd: root });
  const diagnostics = [];
  const files = new Set();
  try {
    const snapshot = api.updateSnapshot({
      openProjects: PROJECTS.map((project) => resolve(root, project)),
    });
    const programs = [...snapshot.getProjects()].map((project) => project.program);
    const projectFiles = programs.map((program) => [...program.getSourceFileNames()]);
    for (const filesOfProject of projectFiles) {
      for (const file of filesOfProject) files.add(file);
    }
    const gatedByProject = gatedFilesByProject({ root, projects: projectFiles });
    programs.forEach((program, index) => {
      for (const file of gatedByProject[index]) {
        diagnostics.push(...program.getSuggestionDiagnostics(file));
      }
    });
  } finally {
    api.close();
  }
  const problems = deprecationProblems({
    root,
    files: [...files],
    diagnostics,
    readSource: (path) => readFileSync(path, "utf8"),
  });
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(
      `\n[deprecated] ${problems.length} finding(s). Migrate to the alternative the @deprecated tag names; ` +
        "if there is none, add `// deprecated-api: <reason>` on the line above (CODING_STANDARDS.md)."
    );
    process.exit(1);
  }
  const gated = [...files].filter((path) => isGatedFile(relative(root, path))).length;
  console.log(`[deprecated] ${gated} files across ${PROJECTS.length} projects, no deprecated APIs`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
