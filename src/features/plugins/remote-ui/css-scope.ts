import postcss from "postcss";
import type { Rule } from "postcss";
import Input from "postcss/lib/input";
import tokenize, { type Tokenizer } from "postcss/lib/tokenize";

const RECURSIVE_AT_RULES = new Set(["media", "supports", "container", "layer", "starting-style"]);

function isUnsafeSelector(selector: string): boolean {
  const trimmed = selector.trimStart();
  if (trimmed === "") return true;
  const first = trimmed[0];
  if (first === ">" || first === "+" || first === "~") return true;
  return trimmed.includes("&");
}

function hasNestedRule(rule: Rule): boolean {
  return (rule.nodes ?? []).some((node) => node.type === "rule" || node.type === "atrule");
}

function hasUnescapedLineBreak(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === "\\") {
      if (value[i + 1] === "\r" && value[i + 2] === "\n") i += 2;
      else i += 1;
      continue;
    }
    if (char === "\n" || char === "\r" || char === "\f") return true;
  }
  return false;
}

function tokenAgreementProblem(css: string): string | null {
  let tokenizer: Tokenizer;
  try {
    tokenizer = tokenize(new Input(css), { ignoreErrors: false });
  } catch {
    return "unclosed token";
  }
  try {
    while (!tokenizer.endOfFile()) {
      const token = tokenizer.nextToken();
      if (token === undefined) break;
      if (token[0] === "string" && hasUnescapedLineBreak(token[1])) {
        return "unsafe token: string with a line break";
      }
      if (token[4] === "unclosed") return "unclosed token";
    }
  } catch {
    return "unclosed token";
  }
  return null;
}

export function splitSelectorList(selectorText: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < selectorText.length; i += 1) {
    const char = selectorText[i];
    if (quote !== null) {
      current += char;
      if (char === "\\") {
        if (i + 1 < selectorText.length) {
          current += selectorText[i + 1];
          i += 1;
        }
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === "\\") {
      current += char;
      if (i + 1 < selectorText.length) {
        current += selectorText[i + 1];
        i += 1;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "(" || char === "[") {
      depth += 1;
      current += char;
      continue;
    }
    if (char === ")" || char === "]") {
      if (depth > 0) depth -= 1;
      current += char;
      continue;
    }
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

export interface ScopedRuleShape {
  selectorText?: string;
  cssRules?: Iterable<ScopedRuleShape> | ArrayLike<ScopedRuleShape>;
}

export function everySelectorScoped(
  rules: Iterable<ScopedRuleShape> | ArrayLike<ScopedRuleShape>,
  scopeSelector: string
): boolean {
  for (const rule of Array.from(rules)) {
    if (typeof rule.selectorText === "string") {
      for (const part of splitSelectorList(rule.selectorText)) {
        if (!part.trim().startsWith(scopeSelector)) return false;
      }
    }
    if (rule.cssRules !== undefined && !everySelectorScoped(rule.cssRules, scopeSelector)) {
      return false;
    }
  }
  return true;
}

function replaceSyncCapableSheet(): (new () => CSSStyleSheet) | null {
  const ctor = (globalThis as { CSSStyleSheet?: { new (): CSSStyleSheet } }).CSSStyleSheet;
  if (typeof ctor !== "function") return null;
  if (typeof ctor.prototype.replaceSync !== "function") return null;
  return ctor;
}

function browserConfirmsScoped(scoped: string, scopeSelector: string): boolean {
  const Sheet = replaceSyncCapableSheet();
  if (Sheet === null) return true;
  try {
    const sheet = new Sheet();
    sheet.replaceSync(scoped);
    return everySelectorScoped(sheet.cssRules as unknown as ScopedRuleShape[], scopeSelector);
  } catch {
    return true;
  }
}

export function scopePluginCss(
  css: string,
  scopeSelector: string,
  onDrop?: (reason: string) => void
): string {
  const drop = (reason: string): void => {
    onDrop?.(reason);
  };

  const tokenProblem = tokenAgreementProblem(css);
  if (tokenProblem !== null) {
    drop(tokenProblem);
    return "";
  }

  let root: postcss.Root;
  try {
    root = postcss.parse(css, { from: undefined });
  } catch {
    drop("stylesheet does not parse");
    return "";
  }

  root.walkComments((comment) => {
    comment.remove();
  });

  root.walkAtRules((atRule) => {
    const name = atRule.name.toLowerCase();
    if (name === "scope" || !RECURSIVE_AT_RULES.has(name)) {
      drop(`@${name} is not allowed`);
      atRule.remove();
    }
  });

  root.walkRules((rule) => {
    if (hasNestedRule(rule)) {
      drop(`nested rule is not scoped: ${rule.selector.trim()}`);
      rule.remove();
      return;
    }
    const kept: string[] = [];
    for (const selector of rule.selectors) {
      if (isUnsafeSelector(selector)) {
        drop(`unsafe selector is not scoped: ${selector.trim()}`);
      } else {
        kept.push(selector);
      }
    }
    if (kept.length === 0) {
      rule.remove();
      return;
    }
    rule.selector = kept.map((selector) => `${scopeSelector} ${selector.trim()}`).join(", ");
  });

  const scoped = root.toString().trim();
  if (scoped === "") return "";
  if (!browserConfirmsScoped(scoped, scopeSelector)) {
    drop("layer 2 refused the scoped stylesheet");
    return "";
  }
  return scoped;
}
