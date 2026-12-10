import type { PasteRuleTarget } from "@/features/settings/types";

const KNOWN_TAGS = new Set([
  "a",
  "abbr",
  "address",
  "article",
  "aside",
  "b",
  "blockquote",
  "br",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "font",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "i",
  "img",
  "ins",
  "kbd",
  "li",
  "main",
  "mark",
  "nav",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "section",
  "small",
  "span",
  "strike",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([^)]*\))$/i;
const IDENTIFIER_RE = /^[a-z][\w-]*$/i;

export function inferPasteRuleFromSelection(
  raw: string
): { target: PasteRuleTarget; value: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const htmlStyleRule = buildHtmlStyleRule(trimmed);
  if (htmlStyleRule) {
    return { target: "styleDeclaration", value: htmlStyleRule };
  }

  const inlineStyle = extractInlineStyle(trimmed);
  if (inlineStyle) {
    return {
      target: "styleDeclaration",
      value: normalizeDeclarationBlock(inlineStyle),
    };
  }

  const value = trimmed;
  if (COLOR_RE.test(value)) {
    return { target: "textColor", value };
  }

  if (value.startsWith(".") && IDENTIFIER_RE.test(value.slice(1))) {
    return { target: "cssClass", value: value.slice(1) };
  }

  if (/[\s>+~[#:.]/.test(value)) {
    return { target: "cssSelector", value };
  }

  if (KNOWN_TAGS.has(value.toLowerCase())) {
    return { target: "tag", value };
  }

  return { target: "cssClass", value };
}

function buildHtmlStyleRule(text: string): string | null {
  const blocks: string[] = [];
  const seen = new Set<string>();
  const attrRe =
    /<?\s*([a-z][\w-]*)\b(?=[^<>]*\bstyle\s*=)[^<>]*\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gis;

  for (const match of text.matchAll(attrRe)) {
    const tag = match[1].toLowerCase();
    const style = (match[2] ?? match[3] ?? "").trim();
    if (!style) continue;
    const block = `${tag} { ${normalizeDeclarationBlock(style)} }`;
    if (seen.has(block)) continue;
    seen.add(block);
    blocks.push(block);
  }

  return blocks.length > 0 ? blocks.join("\n") : null;
}

function extractInlineStyle(text: string): string | null {
  const attrMatch = text.match(/^style\s*=\s*(.*)$/is);
  if (attrMatch) {
    let body = attrMatch[1].trim();
    const quote = body[0];
    if ((quote === '"' || quote === "'") && body.endsWith(quote)) {
      body = body.slice(1, -1);
    }
    body = body.trim();
    return body || null;
  }

  if (text.includes(";") && /^[a-z-]+\s*:\s*\S/i.test(text)) {
    return text;
  }
  return null;
}

function normalizeDeclarationBlock(style: string): string {
  const declarations = style
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean);
  return declarations.length > 0 ? `${declarations.join("; ")};` : style.trim();
}
