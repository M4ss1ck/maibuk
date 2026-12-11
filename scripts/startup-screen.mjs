#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LOGO_SOURCE = "src/components/icons/MaibukLogo.tsx";
export const CSS_SOURCE = "src/index.css";
export const BOOT_SCRIPT_SOURCE = "src/features/theme/boot-theme-script.js";
export const LOCALE_SOURCE = "src/locales/en.json";

export const SCREEN_TOKENS = ["--color-background", "--color-primary"];

export const ENTRANCE_KEYFRAMES = "logo-entrance";

export const ENTRANCE_RULE = ".loading-entrance";

export const STARTUP_ENTRANCE_KEYFRAMES = "startup-logo-entrance";

const ROOT_MARKER = /<div\s+id="root"\s*><\/div>/;

function fail(message) {
  throw new Error(`startup-screen: ${message}`);
}

function blockBody(css, header, label) {
  const match = header.exec(css);
  if (!match) fail(`no ${label} block found`);
  const open = css.indexOf("{", match.index);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return fail(`unterminated ${label} block`);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function tokenValue(body, token, label) {
  const match = new RegExp(`${escapeRegExp(token)}\\s*:\\s*([^;]+);`).exec(body);
  if (!match) fail(`${token} is missing from the ${label} block in ${CSS_SOURCE}`);
  return match[1].trim();
}

export function extractLogoSvg(tsxSource) {
  const viewBox = /\bviewBox="([^"]+)"/.exec(tsxSource)?.[1];
  if (!viewBox) fail(`no viewBox in ${LOGO_SOURCE}`);
  const fillRule = /\bfillRule="([^"]+)"/.exec(tsxSource)?.[1];
  if (!fillRule) fail(`no fillRule in ${LOGO_SOURCE}`);
  const d = /<path\b[^>]*\sd="([^"]+)"/.exec(tsxSource)?.[1];
  if (!d) fail(`no <path d="..."> in ${LOGO_SOURCE}`);
  return { viewBox, fillRule, d };
}

export function extractTokenDefaults(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const light = blockBody(source, /@theme\s*\{/, "@theme");
  const dark = blockBody(source, /\.dark\s*\{/, ".dark");
  return {
    light: Object.fromEntries(
      SCREEN_TOKENS.map((token) => [token, tokenValue(light, token, "@theme")])
    ),
    dark: Object.fromEntries(
      SCREEN_TOKENS.map((token) => [token, tokenValue(dark, token, ".dark")])
    ),
  };
}

export function extractKeyframes(css, name) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return blockBody(
    source,
    new RegExp(`@keyframes\\s+${escapeRegExp(name)}\\s*\\{`),
    `@keyframes ${name}`
  ).trim();
}

export function extractRuleDeclaration(css, selector, property) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const body = blockBody(source, new RegExp(`${escapeRegExp(selector)}\\s*\\{`), selector);
  const match = new RegExp(`(?:^|[;{])\\s*${escapeRegExp(property)}\\s*:\\s*([^;]+);`).exec(body);
  if (!match) fail(`${property} is missing from the ${selector} rule in ${CSS_SOURCE}`);
  return match[1].trim();
}

export function startupEntranceAnimation(css) {
  const animation = extractRuleDeclaration(css, ENTRANCE_RULE, "animation");
  const swapped = animation.replace(
    new RegExp(`^${escapeRegExp(ENTRANCE_KEYFRAMES)}(?![\\w-])`),
    STARTUP_ENTRANCE_KEYFRAMES
  );
  if (swapped === animation) {
    fail(
      `the ${ENTRANCE_RULE} animation in ${CSS_SOURCE} does not start with @keyframes ${ENTRANCE_KEYFRAMES}`
    );
  }
  return swapped;
}

export function renderStartupScreen({ logo, tokens, keyframes, animation, bootScript, status }) {
  const lightBackground = tokens.light["--color-background"];
  const darkBackground = tokens.dark["--color-background"];
  const lightPrimary = tokens.light["--color-primary"];
  const darkPrimary = tokens.dark["--color-primary"];

  const style = [
    `html,body{margin:0;background-color:var(--color-background,${lightBackground})}`,
    `.dark,.dark body{background-color:var(--color-background,${darkBackground})}`,
    `html[data-booting] body{transition:none!important}`,
    `#startup-screen{display:flex;align-items:center;justify-content:center;height:100dvh;background-color:var(--color-background,${lightBackground})}`,
    `.dark #startup-screen{background-color:var(--color-background,${darkBackground})}`,
    `#startup-screen svg{width:5rem;height:5rem;color:var(--color-primary,${lightPrimary});animation:${animation}}`,
    `.dark #startup-screen svg{color:var(--color-primary,${darkPrimary})}`,
    `@keyframes ${STARTUP_ENTRANCE_KEYFRAMES}{${keyframes.replace(/\s+/g, " ")}}`,
    `@media (prefers-reduced-motion: reduce){#startup-screen svg{animation:none;opacity:1}}`,
    `.startup-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}`,
  ].join("");

  const head = `<style>${style}</style><script>${bootScript}</script>`;

  const root =
    `<div id="startup-screen">` +
    `<svg aria-hidden="true" fill="currentColor" fill-rule="${logo.fillRule}" viewBox="${logo.viewBox}" xmlns="http://www.w3.org/2000/svg">` +
    `<path d="${logo.d}"/></svg>` +
    `<span class="startup-sr-only" role="status">${escapeHtml(status)}</span>` +
    `</div>`;

  return { head, root };
}

export function applyStartupScreen(html, { head, root }) {
  const charset = /<meta\s+charset=["'][^"']*["']\s*\/?>/i.exec(html);
  if (!charset) fail("index.html has no <meta charset> to insert the startup screen after");
  let out = html.replace(charset[0], () => `${charset[0]}\n  ${head}`);

  if (!/<html\b/.test(out)) fail("index.html has no <html> tag to mark as booting");
  out = out.replace(/<html\b/, () => "<html data-booting");

  const rootTag = ROOT_MARKER.exec(out);
  if (!rootTag) fail('index.html has no empty <div id="root"></div> to fill');

  return out.replace(ROOT_MARKER, () => `<div id="root">${root}</div>`);
}

function startupStatus(root) {
  const messages = JSON.parse(readFileSync(join(root, LOCALE_SOURCE), "utf8"));
  const status = messages?.startup?.loading;
  if (typeof status !== "string" || status.length === 0) {
    fail(`no startup.loading string in ${LOCALE_SOURCE}`);
  }
  return status;
}

export function startupScreenPlugin({ root }) {
  return {
    name: "maibuk-startup-screen",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const logo = extractLogoSvg(readFileSync(join(root, LOGO_SOURCE), "utf8"));
        const css = readFileSync(join(root, CSS_SOURCE), "utf8");
        const parts = renderStartupScreen({
          logo,
          tokens: extractTokenDefaults(css),
          keyframes: extractKeyframes(css, ENTRANCE_KEYFRAMES),
          animation: startupEntranceAnimation(css),
          bootScript: readFileSync(join(root, BOOT_SCRIPT_SOURCE), "utf8"),
          status: startupStatus(root),
        });
        return applyStartupScreen(html, parts);
      },
    },
  };
}
