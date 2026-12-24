import { afterEach, describe, expect, it, vi } from "vitest";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import { widgetShim } from "@/features/canvas/widgetShim";

const CSP = "default-src 'none'";
const TOKENS = { "--maibuk-color-primary": "red" };
const STORAGE = {};

function injection(
  tokens: Record<string, string> = TOKENS,
  csp: string = CSP,
  storage: Record<string, string> = STORAGE
): string {
  const json = JSON.stringify(tokens).replaceAll("<", "\\u003c");
  const storageJson = JSON.stringify(storage).replaceAll("<", "\\u003c");
  return `<meta http-equiv="Content-Security-Policy" content="${csp}"><script>(${widgetShim.toString()})(window, ${json}, ${storageJson});</script>`;
}

describe("buildWidgetDocument()", () => {
  it("injects right after the first <head> open tag", () => {
    expect(buildWidgetDocument("<head></head>", CSP, TOKENS)).toBe(`<head>${injection()}</head>`);
  });

  it("matches <head> case-insensitively and with attributes, but not <header>", () => {
    expect(buildWidgetDocument("<HTML><HEAD lang=en></HEAD></HTML>", CSP, TOKENS)).toBe(
      `<HTML><HEAD lang=en>${injection()}</HEAD></HTML>`
    );
    expect(buildWidgetDocument("<header>Hi</header>", CSP, TOKENS)).toBe(
      `${injection()}<header>Hi</header>`
    );
  });

  it("injects right after the <html> tag when there is no head", () => {
    expect(buildWidgetDocument("<html><body>x</body></html>", CSP, TOKENS)).toBe(
      `<html>${injection()}<body>x</body></html>`
    );
  });

  it("injects right after a leading doctype when there is no head or html", () => {
    expect(buildWidgetDocument("<!doctype html>content", CSP, TOKENS)).toBe(
      `<!doctype html>${injection()}content`
    );
    expect(buildWidgetDocument("  <!DOCTYPE html>content", CSP, TOKENS)).toBe(
      `  <!DOCTYPE html>${injection()}content`
    );
  });

  it("injects at the very start when there is no head, html or doctype", () => {
    expect(buildWidgetDocument("plain", CSP, TOKENS)).toBe(`${injection()}plain`);
    expect(buildWidgetDocument("", CSP, TOKENS)).toBe(injection());
  });

  it("places the injection before any author script", () => {
    const html = "<!doctype html><html><head><script>author()</script></head><body></body></html>";
    const result = buildWidgetDocument(html, CSP, TOKENS);
    expect(result.indexOf(injection())).toBeLessThan(result.indexOf("<script>author()"));
  });

  it("cannot be ended early by a token containing </script>", () => {
    const tokens = { "--x": "</script><script>alert(1)</script>" };
    const result = buildWidgetDocument("<head></head>", CSP, tokens);
    expect(result).not.toContain("</script><script>alert(1)");
    expect(result).toContain("\\u003c/script>\\u003cscript>alert(1)\\u003c/script>");
    expect(result.match(/<\/script>/g)).toHaveLength(1);
  });

  it("injects the storage bag with the same escaping as tokens", () => {
    const storage = { "--x": "</script><script>alert(1)</script>" };
    const result = buildWidgetDocument("<head></head>", CSP, TOKENS, storage);

    expect(result).toBe(`<head>${injection(TOKENS, CSP, storage)}</head>`);
    expect(result).not.toContain("</script><script>alert(1)");
    expect(result).toContain("\\u003c/script>\\u003cscript>alert(1)\\u003c/script>");
    expect(result.match(/<\/script>/g)).toHaveLength(1);
  });

  it("leaves every other author byte untouched", () => {
    const html = [
      "<!doctype html>\r\n",
      '<html lang="en">\r\n',
      "<head>\r\n",
      '<meta charset="utf-8">\r\n',
      "</head>\r\n",
      "<body> café ☕ </body>\r\n",
      "</html>\r\n",
    ].join("");
    const result = buildWidgetDocument(html, CSP, TOKENS);
    const at = result.indexOf(injection());
    expect(at).toBeGreaterThanOrEqual(0);
    expect(result.slice(0, at) + result.slice(at + injection().length)).toBe(html);
  });
});

describe("author scripts on WebKit, which mutes an inline script's errors", () => {
  const WEBKIT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const CHROMIUM = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36";
  const NONE = { network: false, forms: false, modals: false, popups: false, downloads: false };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function build(userAgent: string, html: string): string {
    vi.stubGlobal("navigator", { userAgent });
    return buildWidgetDocument(html, CSP, TOKENS).replace(injection(), "");
  }

  const dataSrc = (code: string) =>
    `crossorigin="anonymous" src="data:text/javascript;charset=utf-8,${encodeURIComponent(code)}"`;

  it("loads each inline script with CORS from a data: URL, keeping its code and order", () => {
    const html = '<script>a("#%")</script><p></p><script type="text/javascript" defer>b()</script>';
    expect(build(WEBKIT, html)).toBe(
      `<script ${dataSrc('a("#%")')}></script><p></p><script type="text/javascript" ${dataSrc("b()")}></script>`
    );
    expect(build(WEBKIT, "<script async>c()</script>")).toBe(`<script ${dataSrc("c()")}></script>`);
  });

  it("leaves modules, data blocks, external scripts and commented-out scripts as written", () => {
    const html =
      '<script type="module">e()</script><script type="application/json">{}</script><script src="https://x.test/a.js"></script><!--<script>d()</script>-->';
    expect(build(WEBKIT, html)).toBe(html);
  });

  it("changes nothing on Chromium", () => {
    const html = "<script>a()</script>";
    expect(build(CHROMIUM, html)).toBe(html);
    expect(buildWidgetSandbox(NONE).csp).not.toMatch(/script-src[^;]*data:/);
  });

  it("allows data: scripts in the WebKit sandbox's policy, with or without network", () => {
    vi.stubGlobal("navigator", { userAgent: WEBKIT });
    expect(buildWidgetSandbox(NONE).csp).toMatch(/script-src[^;]*data:/);
    expect(buildWidgetSandbox({ ...NONE, network: true }).csp).toMatch(/script-src[^;]*data:/);
  });
});
