import { prefersReducedMotion } from "@/lib/motion";

export interface SandboxThemeToken {
  readonly name: string;
  readonly source: string;
}

export const SANDBOX_THEME_TOKENS: readonly SandboxThemeToken[] = Object.freeze(
  [
    { name: "--maibuk-color-primary", source: "--color-primary" },
    { name: "--maibuk-color-primary-hover", source: "--color-primary-hover" },
    { name: "--maibuk-color-primary-foreground", source: "--color-primary-foreground" },
    { name: "--maibuk-color-primary-text", source: "--color-primary-text" },
    { name: "--maibuk-color-secondary", source: "--color-secondary" },
    { name: "--maibuk-color-background", source: "--color-background" },
    { name: "--maibuk-color-foreground", source: "--color-foreground" },
    { name: "--maibuk-color-muted", source: "--color-muted" },
    { name: "--maibuk-color-muted-foreground", source: "--color-muted-foreground" },
    { name: "--maibuk-color-border", source: "--color-border" },
    { name: "--maibuk-color-card", source: "--color-card" },
    { name: "--maibuk-color-card-foreground", source: "--color-card-foreground" },
    { name: "--maibuk-color-destructive", source: "--color-destructive" },
    { name: "--maibuk-color-destructive-hover", source: "--color-destructive-hover" },
    { name: "--maibuk-color-destructive-text", source: "--color-destructive-text" },
    { name: "--maibuk-color-success", source: "--color-success" },
    { name: "--maibuk-color-info-bg", source: "--color-info-bg" },
    { name: "--maibuk-color-info-text", source: "--color-info-text" },
    { name: "--maibuk-color-warning-bg", source: "--color-warning-bg" },
    { name: "--maibuk-color-warning-text", source: "--color-warning-text" },
    { name: "--maibuk-color-error-bg", source: "--color-feedback-error-bg" },
    { name: "--maibuk-color-error-text", source: "--color-feedback-error-text" },
    { name: "--maibuk-color-success-bg", source: "--color-feedback-success-bg" },
    { name: "--maibuk-color-success-text", source: "--color-feedback-success-text" },
    { name: "--maibuk-font-sans", source: "--font-sans" },
    { name: "--maibuk-font-serif", source: "--font-serif" },
    { name: "--maibuk-font-mono", source: "--font-mono" },
    { name: "--maibuk-font-size", source: "--app-font-size" },
    { name: "--maibuk-spacing-editor-max", source: "--spacing-editor-max" },
  ].map((token) => Object.freeze(token))
);

export const SANDBOX_THEME_COLOR_SCHEME = "--maibuk-color-scheme" as const;

export const SANDBOX_THEME_MOTION = "--maibuk-motion" as const;

export function readSandboxThemeTokens(
  root: Element = document.documentElement
): Record<string, string> {
  const computed = getComputedStyle(root);
  const tokens: Record<string, string> = {};
  for (const token of SANDBOX_THEME_TOKENS) {
    const value = computed.getPropertyValue(token.source).trim();
    if (value !== "") tokens[token.name] = value;
  }
  tokens[SANDBOX_THEME_COLOR_SCHEME] = root.classList.contains("dark") ? "dark" : "light";
  tokens[SANDBOX_THEME_MOTION] = prefersReducedMotion(root) ? "reduce" : "no-preference";
  return tokens;
}
