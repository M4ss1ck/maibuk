import { widgetShim } from "@/features/canvas/widgetShim";
import { findInlineScripts } from "@/features/canvas/widgetSplit";
import { isAppleWebKit } from "@/lib/sandbox/webkit";

const HEAD_OPEN = /<head\b[^>]*>/i;
const HTML_OPEN = /<html\b[^>]*>/i;
const LEADING_DOCTYPE = /^\s*<!doctype\b[^>]*>/i;

const CLASSIC_SCRIPT = /^(?:|(?:text|application)\/(?:javascript|ecmascript))$/i;
const TYPE_ATTR = /\stype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const TIMING_ATTR = /\s(?:defer|async)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=[\s/>])/gi;

function loadScriptsWithCors(html: string): string {
  let result = "";
  let copied = 0;
  for (const { open, body } of findInlineScripts(html)) {
    const tag = html.slice(open, body.from);
    const type = TYPE_ATTR.exec(tag);
    const declared = type?.[1] ?? type?.[2] ?? type?.[3] ?? "";
    if (!CLASSIC_SCRIPT.test(declared.trim()) || !tag.endsWith(">")) continue;
    const source = encodeURIComponent(
      html.slice(body.from, body.to).replace(/\p{Surrogate}/gu, "\uFFFD")
    );
    const attributes = tag.slice("<script".length, -1).replace(/\/$/, "").concat(" ");
    result += `${html.slice(copied, open)}<script${attributes.replace(TIMING_ATTR, "").trimEnd()} crossorigin="anonymous" src="data:text/javascript;charset=utf-8,${source}">`;
    copied = body.to;
  }
  return result + html.slice(copied);
}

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
  const author = isAppleWebKit() ? loadScriptsWithCors(html) : html;
  const at = insertionIndex(author);
  return author.slice(0, at) + injection + author.slice(at);
}
