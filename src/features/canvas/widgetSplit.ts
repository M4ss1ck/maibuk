/**
 * Finds and rewrites the CSS and JS bodies of a Canvas Widget's HTML document.
 */

/** One editable part of a Canvas Widget document. */
export type WidgetPart = "css" | "js";

/** Offsets of a part's body, between the open tag's ">" and its closing tag. */
export type PartRange = { from: number; to: number };

const STYLE_OPEN = /<style(?=[\s/>])/gi;
const SCRIPT_OPEN = /<script(?=[\s/>])/gi;
const STYLE_CLOSE = /<\/style(?=[\s/>])/gi;
const SCRIPT_CLOSE = /<\/script(?=[\s/>])/gi;
const HEAD_OPEN = /<head(?=[\s/>])/gi;
const HEAD_CLOSE = /<\/head(?=[\s/>])/gi;
const HTML_OPEN = /<html(?=[\s/>])/gi;
const BODY_CLOSE = /<\/body(?=[\s/>])/gi;
const SRC_ATTR = /\ssrc(?=[\s=/>])/i;

type Scan = {
  style: PartRange | null;
  script: PartRange | null;
  headOpenEnd: number | null;
  headCloseAt: number | null;
  htmlOpenEnd: number | null;
  bodyCloseAt: number | null;
};

function matchHere(re: RegExp, doc: string, at: number): boolean {
  re.lastIndex = at;
  const match = re.exec(doc);
  return match !== null && match.index === at;
}

function matchAfter(re: RegExp, doc: string, from: number): RegExpExecArray | null {
  re.lastIndex = from;
  return re.exec(doc);
}

function openTagEnd(doc: string, at: number): number {
  const gt = doc.indexOf(">", at);
  return gt === -1 ? doc.length : gt + 1;
}

/** The one left-to-right pass: comments skipped, style/script bodies raw. */
function scan(doc: string): Scan {
  const found: Scan = {
    style: null,
    script: null,
    headOpenEnd: null,
    headCloseAt: null,
    htmlOpenEnd: null,
    bodyCloseAt: null,
  };
  let i = 0;
  while (i < doc.length) {
    if (doc.startsWith("<!--", i)) {
      const end = doc.indexOf("-->", i + 4);
      i = end === -1 ? doc.length : end + 3;
      continue;
    }
    if (matchHere(STYLE_OPEN, doc, i)) {
      const from = openTagEnd(doc, i);
      const close = matchAfter(STYLE_CLOSE, doc, from);
      if (found.style === null)
        found.style = { from, to: close === null ? doc.length : close.index };
      i = close === null ? doc.length : close.index + close[0].length;
      continue;
    }
    if (matchHere(SCRIPT_OPEN, doc, i)) {
      const tagEnd = openTagEnd(doc, i);
      const close = matchAfter(SCRIPT_CLOSE, doc, tagEnd);
      if (!SRC_ATTR.test(doc.slice(i, tagEnd))) {
        found.script = { from: tagEnd, to: close === null ? doc.length : close.index };
      }
      i = close === null ? doc.length : close.index + close[0].length;
      continue;
    }
    if (matchHere(HEAD_OPEN, doc, i)) {
      if (found.headOpenEnd === null) found.headOpenEnd = openTagEnd(doc, i);
      i = openTagEnd(doc, i);
      continue;
    }
    if (matchHere(HEAD_CLOSE, doc, i)) {
      if (found.headCloseAt === null) found.headCloseAt = i;
      i += 6; // "</head".length
      continue;
    }
    if (matchHere(HTML_OPEN, doc, i)) {
      if (found.htmlOpenEnd === null) found.htmlOpenEnd = openTagEnd(doc, i);
      i = openTagEnd(doc, i);
      continue;
    }
    if (matchHere(BODY_CLOSE, doc, i)) {
      found.bodyCloseAt = i;
      i += 6; // "</body".length
      continue;
    }
    i++;
  }
  return found;
}

/** Finds the body ranges of the first CSS part and the last inline JS part. */
export function findWidgetParts(doc: string): { css: PartRange | null; js: PartRange | null } {
  const found = scan(doc);
  return { css: found.style, js: found.script };
}

/** Reads a part's body, or "" when the part is absent. */
export function readWidgetPart(doc: string, part: WidgetPart): string {
  const found = scan(doc);
  const range = part === "css" ? found.style : found.script;
  return range === null ? "" : doc.slice(range.from, range.to);
}

/** Replaces a part's body, or inserts a new part when it is absent. */
export function writeWidgetPart(doc: string, part: WidgetPart, text: string): string {
  const found = scan(doc);
  if (part === "css") {
    if (found.style !== null) {
      return doc.slice(0, found.style.from) + text + doc.slice(found.style.to);
    }
    if (text === "") return doc;
    const element = `<style>${text}</style>`;
    if (found.headCloseAt !== null) {
      return doc.slice(0, found.headCloseAt) + element + doc.slice(found.headCloseAt);
    }
    if (found.headOpenEnd !== null) {
      return doc.slice(0, found.headOpenEnd) + element + doc.slice(found.headOpenEnd);
    }
    if (found.htmlOpenEnd !== null) {
      const head = `<head>${element}</head>`;
      return doc.slice(0, found.htmlOpenEnd) + head + doc.slice(found.htmlOpenEnd);
    }
    return element + doc;
  }
  if (found.script !== null) {
    return doc.slice(0, found.script.from) + text + doc.slice(found.script.to);
  }
  if (text === "") return doc;
  const element = `<script>${text}</script>`;
  if (found.bodyCloseAt !== null) {
    return doc.slice(0, found.bodyCloseAt) + element + doc.slice(found.bodyCloseAt);
  }
  return doc + element;
}
