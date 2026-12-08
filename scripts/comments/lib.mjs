import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parse } from "@babel/parser";

export const DEFAULT_EXCLUDES = [
  "node_modules",
  "dist",
  "coverage",
  ".git",
  "target",
  ".output",
  "vendor",
  "scratch-local",
];

export const GENERATED_PATTERNS = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)(dist|coverage|target|\.output|vendor|scratch-local)(\/|$)/,
  /\.generated\./,
  /reader\.js$/,
  /(^|\/)src\/features\/symbols\/data(\/|$)/,
  /(^|\/)plugins\/[^/]+\/assets\/ui\/lib(\/|$)/,
  /(^|\/)templates(\/|$)/,
];

export function isGenerated(file) {
  return GENERATED_PATTERNS.some((pattern) => pattern.test(file));
}

export const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".rs",
  ".css",
]);

const DIRECTIVE_PATTERNS = [
  /^!?\s*<reference\s/,
  /^!?\s*@ts-(check|nocheck|ignore|expect-error)/,
  /^!?\s*@jsx(Runtime|ImportSource|Factory)?\b/,
  /^!?\s*@vitest-/,
  /^!?\s*@jest-/,
  /^!?\s*@vite-/,
  /^!?\s*@__PURE__/,
  /^!?\s*@license\b/,
  /^!?\s*@preserve\b/,
  /^!?\s*@format\b/,
  /^!?\s*@deprecated\b/,
  /^!?\s*@type\s/,
  /^!?\s*@flow\b/,
  /^!?\s*@sandbox\b/,
  /^!?\s*@wf:/,
  /^!?\s*@sc:/,
  /^!?\s*@pointer\b/,
  /^!?\s*@touch\b/,
  /^!?\s*@chromium-only\b/,
  /^!?\s*@quilted\b/,
  /^!?\s*biome-ignore\b/,
  /^!?\s*eslint-(disable|enable)/,
  /^!?\s*prettier-ignore\b/,
  /^!?\s*istanbul\s+ignore/,
  /^!?\s*c8\s+ignore/,
  /^!?\s*sourceMappingURL=/,
  /^!?\s*#region\b/,
  /^!?\s*#endregion\b/,
  /^(deprecated-api|time-budget|command-exempt):/,
  /^!?\s*@jest-environment\b/,
];

const EXCUSE_PATTERNS = [
  /\bTODO\b/i,
  /\bFIXME\b/i,
  /\bHACK\b/,
  /\bXXX\b/,
  /\bWORKAROUND\b/i,
  /\bfor now\b/i,
  /\btemporar(y|ily)\b/i,
  /\bworkaround\b/i,
  /\bquick (fix|hack)\b/i,
  /\bband-?aid\b/i,
  /\btech(nical)? debt\b/i,
  /\bnot ideal\b/i,
  /\bgood enough\b/i,
  /\bmonkey[- ]patch/i,
  /\bsafe to ignore\b/i,
  /\bcheat\b/i,
  /\b(deliberately|intentionally) (skip|omit|ignore)/i,
  /\bwe (assume|pretend)\b/i,
  /\bprobably (fine|ok|okay)\b/i,
  /\bknown (bug|issue|limitation)\b/i,
  /\bnot (supported|handled|implemented) yet\b/i,
  /\bplaceholder (value|implementation|for)\b/i,
];

const STALE_PATTERNS = [
  /\bused to be\b/i,
  /\bwill be removed\b/i,
  /\b(was|has been) removed\b/i,
  /\brenamed from\b/i,
  /\bbefore the (rename|move|refactor)\b/i,
  /\bno longer exists\b/i,
  /\bprevious implementation\b/i,
  /\bold implementation\b/i,
  /\bthis file was\b/i,
  /\bthis (function|method|module) was\b/i,
  /\bonce .+ (lands|ships|merges)\b/i,
  /\bTODO\(#\d+\)/i,
];

const DECISION_PATTERNS = [
  /\bADR[- ]?\d{3,4}\b/,
  /(^|[\s(])#\d+\b/,
  /\b(because|since|so that|otherwise|to avoid|the reason|rationale)\b/i,
  /\b(invariant|ordering matters|order matters|trade-?off|deadlock|re-?entran)\b/i,
  /\b(must not|must never|cannot|can't|may not)\b/i,
];

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "then",
  "else",
  "when",
  "while",
  "for",
  "of",
  "to",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "into",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "this",
  "that",
  "these",
  "those",
  "it",
  "its",
  "as",
  "not",
  "no",
  "so",
  "we",
  "you",
  "they",
  "he",
  "she",
  "i",
  "do",
  "does",
  "did",
  "has",
  "have",
  "had",
  "can",
  "will",
  "would",
  "should",
  "could",
  "may",
  "might",
  "must",
  "return",
  "returns",
  "returned",
  "get",
  "gets",
  "set",
  "sets",
  "the",
  "value",
  "data",
  "true",
  "false",
  "null",
  "undefined",
  "function",
  "method",
  "call",
  "called",
  "calls",
  "new",
  "one",
  "all",
  "any",
  "each",
  "only",
  "also",
  "here",
  "there",
  "which",
  "what",
  "how",
  "why",
  "where",
  "who",
  "up",
  "down",
  "out",
  "over",
  "under",
  "more",
  "less",
  "than",
  "same",
  "other",
  "first",
  "last",
  "next",
  "own",
]);

export function walkSourceFiles(root, options = {}) {
  const excludes = options.excludes ?? DEFAULT_EXCLUDES;
  const files = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of readdirSorted(dir)) {
      if (excludes.includes(entry)) continue;
      const full = join(dir, entry);
      let stat;
      try {
        stat = statSync(full);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        stack.push(full);
      } else if (SOURCE_EXTENSIONS.has(extensionOf(entry))) {
        if (options.includeFile && !options.includeFile(full)) continue;
        files.push(full);
      }
    }
  }
  return files.sort();
}

function readdirSorted(dir) {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

function extensionOf(name) {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot);
}

export function isDirectiveText(text) {
  const haystack = text
    .replace(/^\/[/*]+/, "")
    .replace(/\*\/$/, "")
    .replace(/^\s*\*?\s*/gm, " ")
    .trim();
  return DIRECTIVE_PATTERNS.some((pattern) => pattern.test(haystack));
}

export function isLicenseHeader(comment, isFirstComment) {
  return (
    isFirstComment &&
    comment.kind === "block" &&
    /^\s*\/\*+\s*(copyright\b|spdx-license-identifier\b|licen[cs]e\b)/i.test(comment.text)
  );
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function normaliseText(text) {
  return text
    .replace(/^\s*\/\/+/, "")
    .replace(/^\s*\/\*+/, "")
    .replace(/\*\/\s*$/, "")
    .replace(/^\s*\*\s?/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function commentHash(comment) {
  return createHash("sha256")
    .update(comment.file)
    .update("\0")
    .update(normaliseText(comment.text))
    .digest("hex")
    .slice(0, 16);
}

export function extractComments(file, text) {
  const extension = extensionOf(file);
  if (extension === ".rs" || extension === ".css") {
    return extractWithRegex(file, text, extension);
  }
  return extractWithBabel(file, text);
}

function extractWithBabel(file, text) {
  const isTypeScript = /\.[cm]?tsx?$/.test(file);
  const ast = parse(text, {
    sourceType: "module",
    errorRecovery: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
    plugins: [
      ...(isTypeScript ? ["typescript"] : []),
      "jsx",
      "decorators-legacy",
      "importAttributes",
      "explicitResourceManagement",
      "topLevelAwait",
    ],
  });
  const starts = lineStarts(text);
  const comments = [];
  for (const node of ast.comments ?? []) {
    const start = node.start;
    const end = node.end;
    const raw = text.slice(start, end);
    const startLine = lineAt(starts, start);
    const endLine = lineAt(starts, Math.max(start, end - 1));
    const lineStart = starts[startLine - 1];
    const beforeOnLine = text.slice(lineStart, start);
    const kind = node.type === "CommentLine" ? "line" : "block";
    const jsxExpression = kind === "block" && /\.[jt]sx$/.test(file) && text[start - 1] === "{";
    comments.push(
      makeComment({
        file,
        text,
        raw,
        start,
        end,
        startLine,
        endLine,
        kind,
        ownLine: beforeOnLine.trim() === "",
        jsxExpression,
        jsdoc: raw.startsWith("/**") && !raw.startsWith("/***"),
        isFirstComment: comments.length === 0,
        starts,
      })
    );
  }
  return comments;
}

function extractWithRegex(file, text, extension) {
  const starts = lineStarts(text);
  const comments = [];
  const isRust = extension === ".rs";
  const blockOpen = isRust || extension === ".css" ? /\/\*/g : null;
  const masked = maskStrings(text, isRust);
  const lineRegex = /\/\/[^\n]*/g;
  const blockRegex = /\/\*[\s\S]*?\*\//g;
  const spans = [];
  for (const match of masked.matchAll(lineRegex)) {
    spans.push({ start: match.index, end: match.index + match[0].length, kind: "line" });
  }
  if (blockOpen) {
    for (const match of masked.matchAll(blockRegex)) {
      spans.push({ start: match.index, end: match.index + match[0].length, kind: "block" });
    }
  }
  spans.sort((a, b) => a.start - b.start);
  let lastEnd = -1;
  for (const span of spans) {
    if (span.start < lastEnd) continue;
    lastEnd = span.end;
    const raw = text.slice(span.start, span.end);
    const startLine = lineAt(starts, span.start);
    const endLine = lineAt(starts, Math.max(span.start, span.end - 1));
    const lineStart = starts[startLine - 1];
    const beforeOnLine = text.slice(lineStart, span.start);
    comments.push(
      makeComment({
        file,
        text,
        raw,
        start: span.start,
        end: span.end,
        startLine,
        endLine,
        kind: span.kind,
        ownLine: beforeOnLine.trim() === "",
        jsxExpression: false,
        jsdoc: span.kind === "block" && /^\/(\*\*|\/\/\/)/.test(raw),
        isFirstComment: comments.length === 0,
        starts,
      })
    );
  }
  return comments;
}

function maskStrings(text, isRust) {
  const chars = text.split("");
  let i = 0;
  while (i < chars.length) {
    const char = chars[i];
    const next = chars[i + 1];
    if (char === "/" && next === "/") {
      while (i < chars.length && chars[i] !== "\n") i += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      i += 2;
      while (i < chars.length && !(chars[i] === "*" && chars[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    const rustLifetime =
      isRust &&
      char === "'" &&
      /^[A-Za-z_][A-Za-z0-9_]*/.test(text.slice(i + 1)) &&
      !/^[A-Za-z0-9_]'/.test(text.slice(i + 1));
    const quote =
      char === '"' || (!isRust && char === "'") || (isRust && char === "'" && !rustLifetime)
        ? char
        : "";
    if (quote) {
      i += 1;
      while (i < chars.length) {
        if (chars[i] === "\\") {
          chars[i] = " ";
          chars[i + 1] = " ";
          i += 2;
          continue;
        }
        if (chars[i] === quote) break;
        if (chars[i] !== "\n") chars[i] = " ";
        i += 1;
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  return chars.join("");
}

function makeComment(input) {
  const {
    file,
    raw,
    start,
    end,
    startLine,
    endLine,
    kind,
    ownLine,
    jsxExpression,
    jsdoc,
    isFirstComment,
  } = input;
  const comment = {
    file,
    start,
    end,
    startLine,
    endLine,
    lineCount: endLine - startLine + 1,
    kind,
    ownLine,
    jsxExpression,
    jsdoc,
    text: raw,
    normalised: normaliseText(raw),
  };
  comment.exempt = isDirectiveText(raw) || isLicenseHeader(comment, isFirstComment);
  comment.exemptReason = comment.exempt
    ? isLicenseHeader(comment, isFirstComment)
      ? "license"
      : "directive"
    : undefined;
  comment.hash = commentHash(comment);
  comment.id = `${file}:${startLine}:${kind}`;
  return comment;
}

export function adjacentCode(comment) {
  const lines = comment.fileText ? comment.fileText.split("\n") : [];
  const before = [];
  for (let i = comment.startLine - 2; i >= 0 && before.length < 2; i -= 1) {
    const line = lines[i];
    if (line !== undefined && line.trim() !== "" && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
      before.push(line);
    }
  }
  const after = [];
  for (let i = comment.endLine; i < lines.length && after.length < 2; i += 1) {
    const line = lines[i];
    if (line !== undefined && line.trim() !== "" && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
      after.push(line);
    }
  }
  return { before, after };
}

function identifierWords(line) {
  const words = [];
  for (const match of line.matchAll(/[A-Za-z][A-Za-z0-9]*/g)) {
    for (const word of match[0]
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .split(/[^a-z0-9]+/)) {
      if (word.length > 2 && !STOP_WORDS.has(word)) words.push(word);
    }
  }
  return words;
}

export function looksTautological(comment) {
  const text = comment.normalised;
  if (text.length === 0) return true;
  if (/^[\s\-=*_#~+.]{3,}$/.test(text)) return true;
  if (comment.lineCount > 2) return false;
  if (text.length > 120) return false;
  const words = identifierWords(text);
  if (words.length < 2) return false;
  const codeWords = new Set(
    [...(comment.before ?? []), ...(comment.after ?? [])].flatMap(identifierWords)
  );
  const overlap = words.filter((word) => codeWords.has(word)).length / words.length;
  return overlap >= 0.75 && !DECISION_PATTERNS.some((pattern) => pattern.test(text));
}

export function classify(comment, root) {
  if (comment.exempt) {
    return { category: "exempt", confidence: 1, reasons: [comment.exemptReason] };
  }
  const text = comment.normalised;

  const excuse = EXCUSE_PATTERNS.filter((pattern) => pattern.test(text));
  if (excuse.length) {
    return { category: "excuse", confidence: 0.95, reasons: excuse.map(String) };
  }

  const stale = STALE_PATTERNS.filter((pattern) => pattern.test(text));
  for (const match of text.matchAll(
    /(?<![\w/.-])((?:src|scripts|e2e|plugins)\/[A-Za-z0-9_./-]+)/g
  )) {
    const path = match[1].replace(/[.,;:]$/, "");
    if (!existsSync(join(root, path))) {
      stale.push(new RegExp(`missing path ${path}`));
    }
  }
  if (stale.length) {
    return { category: "stale", confidence: 0.85, reasons: stale.map(String) };
  }

  const decision = DECISION_PATTERNS.filter((pattern) => pattern.test(text));
  if (decision.length) {
    return { category: "decision", confidence: 0.8, reasons: decision.map(String) };
  }

  if (looksTautological(comment)) {
    return { category: "tautology", confidence: 0.8, reasons: ["restates adjacent names"] };
  }

  if (comment.jsdoc && comment.lineCount <= 2) {
    return { category: "review", confidence: 0, reasons: ["short JSDoc needs a read"] };
  }

  if (comment.lineCount >= 6) {
    return { category: "decision", confidence: 0.5, reasons: ["long prose"] };
  }

  return { category: "review", confidence: 0, reasons: ["needs a human read"] };
}

export function buildInventory(root, files) {
  const comments = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const relativePath = relative(root, file).split(sep).join("/");
    const extracted = extractComments(relativePath, text);
    for (const comment of extracted) {
      comment.fileText = text;
      const adjacency = adjacentCode(comment);
      comment.before = adjacency.before;
      comment.after = adjacency.after;
      const verdict = classify(comment, root);
      comments.push({ ...comment, ...verdict });
    }
  }
  return comments;
}

export function categoryCounts(comments) {
  const counts = {};
  for (const comment of comments) {
    counts[comment.category] = (counts[comment.category] ?? 0) + comment.lineCount;
  }
  return counts;
}
