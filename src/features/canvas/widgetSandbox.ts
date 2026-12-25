import type { WidgetPermissions } from "@/features/canvas/types";
import { isAppleWebKit } from "@/lib/sandbox/webkit";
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

function withNetwork(source: string): string {
  return source === "'none'" ? "https:" : `${source} https:`;
}

export function buildWidgetSandbox(permissions: WidgetPermissions): {
  sandbox: string;
  csp: string;
} {
  const directives: Record<string, string> = { ...SANDBOX_BASE_CSP_DIRECTIVES };
  directives["script-src"] = `${directives["script-src"]} 'unsafe-eval' 'wasm-unsafe-eval'`;
  if (isAppleWebKit()) directives["script-src"] = `${directives["script-src"]} data:`;
  if (permissions.network) {
    for (const name of NETWORK_SOURCES) {
      directives[name] = withNetwork(directives[name]);
    }
  }
  return { sandbox: sandboxTokens(permissions), csp: buildCsp(directives) };
}
