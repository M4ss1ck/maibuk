import type { WidgetPermissions } from "@/features/canvas/types";
import { SANDBOX_BASE_CSP_DIRECTIVES, buildCsp } from "@/lib/sandbox/csp";

const NETWORK_SOURCES = [
  "connect-src",
  "script-src",
  "style-src",
  "img-src",
  "font-src",
  "media-src",
  "form-action",
];

/**
 * `allow-same-origin` is never granted: a `srcdoc` Widget that has it runs as
 * Maibuk itself, so it can reach Tauri IPC and shares our localStorage.
 */
function sandboxTokens(permissions: WidgetPermissions): string {
  const tokens = ["allow-scripts"];
  if (permissions.forms) {
    tokens.push("allow-forms");
  }
  if (permissions.modals) {
    tokens.push("allow-modals");
  }
  if (permissions.popups) {
    tokens.push("allow-popups", "allow-popups-to-escape-sandbox");
  }
  if (permissions.downloads) {
    tokens.push("allow-downloads");
  }
  return tokens.join(" ");
}

/** `'none'` must be replaced, not extended, or it forbids the added source. */
function withNetwork(source: string): string {
  return source === "'none'" ? "https:" : `${source} https:`;
}

export function buildWidgetSandbox(permissions: WidgetPermissions): {
  sandbox: string;
  csp: string;
} {
  const directives: Record<string, string> = { ...SANDBOX_BASE_CSP_DIRECTIVES };
  directives["script-src"] = `${directives["script-src"]} 'unsafe-eval' 'wasm-unsafe-eval'`;
  if (permissions.network) {
    for (const name of NETWORK_SOURCES) {
      directives[name] = withNetwork(directives[name]);
    }
  }
  return { sandbox: sandboxTokens(permissions), csp: buildCsp(directives) };
}
