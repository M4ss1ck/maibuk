/**
 * The Canvas Widget document's inline shim. It is injected before the author's
 * own markup so the initial tokens are on `documentElement` at first paint,
 * then kept live over a MessagePort the host transfers with the one init
 * handshake. It is a real function serialized into the document with
 * `Function.prototype.toString`, so it references nothing from this module at
 * runtime: its message kinds are literals that the exported constants must
 * match. It deliberately does no storage, input relay or logging.
 */

/** Host to Widget: the one init handshake, transferring the theme port. */
export const WIDGET_INIT_MESSAGE = "widget-init";
/** Host to Widget: a live theme-token update over the transferred port. */
export const WIDGET_THEME_MESSAGE = "widget-theme";

export function widgetShim(win: Window, initialTokens: Record<string, string>): void {
  // biome-ignore lint/suspicious/noRedundantUseStrict: serialized into a classic <script>, not redundant there.
  "use strict";
  const doc = win.document;
  let port: MessagePort | null = null;
  let initialized = false;

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
  }

  function applyTokens(tokens: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(tokens)) {
      if (typeof value === "string") doc.documentElement.style.setProperty(name, value);
    }
    const scheme = tokens["--maibuk-color-scheme"];
    if (typeof scheme === "string") doc.documentElement.setAttribute("data-theme", scheme);
    const motion = tokens["--maibuk-motion"];
    if (typeof motion === "string") doc.documentElement.setAttribute("data-motion", motion);
  }

  applyTokens(initialTokens);

  win.addEventListener("message", (event: MessageEvent) => {
    if (initialized || event.source !== win.parent) return;
    const data: unknown = event.data;
    if (!isRecord(data) || data.kind !== "widget-init") return;
    port = event.ports.length > 0 ? event.ports[0] : null;
    if (port === null) return;
    initialized = true;
    port.onmessage = (messageEvent: MessageEvent) => {
      const message: unknown = messageEvent.data;
      if (!isRecord(message) || message.kind !== "widget-theme") return;
      if (!isRecord(message.tokens)) return;
      applyTokens(message.tokens);
    };
  });
}
