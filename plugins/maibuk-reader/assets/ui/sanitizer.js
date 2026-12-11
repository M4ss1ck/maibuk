// @ts-check

(() => {
  // biome-ignore lint/suspicious/noRedundantUseStrict: the Frame loads this file as a classic script, not a module.
  "use strict";

  const FORBID_TAGS = [
    "script",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "applet",
    "form",
    "input",
    "button",
    "textarea",
    "select",
    "option",
    "optgroup",
    "base",
    "meta",
  ];

  const ALLOWED_URI_REGEXP = /^(?:(?:blob|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

  const EXTERNAL_PATTERN = /^(?:https?:)?\/\//i;

  const SCRIPT_PATTERN = /^(?:javascript|vbscript):/i;

  const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

  const LINE_WIDTHS = { narrow: "30em", medium: "38em", wide: "48em" };

  function isExternal(value) {
    const trimmed = value.trim();
    return EXTERNAL_PATTERN.test(trimmed) || /^https?:/i.test(trimmed);
  }

  function isScriptUrl(value) {
    return SCRIPT_PATTERN.test(value.replace(/[\u0000-\u0020]/g, ""));
  }

  function resolvePath(base, reference) {
    const trimmed = reference.trim();
    if (trimmed === "" || trimmed.startsWith("#")) return null;
    if (isExternal(trimmed) || isScriptUrl(trimmed)) return null;
    if (SCHEME_PATTERN.test(trimmed) && !/^[a-z]:[\\/]/i.test(trimmed)) return null;
    const withoutHash = trimmed.split("#")[0];
    let decoded = withoutHash;
    try {
      decoded = decodeURI(withoutHash);
    } catch {
      decoded = withoutHash;
    }
    const directory = base.slice(0, base.lastIndexOf("/") + 1);
    const segments = decoded.startsWith("/")
      ? decoded.slice(1).split("/")
      : (directory + decoded).split("/");
    const parts = [];
    for (const segment of segments) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") parts.pop();
      else parts.push(segment);
    }
    return parts.join("/");
  }

  function scrubAttribute(element, name) {
    const value = element.getAttribute(name);
    if (value === null) return;
    if (isScriptUrl(value) || isExternal(value)) {
      element.removeAttribute(name);
      return;
    }
    if (name === "srcset") {
      const kept = value
        .split(",")
        .map((candidate) => candidate.trim())
        .filter((candidate) => candidate !== "")
        .filter((candidate) => {
          const url = candidate.split(/\s+/)[0];
          return !isExternal(url) && !isScriptUrl(url);
        });
      if (kept.length === 0) element.removeAttribute("srcset");
      else element.setAttribute("srcset", kept.join(", "));
    }
  }

  function scrubCss(css) {
    return css
      .replace(/@import\s+(?:url\(\s*)?["']?([^"')\s]+)["']?\s*\)?[^;]*;?/gi, (match, url) =>
        isExternal(url) || isScriptUrl(url) ? "" : match
      )
      .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (match, _quote, url) =>
        isExternal(url) || isScriptUrl(url) ? 'url("")' : match
      );
  }

  function sanitizeDocument(doc, purify) {
    for (const element of Array.from(doc.querySelectorAll("[src], [href], [poster], [data]"))) {
      for (const name of ["src", "href", "poster", "data"]) scrubAttribute(element, name);
    }
    for (const element of Array.from(doc.querySelectorAll("[srcset]"))) {
      scrubAttribute(element, "srcset");
    }
    for (const element of Array.from(doc.querySelectorAll("image, use"))) {
      const href = element.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      if (href === null) continue;
      if (isExternal(href) || isScriptUrl(href))
        element.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
    }
    for (const element of Array.from(doc.querySelectorAll("[style]"))) {
      const style = element.getAttribute("style");
      if (style !== null) element.setAttribute("style", scrubCss(style));
    }
    for (const style of Array.from(doc.querySelectorAll("style"))) {
      if (style.textContent !== null) style.textContent = scrubCss(style.textContent);
    }
    const target = doc.body || doc.querySelector("body") || doc.documentElement;
    purify.sanitize(target, {
      IN_PLACE: true,
      FORBID_TAGS,
      ALLOWED_URI_REGEXP,
      ALLOW_DATA_ATTR: true,
      KEEP_CONTENT: true,
    });
    return doc;
  }

  function mediaTypeFor(path) {
    const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
    if (extension === "png") return "image/png";
    if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
    if (extension === "gif") return "image/gif";
    if (extension === "webp") return "image/webp";
    if (extension === "svg") return "image/svg+xml";
    if (extension === "css") return "text/css";
    if (extension === "woff") return "font/woff";
    if (extension === "woff2") return "font/woff2";
    if (extension === "ttf") return "font/ttf";
    if (extension === "otf") return "font/otf";
    return "application/octet-stream";
  }

  async function rewriteCss(css, options) {
    const pattern = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;
    const matches = [];
    let match = pattern.exec(css);
    while (match !== null) {
      matches.push(match);
      match = pattern.exec(css);
    }
    let result = css;
    for (const found of matches.reverse()) {
      const url = found[2].trim();
      let replacement = 'url("")';
      if (/^(?:data|blob):/i.test(url)) {
        replacement = found[0];
      } else {
        const path = resolvePath(options.base, url);
        if (path !== null) {
          const resolved = await options.assetUrl(path, mediaTypeFor(path));
          if (resolved !== null) replacement = `url("${resolved}")`;
        }
      }
      const start = found.index;
      result = result.slice(0, start) + replacement + result.slice(start + found[0].length);
    }
    return result;
  }

  async function rewriteDocument(doc, options) {
    const { base, assetUrl, assetText } = options;
    const targets = Array.from(
      doc.querySelectorAll("img[src], source[src], audio[src], video[src], [poster]")
    );
    for (const element of targets) {
      for (const name of ["src", "poster"]) {
        const value = element.getAttribute(name);
        if (value === null || /^(?:data|blob):/i.test(value)) continue;
        const path = resolvePath(base, value);
        if (path === null) {
          element.removeAttribute(name);
          continue;
        }
        const resolved = await assetUrl(path, mediaTypeFor(path));
        if (resolved === null) element.removeAttribute(name);
        else element.setAttribute(name, resolved);
      }
    }
    for (const image of Array.from(doc.querySelectorAll("image"))) {
      const href = image.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      if (href === null || /^(?:data|blob):/i.test(href)) continue;
      const path = resolvePath(base, href);
      const resolved = path === null ? null : await assetUrl(path, mediaTypeFor(path));
      if (resolved === null) image.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
      else image.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", resolved);
    }
    for (const style of Array.from(doc.querySelectorAll("style"))) {
      if (style.textContent !== null) {
        style.textContent = await rewriteCss(style.textContent, { base, assetUrl });
      }
    }
    for (const element of Array.from(doc.querySelectorAll("[style]"))) {
      const value = element.getAttribute("style");
      if (value !== null) {
        element.setAttribute("style", await rewriteCss(value, { base, assetUrl }));
      }
    }
    for (const link of Array.from(doc.querySelectorAll('link[rel~="stylesheet"]'))) {
      const href = link.getAttribute("href");
      if (href === null) {
        link.remove();
        continue;
      }
      const path = resolvePath(base, href);
      const css = path === null ? null : await assetText(path);
      if (css === null || path === null) {
        link.remove();
        continue;
      }
      const style = doc.createElement("style");
      style.textContent = await rewriteCss(css, { base: path, assetUrl });
      link.replaceWith(style);
    }
  }

  function readingCss(settings, base, family) {
    const scale = Math.max(0.6, Math.min(2, (settings.fontSize || 100) / 100));
    const width = LINE_WIDTHS[settings.lineWidth] || LINE_WIDTHS.medium;
    const text = "var(--reading-ink, var(--maibuk-color-foreground, #1a1a1a))";
    const background = "transparent";
    const size = base ? `${Math.round(base * scale * 10) / 10}px` : `${scale}em`;
    const lineHeight = base && settings.lineHeight ? settings.lineHeight : 1.6;
    const rules = [
      ":host { display: block; height: 100%; }",
      `.reader-flow { box-sizing: border-box; max-width: ${width}; margin: 0 auto;`,
      `  color: ${text}; background: ${background}; font-size: ${size};`,
      `  line-height: ${lineHeight}; overflow-wrap: break-word; }`,
      ".reader-flow img, .reader-flow svg, .reader-flow video { max-width: 100%; height: auto; }",
      ".reader-flow a { color: inherit; text-decoration: underline; }",
      ".reader-flow .reader-search-hit { background: var(--maibuk-color-warning-bg, #fde68a); color: inherit; }",
      ".reader-flow .reader-search-hit.is-current { background: var(--maibuk-color-primary, #3b82f6); color: var(--maibuk-color-primary-foreground, #000000); }",
    ];
    if (!base) return rules.join("\n");
    const all = ".reader-flow, .reader-flow *";
    rules.push(`${all} { line-height: ${lineHeight} !important; }`);
    const hyphens = settings.hyphenation === false ? "manual" : "auto";
    rules.push(
      `${all} { -webkit-hyphens: ${hyphens} !important; hyphens: ${hyphens} !important; }`
    );
    if (settings.alignment === "left" || settings.alignment === "justify") {
      rules.push(
        `.reader-flow p, .reader-flow li, .reader-flow blockquote, .reader-flow div { text-align: ${settings.alignment} !important; }`
      );
    }
    if (family) rules.push(`${all} { font-family: ${family} !important; }`);
    if (settings.paragraphSpacing === "none") {
      rules.push(".reader-flow p { margin-block: 0 !important; }");
    } else if (settings.paragraphSpacing === "spaced") {
      rules.push(".reader-flow p { margin-block: 0 0 1em !important; text-indent: 0 !important; }");
    }
    return rules.join("\n");
  }

  const CUSTOM_STYLE_LOADS =
    /@import\b[^;]*;?|(?:-webkit-)?image-set\((?:[^()]|\([^()]*\))*\)|url\(\s*(["']?)([^"')]*)\1\s*\)/gi;

  const GROUPING_RULE = /^@(?:media|supports|layer|container|scope|document)\b/i;

  function withoutComments(text) {
    return text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
  }

  function importantCss(css) {
    let out = "";
    let segment = "";
    let rules = 0;
    const stack = [];
    for (let index = 0; index < css.length; index += 1) {
      const char = css[index];
      if (char === "/" && css[index + 1] === "*") {
        const close = css.indexOf("*/", index + 2);
        const stop = close === -1 ? css.length : close + 2;
        segment += css.slice(index, stop);
        index = stop - 1;
      } else if (char === '"' || char === "'") {
        let end = index + 1;
        while (end < css.length && css[end] !== char) end += css[end] === "\\" ? 2 : 1;
        segment += css.slice(index, end + 1);
        index = end;
      } else if (/^url\(/i.test(css.slice(index, index + 4))) {
        const close = css.indexOf(")", index);
        const stop = close === -1 ? css.length : close + 1;
        segment += css.slice(index, stop);
        index = stop - 1;
      } else if (char === "{") {
        const prelude = withoutComments(segment).trim();
        const parent = stack[stack.length - 1];
        let kind = "rule";
        if (parent === "keyframes") kind = "at";
        else if (GROUPING_RULE.test(prelude)) kind = "group";
        else if (/^@(?:-webkit-)?keyframes\b/i.test(prelude)) kind = "keyframes";
        else if (prelude.startsWith("@")) kind = "at";
        if (kind === "rule") {
          rules += 1;
          segment = segment
            .replace(/(^|[\s,>+~(])(?:html|body|:root)(?![\w-])/gi, "$1.reader-flow")
            .replace(/\.reader-flow(\s+\.reader-flow)+(?![\w-])/g, ".reader-flow");
        }
        stack.push(kind);
        out += `${segment}{`;
        segment = "";
      } else if (char === ";" || char === "}") {
        const declaration = withoutComments(segment);
        const important =
          stack[stack.length - 1] === "rule" &&
          declaration.includes(":") &&
          !/!\s*important\s*$/i.test(declaration.trim());
        out += important ? segment.replace(/\s*$/, (space) => ` !important${space}`) : segment;
        out += char;
        segment = "";
        if (char === "}") stack.pop();
      } else {
        segment += char;
      }
    }
    return { css: out + segment, rules };
  }

  function customStyle(source) {
    const removed = [];
    const scrubbed = String(source).replace(CUSTOM_STYLE_LOADS, (match, _quote, url, offset) => {
      const lower = match.toLowerCase();
      if (lower.startsWith("url(") && /^\s*data:/i.test(url)) return match;
      if (lower.includes("image-set(")) {
        const inner = match.replace(/url\(\s*(["']?)data:[^"')]*\1\s*\)|(["'])data:[^"']*\2/gi, "");
        if (!/["']|url\(/i.test(inner.slice(inner.indexOf("(") + 1))) return match;
      }
      const line = source.slice(0, offset).split("\n").length;
      removed.push({ line, start: offset, end: offset + match.length, text: match });
      if (lower.startsWith("@import")) return "";
      return lower.startsWith("url(") ? 'url("")' : "none";
    });
    if (withoutComments(scrubbed).trim() === "") return { css: "", rules: 0, removed };
    const { css, rules } = importantCss(scrubbed);
    return { css: `@layer reader-custom-style {\n${css}\n}`, rules, removed };
  }

  globalThis.ReaderSanitizer = {
    FORBID_TAGS,
    ALLOWED_URI_REGEXP,
    LINE_WIDTHS,
    isExternal,
    isScriptUrl,
    resolvePath,
    sanitizeDocument,
    rewriteDocument,
    rewriteCss,
    readingCss,
    customStyle,
    mediaTypeFor,
  };
})();
