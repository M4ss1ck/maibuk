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
  const json = JSON.stringify(tokens).replaceAll("<", "\\u003c");
  const storageJson = JSON.stringify(storage ?? {}).replaceAll("<", "\\u003c");
  const injection = `<meta http-equiv="Content-Security-Policy" content="${csp}"><script>(${widgetShim.toString()})(window, ${json}, ${storageJson});</script>`;
  const at = insertionIndex(html);
  return html.slice(0, at) + injection + html.slice(at);
}
