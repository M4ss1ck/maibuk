import { existsSync } from "node:fs";
import { join } from "node:path";
import { externalAliases, SDK_PACKAGE, TEST_KIT_PACKAGE } from "../../../scripts/plugin/config";
import { scriptNames } from "./plugin-docs";

const REPO_PREFIXES = ["docs/", "src/", "plugins/", "templates/", "scripts/", "skills/"];

const BARE_DOC = /^[A-Za-z0-9_-]+\.md$/;

const INLINE_CODE = /`([^`\n]+)`/g;

const PNPM_COMMAND = /\bpnpm\s+([A-Za-z0-9:_-]+)/g;

const NODE_SCRIPT = /\bnode\s+(scripts\/[^\s`"']+)/g;

const MAIBUK_SPECIFIER = /@maibuk\/[A-Za-z0-9._/-]+/g;

export interface SkillFrontmatter {
  name: string;
  description: string;
}

export function skillFrontmatter(markdown: string): SkillFrontmatter {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  const body = block?.[1] ?? "";
  const name = /^name:\s*(.*)$/m.exec(body)?.[1]?.trim() ?? "";
  const description = /^description:\s*(.*)$/m.exec(body)?.[1]?.trim() ?? "";
  return { name, description };
}

function sdkSubpathNames(repoRoot: string): Set<string> {
  const names = new Set<string>();
  for (const alias of externalAliases(repoRoot)) {
    const find = alias.find;
    if (typeof find !== "string") continue;
    if (find.startsWith(`${SDK_PACKAGE}/`)) names.add(find.slice(SDK_PACKAGE.length + 1));
  }
  return names;
}

export function skillReferenceProblems(markdown: string, repoRoot: string): string[] {
  const problems: string[] = [];
  const scripts = scriptNames(repoRoot);
  const sdkSubpaths = sdkSubpathNames(repoRoot);

  for (const [, token] of markdown.matchAll(INLINE_CODE)) {
    if (token.includes("<")) continue;
    if (BARE_DOC.test(token)) {
      if (!existsSync(join(repoRoot, "docs", "plugins", token))) {
        problems.push(`inline code \`${token}\` is not a page in docs/plugins/`);
      }
      continue;
    }
    if (!REPO_PREFIXES.some((prefix) => token.startsWith(prefix))) continue;
    const path = token.replace(/\/$/, "");
    if (!existsSync(join(repoRoot, path))) {
      problems.push(`inline code \`${token}\` does not exist under the checkout`);
    }
  }

  for (const [, name] of markdown.matchAll(PNPM_COMMAND)) {
    if (!scripts.has(name)) {
      problems.push(
        `pnpm ${name} is not a script in package.json or templates/plugin/package.json`
      );
    }
  }

  for (const [, file] of markdown.matchAll(NODE_SCRIPT)) {
    if (!existsSync(join(repoRoot, "templates", "plugin", file))) {
      problems.push(`${file} does not exist under templates/plugin/`);
    }
  }

  for (const [specifier] of markdown.matchAll(MAIBUK_SPECIFIER)) {
    if (specifier === SDK_PACKAGE || specifier === TEST_KIT_PACKAGE) continue;
    if (specifier.startsWith(`${SDK_PACKAGE}/`)) {
      const subpath = specifier.slice(SDK_PACKAGE.length + 1);
      if (!sdkSubpaths.has(subpath)) {
        problems.push(`${specifier} is not a public ${SDK_PACKAGE} subpath`);
      }
      continue;
    }
    problems.push(`${specifier} is not the Plugin SDK or test kit`);
  }

  return problems;
}
