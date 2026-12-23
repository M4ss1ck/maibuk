import { type DynamicImportType, type ImportMetaType, init, parse } from "es-module-lexer/minimal";
import type {
  PluginFolderFile,
  PluginImportSite,
  PluginModulePlan,
  PluginModulePlanEntry,
  PluginModuleProblem,
} from "@/features/plugins/types";

const MODULE_PATTERN = /\.(?:js|mjs)$/;
const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const DYNAMIC_IMPORT: DynamicImportType = 2;
const IMPORT_META: ImportMetaType = 3;
const decoder = new TextDecoder("utf-8", { fatal: true });

function resolvePath(fromPath: string, specifier: string): string | null {
  const segments = fromPath === "" ? [] : fromPath.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (segments.length === 0) return null;
      segments.pop();
      continue;
    }
    segments.push(part);
  }
  return segments.length === 0 ? null : segments.join("/");
}

function isRelative(specifier: string): boolean {
  return (
    specifier.startsWith("./") ||
    specifier.startsWith("../") ||
    specifier === "." ||
    specifier === ".."
  );
}

function isUrl(specifier: string): boolean {
  return specifier.startsWith("/") || SCHEME_PATTERN.test(specifier);
}

export async function computePluginModulePlan(
  files: readonly PluginFolderFile[],
  entry: string
): Promise<PluginModulePlan> {
  await init();
  const byPath = new Map(files.map((file) => [file.path, file]));
  const problems: PluginModuleProblem[] = [];

  const entryPath = resolvePath("", entry);
  if (entryPath === null) {
    problems.push({
      code: "entry-missing",
      path: entry,
      message: `The entry "${entry}" resolves outside the Plugin folder`,
    });
    return { ok: false, problems };
  }
  if (!byPath.has(entryPath)) {
    problems.push({
      code: "entry-missing",
      path: entryPath,
      message: `The entry "${entryPath}" is not in the Plugin folder`,
    });
    return { ok: false, problems };
  }
  if (!MODULE_PATTERN.test(entryPath)) {
    problems.push({
      code: "entry-not-module",
      path: entryPath,
      message: `The entry "${entryPath}" is not a JavaScript module (.js or .mjs)`,
    });
    return { ok: false, problems };
  }

  const modules: PluginModulePlanEntry[] = [];
  const state = new Map<string, "visiting" | "done">();

  function visit(path: string): void {
    const status = state.get(path);
    if (status === "visiting") {
      problems.push({
        code: "cyclic-import",
        path,
        message: `"${path}" takes part in an import cycle; v1 refuses cycles`,
      });
      return;
    }
    if (status === "done") return;
    state.set(path, "visiting");

    const file = byPath.get(path);
    if (!file) return;
    let source: string;
    try {
      source = decoder.decode(file.bytes);
    } catch {
      problems.push({
        code: "invalid-source",
        path,
        message: `"${path}" is not valid UTF-8`,
      });
      return;
    }

    const [imports] = parse(source, path);
    const sites: PluginImportSite[] = [];
    for (const specifier of imports) {
      if (specifier.t === IMPORT_META) continue;
      const name = specifier.n;
      if (name === undefined) {
        problems.push({
          code: "dynamic-import",
          path,
          message: `A dynamic import in "${path}" must be a string literal`,
        });
        continue;
      }
      if (isRelative(name)) {
        const target = resolvePath(path, name);
        if (target === null || !byPath.has(target)) {
          problems.push({
            code: "missing-import",
            path,
            specifier: name,
            message: `"${name}" is not a file in the Plugin folder`,
          });
          continue;
        }
        if (!MODULE_PATTERN.test(target)) {
          problems.push({
            code: "not-a-module",
            path,
            specifier: name,
            message: `"${name}" is not a JavaScript module (.js or .mjs)`,
          });
          continue;
        }
        sites.push({
          start: specifier.s,
          end: specifier.e,
          kind: specifier.t === DYNAMIC_IMPORT ? "dynamic" : "static",
          target,
        });
        visit(target);
        continue;
      }
      problems.push({
        code: isUrl(name) ? "url-import" : "bare-import",
        path,
        specifier: name,
        message: isUrl(name)
          ? `"${name}" is a URL; only relative imports inside the Plugin folder are allowed`
          : `"${name}" is a bare import; only relative imports inside the Plugin folder are allowed`,
      });
    }

    state.set(path, "done");
    modules.push({ path, source, imports: sites });
  }

  visit(entryPath);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, modules };
}

export interface PluginModulePlanRequest {
  type: "plan";
  files: PluginFolderFile[];
  entry: string;
}

export type PluginModulePlanResponse =
  { type: "result"; plan: PluginModulePlan } | { type: "error"; message: string };
