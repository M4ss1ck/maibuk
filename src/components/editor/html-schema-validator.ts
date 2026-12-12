import type { Diagnostic, linter as linterFn } from "@codemirror/lint";
import type { EditorView } from "@codemirror/view";

type HtmlDiagnostic = Pick<Diagnostic, "from" | "to" | "severity" | "message">;

type HtmlTag = {
  fullMatch: string;
  tagName: string;
  pos: number;
  isClosing: boolean;
};

function isAsciiLetter(char: string): boolean {
  return (char >= "a" && char <= "z") || (char >= "A" && char <= "Z");
}

function isAsciiAlphaNumeric(char: string): boolean {
  return isAsciiLetter(char) || (char >= "0" && char <= "9");
}

function scanHtmlTags(html: string): HtmlTag[] {
  const tags: HtmlTag[] = [];
  let index = 0;

  while (index < html.length) {
    if (html.startsWith("<!--", index)) {
      const commentEnd = html.indexOf("-->", index + 4);
      if (commentEnd === -1) break;
      index = commentEnd + 3;
      continue;
    }

    if (html[index] !== "<") {
      index += 1;
      continue;
    }

    let cursor = index + 1;
    const isClosing = html[cursor] === "/";
    if (isClosing) cursor += 1;

    if (cursor >= html.length || !isAsciiLetter(html[cursor])) {
      index += 1;
      continue;
    }

    const nameStart = cursor;
    while (cursor < html.length && isAsciiAlphaNumeric(html[cursor])) {
      cursor += 1;
    }
    const tagName = html.slice(nameStart, cursor).toLowerCase();

    let quote: string | null = null;
    let tagEnd = -1;
    while (cursor < html.length) {
      const char = html[cursor];
      if (quote !== null) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === ">") {
        tagEnd = cursor;
        break;
      }
      cursor += 1;
    }

    if (tagEnd === -1) break;

    tags.push({
      fullMatch: html.slice(index, tagEnd + 1),
      tagName,
      pos: index,
      isClosing,
    });
    index = tagEnd + 1;
  }

  return tags;
}

export function validateHtml(html: string): HtmlDiagnostic[] {
  if (!html.trim()) return [];

  const diagnostics: HtmlDiagnostic[] = [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const parserErrors = doc.querySelectorAll("parsererror");

  if (parserErrors.length > 0) {
    diagnostics.push({
      from: 0,
      to: Math.min(html.length, 50),
      severity: "error",
      message: parserErrors[0].textContent || "HTML parsing error",
    });
  }

  const tagStack: { tag: string; pos: number }[] = [];
  const selfClosing = new Set([
    "br",
    "hr",
    "img",
    "input",
    "meta",
    "link",
    "area",
    "base",
    "col",
    "embed",
    "source",
    "track",
    "wbr",
  ]);

  const autoClosing = new Set([
    "p",
    "li",
    "td",
    "th",
    "tr",
    "thead",
    "tbody",
    "tfoot",
    "dt",
    "dd",
    "option",
    "optgroup",
    "colgroup",
    "caption",
    "rt",
    "rp",
  ]);

  for (const { fullMatch, tagName, pos, isClosing } of scanHtmlTags(html)) {
    if (selfClosing.has(tagName) || fullMatch.endsWith("/>")) {
      continue;
    }

    if (isClosing) {
      const lastOpen = tagStack[tagStack.length - 1];
      if (lastOpen && lastOpen.tag === tagName) {
        tagStack.pop();
      } else if (lastOpen) {
        diagnostics.push({
          from: pos,
          to: pos + fullMatch.length,
          severity: "error",
          message: `Unexpected closing tag </${tagName}>, expected </${lastOpen.tag}>`,
        });
      }
    } else {
      if (autoClosing.has(tagName)) {
        const lastOpen = tagStack[tagStack.length - 1];
        if (lastOpen && lastOpen.tag === tagName) {
          tagStack.pop();
          diagnostics.push({
            from: pos,
            to: pos + fullMatch.length,
            severity: "warning",
            message: `<${tagName}> implicitly closes previous <${tagName}>`,
          });
        }
      }
      tagStack.push({ tag: tagName, pos });
    }
  }

  for (const unclosed of tagStack) {
    diagnostics.push({
      from: unclosed.pos,
      to: Math.min(unclosed.pos + unclosed.tag.length + 2, html.length),
      severity: "error",
      message: `Unclosed tag <${unclosed.tag}>`,
    });
  }

  return diagnostics;
}

export function createHtmlLinter(linter: typeof linterFn) {
  return linter(
    (view: EditorView): Diagnostic[] => {
      return validateHtml(view.state.doc.toString());
    },
    { delay: 300 }
  );
}
