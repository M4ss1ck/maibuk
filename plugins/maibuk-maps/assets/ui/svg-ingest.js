// @ts-check

(() => {
  // biome-ignore lint/suspicious/noRedundantUseStrict: the Frame loads this file as a classic script, not a module.
  "use strict";

  const FORBID_TAGS = ["script", "foreignObject", "style"];

  const REFERENCE_ATTRIBUTE = /(^|:)href$|^src$/i;

  const URL_REFERENCE = /url\(\s*(["']?)([^"')]*)\1\s*\)/gi;

  const PAINT_DECLARATION = /(?:^|;)\s*(fill|stroke)\s*:\s*([^;]*)/gi;

  const PAINTED_TAGS = [
    "path",
    "rect",
    "circle",
    "ellipse",
    "polygon",
    "polyline",
    "line",
    "text",
    "tspan",
    "textPath",
  ];

  const UNPAINTED = ["", "none", "transparent", "currentcolor", "inherit"];

  function isLocalReference(value) {
    return value.trim().startsWith("#");
  }

  function hasOnlyLocalUrls(value) {
    const matches = Array.from(value.matchAll(URL_REFERENCE));
    if (matches.length === 0) return false;
    return matches.every((match) => isLocalReference(match[2]));
  }

  function scrubAttributes(element) {
    for (const name of Array.from(element.getAttributeNames())) {
      if (/^on/i.test(name)) {
        element.removeAttribute(name);
        continue;
      }
      const value = element.getAttribute(name) ?? "";
      if (REFERENCE_ATTRIBUTE.test(name)) {
        if (!isLocalReference(value)) element.removeAttribute(name);
        continue;
      }
      if (/url\(/i.test(value) && !hasOnlyLocalUrls(value)) element.removeAttribute(name);
    }
  }

  function paintsOf(element) {
    const declared = {};
    for (const match of (element.getAttribute("style") ?? "").matchAll(PAINT_DECLARATION)) {
      declared[match[1].toLowerCase()] = match[2].trim();
    }
    const defaultFill = element.localName === "line" ? "none" : "black";
    return [
      declared.fill ?? element.getAttribute("fill") ?? defaultFill,
      declared.stroke ?? element.getAttribute("stroke") ?? "none",
    ];
  }

  function isRecolorable(root) {
    const paints = new Set();
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (!PAINTED_TAGS.includes(element.localName)) continue;
      for (const paint of paintsOf(element)) {
        const normalized = paint.trim().toLowerCase().replace(/\s+/g, " ");
        if (!UNPAINTED.includes(normalized)) paints.add(normalized);
        if (paints.size > 1) return false;
      }
    }
    return true;
  }

  function sanitizeSvg(text, purify) {
    if (typeof text !== "string" || text === "") return null;
    const callable = typeof purify === "function" || typeof purify === "object";
    if (!callable || purify === null || typeof purify.sanitize !== "function") return null;
    const clean = purify.sanitize(text, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS,
      KEEP_CONTENT: true,
    });
    if (typeof clean !== "string" || clean === "") return null;
    const doc = new DOMParser().parseFromString(clean, "image/svg+xml");
    const root = doc.documentElement;
    if (root === null || root.localName !== "svg") return null;
    for (const element of [root, ...root.querySelectorAll("*")]) scrubAttributes(element);
    return {
      svg: new XMLSerializer().serializeToString(root),
      recolorable: isRecolorable(root),
    };
  }

  globalThis.maibukSvgIngest = { FORBID_TAGS, sanitizeSvg };
})();
