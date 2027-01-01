import type { ParseOptions } from "@tiptap/pm/model";

const PRE_OR_TAG = /<pre\b[\s\S]*?<\/pre>|<(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const LINE_BREAK = /[\r\n]/;

const KEEP_SPACES: ParseOptions = { preserveWhitespace: true };
const COLLAPSE_SPACES: ParseOptions = {};

export function keepsStoredSpaces(html: string): boolean {
  return !LINE_BREAK.test(html) || !LINE_BREAK.test(html.replace(PRE_OR_TAG, ""));
}

export function storedHtmlParseOptions(html: string): ParseOptions {
  return keepsStoredSpaces(html) ? KEEP_SPACES : COLLAPSE_SPACES;
}
