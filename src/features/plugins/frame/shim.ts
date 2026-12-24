import { SANDBOX_BASE_CSP_DIRECTIVES, buildCsp } from "@/lib/sandbox/csp";
import { hostDocument } from "@/lib/sandbox/document";

export const FRAME_CSP = buildCsp({
  ...SANDBOX_BASE_CSP_DIRECTIVES,
  "script-src": `${SANDBOX_BASE_CSP_DIRECTIVES["script-src"]} 'wasm-unsafe-eval'`,
});

export const FRAME_LOAD_MESSAGE = { kind: "frame-load" } as const;
export const FRAME_THEME_MESSAGE = { kind: "frame-theme" } as const;
export const FRAME_HOST_FOCUS_MESSAGE = { kind: "frame-host-focus" } as const;
export const FRAME_READY_MESSAGE = { kind: "frame-ready" } as const;

export const FRAME_FULLSCREEN_MESSAGE = "frame-fullscreen";
export const FRAME_FULLSCREEN_STATE_MESSAGE = "frame-fullscreen-state";

export const FRAME_KEY_MESSAGE = "frame-key";

export function frameShim(win: Window): void {
  // biome-ignore lint/suspicious/noRedundantUseStrict: serialized into a classic <script>, not redundant there.
  "use strict";
  const parent = win.parent;
  const doc = win.document;
  let blobUrls = new Map<string, string>();
  let loaded = false;

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
  }

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tagName = target.tagName;
    if (tagName === "INPUT") {
      const type = (target as HTMLInputElement).type;
      return ["checkbox", "button", "submit", "reset", "color", "file"].indexOf(type) === -1;
    }
    if (tagName === "TEXTAREA" || tagName === "SELECT") return true;
    return Boolean(target.closest("[contenteditable='true']"));
  }

  function isInline(reference: string): boolean {
    return reference.startsWith("data:") || reference.startsWith("#");
  }

  function resolvePath(fromPath: string, specifier: string): string | null {
    const segments = fromPath.split("/").slice(0, -1);
    for (const part of specifier.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") {
        if (segments.length === 0) return null;
        segments.pop();
        continue;
      }
      segments.push(part);
    }
    return segments.length === 0 ? null : segments.join("/");
  }

  function blobUrlFor(fromPath: string, reference: string): string | null {
    if (reference === "" || isInline(reference)) return null;
    if (reference.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(reference)) return null;
    const target = resolvePath(fromPath, reference);
    return target === null ? null : (blobUrls.get(target) ?? null);
  }

  const urlPattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;

  function rewriteCss(css: string, cssPath: string): string {
    return css.replace(urlPattern, (match, _quote: string, reference: string) => {
      const url = blobUrlFor(cssPath, reference.trim());
      return url === null ? match : `url("${url}")`;
    });
  }

  function rewriteInlineStyle(style: string, basePath: string): string {
    const kept: string[] = [];
    for (const declaration of style.split(";")) {
      if (declaration.trim() === "") continue;
      let unresolved = false;
      const rewritten = declaration.replace(
        urlPattern,
        (match, _quote: string, reference: string) => {
          const url = blobUrlFor(basePath, reference.trim());
          if (url === null) {
            unresolved = true;
            return match;
          }
          return `url("${url}")`;
        }
      );
      if (!unresolved) kept.push(rewritten);
    }
    return kept.join(";");
  }

  function rewriteReference(element: Element, attribute: string, basePath: string): void {
    const reference = element.getAttribute(attribute);
    if (reference === null || isInline(reference)) return;
    const url = blobUrlFor(basePath, reference);
    if (url === null) element.removeAttribute(attribute);
    else element.setAttribute(attribute, url);
  }

  function decode(bytes: unknown): string {
    return new TextDecoder().decode(bytes as ArrayBufferView);
  }

  function adopt(source: HTMLElement, target: HTMLElement): void {
    for (const child of Array.from(source.childNodes)) {
      if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === "script") {
        const original = child as Element;
        const script = doc.createElement("script");
        for (const attribute of Array.from(original.attributes)) {
          script.setAttribute(attribute.name, attribute.value);
        }
        script.textContent = original.textContent;
        script.async = false;
        target.appendChild(script);
      } else {
        target.appendChild(doc.importNode(child, true));
      }
    }
  }

  function rewriteHtml(htmlPath: string, html: string): void {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    for (const element of parsed.querySelectorAll("script[src]")) {
      rewriteReference(element, "src", htmlPath);
    }
    for (const element of parsed.querySelectorAll('link[rel="stylesheet"]')) {
      rewriteReference(element, "href", htmlPath);
    }
    for (const element of parsed.querySelectorAll(
      "img[src], source[src], video[src], audio[src]"
    )) {
      rewriteReference(element, "src", htmlPath);
    }
    for (const element of parsed.querySelectorAll("[style]")) {
      const style = element.getAttribute("style");
      if (style !== null) element.setAttribute("style", rewriteInlineStyle(style, htmlPath));
    }
    adopt(parsed.head, doc.head);
    adopt(parsed.body, doc.body);
  }

  function applyTokens(value: unknown): void {
    if (!isRecord(value)) return;
    for (const [name, raw] of Object.entries(value)) {
      if (typeof raw === "string") doc.documentElement.style.setProperty(name, raw);
    }
  }

  function createUrls(files: unknown[]): Map<string, string> {
    const urls = new Map<string, string>();
    for (const file of files) {
      if (!isRecord(file) || typeof file.path !== "string") continue;
      const type = typeof file.type === "string" ? file.type : "";
      urls.set(file.path, URL.createObjectURL(new Blob([file.bytes as BlobPart], { type })));
    }
    return urls;
  }

  function load(event: MessageEvent, message: Record<string, unknown>): void {
    const htmlPath = typeof message.html === "string" ? message.html : "";
    const files = Array.isArray(message.files) ? message.files : [];
    blobUrls = createUrls(files);
    for (const file of files) {
      if (!isRecord(file) || typeof file.path !== "string" || file.type !== "text/css") continue;
      const previous = blobUrls.get(file.path);
      if (previous !== undefined) URL.revokeObjectURL(previous);
      const rewritten = rewriteCss(decode(file.bytes), file.path);
      blobUrls.set(file.path, URL.createObjectURL(new Blob([rewritten], { type: "text/css" })));
    }
    applyTokens(message.tokens);
    const port = event.ports.length > 0 ? event.ports[0] : null;
    Object.defineProperty(win, "maibuk", {
      value: Object.freeze({ port }),
      writable: false,
      enumerable: true,
      configurable: false,
    });
    const htmlFile = files.find((file) => isRecord(file) && file.path === htmlPath);
    if (isRecord(htmlFile)) rewriteHtml(htmlPath, decode(htmlFile.bytes));
    parent.postMessage({ kind: "frame-ready" }, "*");
  }

  win.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== parent) return;
    const message = event.data;
    if (!isRecord(message)) return;
    if (message.kind === "frame-theme") {
      applyTokens(message.tokens);
      return;
    }
    if (message.kind === "frame-host-focus") {
      if (doc.hasFocus()) return;
      const active = doc.activeElement as HTMLElement | null;
      if (active !== null && active !== doc.body && typeof active.blur === "function") {
        active.blur();
      }
      return;
    }
    if (message.kind !== "frame-load" || loaded) return;
    loaded = true;
    load(event, message);
  });

  win.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    parent.postMessage(
      {
        kind: "frame-key",
        key: event.key,
        code: event.code,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        repeat: event.repeat,
        typing: isTypingTarget(event.target),
      },
      "*"
    );
  });
}

export const FRAME_DOCUMENT = hostDocument(
  FRAME_CSP,
  `<script>
(${frameShim.toString()})(window);
</script>`
);
