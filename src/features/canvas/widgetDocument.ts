/**
 * Injects the Widget shim and CSP into an author's HTML. Only the injection is
 * added; every author byte is copied verbatim around it. The shim goes after
 * the first usable open tag, or at the very start for a fragment.
 */

import { widgetShim } from "@/features/canvas/widgetShim";

const HEAD_OPEN = /<head\b[^>]*>/i;
const HTML_OPEN = /<html\b[^>]*>/i;
const LEADING_DOCTYPE = /^\s*<!doctype\b[^>]*>/i;

function insertionIndex(html: string): number {
  for (const pattern of [HEAD_OPEN, HTML_OPEN, LEADING_DOCTYPE]) {
    const match = pattern.exec(html);
    if (match !== null) return match.index + match[0].length;
  }
  return 0;
}

export function buildWidgetDocument(
  html: string,
  csp: string,
  tokens: Record<string, string>,
  storage?: Record<string, string>
): string {
  // `\u003c` survives the HTML parser but becomes `<` when the JSON is read,
  // so neither a token nor a stored value can close the inline <script> early.
  const json = JSON.stringify(tokens).replaceAll("<", "\\u003c");
  const storageJson = JSON.stringify(storage ?? {}).replaceAll("<", "\\u003c");
  const injection = `<meta http-equiv="Content-Security-Policy" content="${csp}"><script>(${widgetShim.toString()})(window, ${json}, ${storageJson});</script>`;
  const at = insertionIndex(html);
  return html.slice(0, at) + injection + html.slice(at);
}
