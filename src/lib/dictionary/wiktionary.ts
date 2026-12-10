import DOMPurify from "dompurify";
import { baseLanguage, type WritingLanguage } from "@/lib/writing-language";

export function wiktionaryOrigin(language: WritingLanguage): string {
  return `https://${baseLanguage(language) ?? "en"}.wiktionary.org`;
}

export function wiktionaryPageUrl(word: string, language: WritingLanguage): string {
  return `${wiktionaryOrigin(language)}/wiki/${encodeURIComponent(word)}`;
}

export function lookupWord(word: string, language: WritingLanguage): Promise<string | null> {
  const normalized = word.trim();
  if (!normalized) return Promise.resolve(null);
  const key = `${baseLanguage(language) ?? "en"}\u0000${normalized}`;
  const cached = lookupCache.get(key);
  if (cached) return cached;
  const pending = fetchDefinition(normalized, language);
  remember(key, pending);
  pending.catch(() => {
    if (lookupCache.get(key) === pending) lookupCache.delete(key);
  });
  return pending;
}

const lookupCache = new Map<string, Promise<string | null>>();
const LOOKUP_CACHE_SIZE = 100;

function remember(key: string, pending: Promise<string | null>) {
  lookupCache.set(key, pending);
  if (lookupCache.size > LOOKUP_CACHE_SIZE) {
    const oldest = lookupCache.keys().next().value;
    if (oldest !== undefined) lookupCache.delete(oldest);
  }
}

export function clearWordLookupCache() {
  lookupCache.clear();
}

async function fetchDefinition(
  normalized: string,
  language: WritingLanguage
): Promise<string | null> {
  const html = await fetchParsedHtml(normalized, language);
  if (!html) return null;

  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.querySelector(".mw-parser-output");
  if (!body) return null;

  const pageUrl = wiktionaryPageUrl(normalized, language);
  cleanupBody(body, pageUrl);

  const sanitized = DOMPurify.sanitize(body.innerHTML, {
    FORBID_TAGS: ["script", "style"],
    FORBID_ATTR: ["style"],
    ADD_ATTR: ["target", "rel"],
  });

  return sanitized.trim() ? sanitized : null;
}

async function fetchParsedHtml(word: string, language: WritingLanguage): Promise<string | null> {
  const url = new URL(`${wiktionaryOrigin(language)}/w/api.php`);
  url.searchParams.set("action", "parse");
  url.searchParams.set("page", word);
  url.searchParams.set("prop", "text");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("redirects", "true");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");

  const response = await fetch(url.toString());
  if (!response.ok) return null;

  const data = (await response.json()) as { parse?: { text?: string } };
  return data?.parse?.text ?? null;
}

function cleanupBody(body: Element, pageUrl: string) {
  for (const el of body.querySelectorAll(".mw-editsection, .mw-empty-elt")) {
    el.remove();
  }

  for (const anchor of body.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("#")) continue;

    const absolute = resolveHref(href, pageUrl);
    if (absolute) {
      anchor.setAttribute("href", absolute);
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    } else {
      anchor.removeAttribute("href");
    }
  }

  for (const media of body.querySelectorAll("[src]")) {
    const src = media.getAttribute("src");
    if (!src) continue;
    const absolute = resolveHref(src, pageUrl);
    if (absolute) media.setAttribute("src", absolute);
    else media.removeAttribute("src");
  }
  for (const media of body.querySelectorAll("[srcset]")) {
    media.setAttribute("srcset", resolveSrcset(media.getAttribute("srcset") ?? "", pageUrl));
  }
}

function resolveSrcset(srcset: string, pageUrl: string): string {
  return srcset
    .split(/,\s+/)
    .map((candidate) => {
      const [url, ...descriptor] = candidate.trim().split(/\s+/);
      const absolute = url ? resolveHref(url, pageUrl) : null;
      return absolute ? [absolute, ...descriptor].join(" ") : null;
    })
    .filter((candidate): candidate is string => candidate !== null)
    .join(", ");
}

function resolveHref(href: string, pageUrl: string): string | null {
  try {
    return new URL(href, pageUrl).toString();
  } catch {
    return null;
  }
}
