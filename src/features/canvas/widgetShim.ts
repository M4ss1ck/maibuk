/**
 * The Canvas Widget document's inline shim. It is injected before the author's
 * own markup so the initial tokens are on `documentElement` at first paint,
 * then kept live over a MessagePort the host transfers with the one init
 * handshake. It is a real function serialized into the document with
 * `Function.prototype.toString`, so it references nothing from this module at
 * runtime: its message kinds are literals that the exported constants must
 * match. It relays Escape, Alt, wheel and right-click input to the host over
 * that port and forwards console output and errors. It mirrors localStorage
 * changes to the host over that port, while sessionStorage stays in memory.
 */

/** Host to Widget: the one init handshake, transferring the theme port. */
export const WIDGET_INIT_MESSAGE = "widget-init";
/** Host to Widget: a live theme-token update over the transferred port. */
export const WIDGET_THEME_MESSAGE = "widget-theme";
/** Host to Widget: a one-off request for the Widget document's content size. */
export const WIDGET_MEASURE_MESSAGE = "widget-measure";
/** Widget to Host: the measured content size, sent in reply to a measure request. */
export const WIDGET_SIZE_MESSAGE = "widget-size";
/** Widget to Host: Escape was pressed inside the Widget document. */
export const WIDGET_ESCAPE_MESSAGE = "widget-escape";
/** Widget to Host: the Alt key went down or up inside the Widget document. */
export const WIDGET_ALT_MESSAGE = "widget-alt";
/** Widget to Host: a wheel the Widget document could not scroll itself. */
export const WIDGET_WHEEL_MESSAGE = "widget-wheel";
/** Widget to Host: a right-click; the host opens the node menu */
export const WIDGET_CONTEXT_MENU_MESSAGE = "widget-context-menu";
/** Widget to Host: {kind, level, text} for a console entry or an uncaught error. */
export const WIDGET_CONSOLE_MESSAGE = "widget-console";
/** Host to Widget: {kind, on} switches console.log forwarding on or off. */
export const WIDGET_CONSOLE_LOG_MESSAGE = "widget-console-log";
/** Widget to Host: {kind, storage} with the localStorage bag after a change. */
export const WIDGET_STORAGE_MESSAGE = "widget-storage";
/** Widget to Host: the frame lost focus; the host writes buffered storage. */
export const WIDGET_BLUR_MESSAGE = "widget-blur";
/** The level carried by a forwarded console entry. */
export type WidgetConsoleLevel = "error" | "warn" | "log";

/** Validates a Widget-to-Host console message before it reaches the store. */
export function parseWidgetConsoleMessage(
  data: unknown
): { level: WidgetConsoleLevel; text: string } | null {
  if (typeof data !== "object" || data === null) return null;
  const message = data as Record<string, unknown>;
  if (message.kind !== WIDGET_CONSOLE_MESSAGE) return null;
  const { level, text } = message;
  if (level !== "error" && level !== "warn" && level !== "log") return null;
  if (typeof text !== "string") return null;
  return { level, text };
}

export function widgetShim(
  win: Window,
  initialTokens: Record<string, string>,
  initialStorage?: Record<string, string>
): void {
  // biome-ignore lint/suspicious/noRedundantUseStrict: serialized into a classic <script>, not redundant there.
  "use strict";
  const doc = win.document;
  let port: MessagePort | null = null;
  let initialized = false;
  type ConsoleLevel = "error" | "warn" | "log";
  const consoleBuffer: Array<{ level: ConsoleLevel; text: string }> = [];
  let consoleLog = false;
  type StorageBag = Record<string, string>;
  // Null-prototype bags, so a key such as "__proto__" is stored like any other.
  const localBag: StorageBag = Object.assign(Object.create(null), initialStorage);
  const sessionBag: StorageBag = Object.create(null);
  let storageDirty = false;

  function postStorage(bag: StorageBag): void {
    if (port === null) {
      storageDirty = true;
      return;
    }
    port.postMessage({ kind: "widget-storage", storage: { ...bag } });
  }

  function makeStorage(bag: StorageBag, notify: boolean): Storage {
    return {
      get length(): number {
        return Object.keys(bag).length;
      },
      clear(): void {
        const hadEntries = Object.keys(bag).length > 0;
        for (const key of Object.keys(bag)) delete bag[key];
        if (hadEntries && notify) postStorage(bag);
      },
      getItem(key: string): string | null {
        const name = String(key);
        return Object.hasOwn(bag, name) ? bag[name] : null;
      },
      key(index: number): string | null {
        const keys = Object.keys(bag);
        const at = Number(index);
        return Number.isInteger(at) && at >= 0 && at < keys.length ? keys[at] : null;
      },
      removeItem(key: string): void {
        const name = String(key);
        if (!Object.hasOwn(bag, name)) return;
        delete bag[name];
        if (notify) postStorage(bag);
      },
      setItem(key: string, value: string): void {
        const name = String(key);
        const next = String(value);
        const had = Object.hasOwn(bag, name);
        const previous: string | undefined = had ? bag[name] : undefined;
        bag[name] = next;
        // The bag is capped at 64 KB of JSON, like a real browser's quota.
        if (JSON.stringify(bag).length > 65536) {
          if (previous === undefined) delete bag[name];
          else bag[name] = previous;
          throw new DOMException("Widget storage quota exceeded", "QuotaExceededError");
        }
        if ((!had || previous !== next) && notify) postStorage(bag);
      },
    };
  }

  Object.defineProperty(win, "localStorage", {
    value: makeStorage(localBag, true),
    configurable: true,
  });
  Object.defineProperty(win, "sessionStorage", {
    value: makeStorage(sessionBag, false),
    configurable: true,
  });

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
  }

  function formatConsoleArg(value: unknown): string {
    if (typeof value === "string") return value;
    if (isRecord(value) && typeof value.name === "string" && typeof value.message === "string")
      return `${value.name}: ${value.message}`;
    try {
      const json = JSON.stringify(value);
      return json === undefined ? String(value) : json;
    } catch {
      return String(value);
    }
  }

  function forwardConsole(level: ConsoleLevel, text: string): void {
    const entry = { kind: "widget-console", level, text: text.slice(0, 2000) };
    if (port === null) {
      if (consoleBuffer.length < 100) consoleBuffer.push({ level, text: entry.text });
      return;
    }
    if (level === "log" && !consoleLog) return;
    port.postMessage(entry);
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

  function canScroll(element: Element, deltaX: number, deltaY: number): boolean {
    const style = win.getComputedStyle(element);
    const isRoot = element === doc.scrollingElement || element === doc.documentElement;
    if (deltaY !== 0 && (isRoot || style.overflowY === "auto" || style.overflowY === "scroll")) {
      if (deltaY > 0 && element.scrollTop + element.clientHeight < element.scrollHeight)
        return true;
      if (deltaY < 0 && element.scrollTop > 0) return true;
    }
    if (deltaX !== 0 && (isRoot || style.overflowX === "auto" || style.overflowX === "scroll")) {
      if (deltaX > 0 && element.scrollLeft + element.clientWidth < element.scrollWidth) return true;
      if (deltaX < 0 && element.scrollLeft > 0) return true;
    }
    return false;
  }

  function relayWheel(event: WheelEvent): void {
    if (port === null) return;
    if (!event.ctrlKey) {
      let node = event.target as Node | null;
      while (node) {
        if (node.nodeType === 1 && canScroll(node as Element, event.deltaX, event.deltaY)) return;
        node = node.parentElement;
      }
    }
    event.preventDefault();
    port.postMessage({
      kind: "widget-wheel",
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      ctrlKey: event.ctrlKey,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  applyTokens(initialTokens);

  const frameConsole = (win as Window & { console: Console }).console;
  for (const level of ["error", "warn", "log"] as const) {
    const original = frameConsole[level];
    frameConsole[level] = (...args: unknown[]) => {
      original.apply(frameConsole, args);
      forwardConsole(level, args.map(formatConsoleArg).join(" "));
    };
  }

  win.addEventListener("message", (event: MessageEvent) => {
    if (initialized || event.source !== win.parent) return;
    const data: unknown = event.data;
    if (!isRecord(data) || data.kind !== "widget-init") return;
    port = event.ports.length > 0 ? event.ports[0] : null;
    if (port === null) return;
    initialized = true;
    consoleLog = data.consoleLog === true;
    const activePort: MessagePort = port;
    for (const entry of consoleBuffer) {
      if (entry.level === "log" && !consoleLog) continue;
      activePort.postMessage({ kind: "widget-console", level: entry.level, text: entry.text });
    }
    consoleBuffer.length = 0;
    // Author scripts run at parse time, before this handshake: their storage
    // writes were buffered, so send the resulting bag once, then keep live.
    if (storageDirty) {
      storageDirty = false;
      activePort.postMessage({ kind: "widget-storage", storage: { ...localBag } });
    }
    activePort.onmessage = (messageEvent: MessageEvent) => {
      const message: unknown = messageEvent.data;
      if (!isRecord(message)) return;
      if (message.kind === "widget-console-log") {
        if (typeof message.on === "boolean") consoleLog = message.on;
        return;
      }
      if (message.kind === "widget-theme") {
        if (!isRecord(message.tokens)) return;
        applyTokens(message.tokens);
        return;
      }
      if (message.kind === "widget-measure") {
        activePort.postMessage({
          kind: "widget-size",
          width: doc.documentElement.scrollWidth,
          height: doc.documentElement.scrollHeight,
        });
      }
    };
  });

  win.addEventListener("error", (event: ErrorEvent) => {
    forwardConsole("error", event.message || formatConsoleArg(event.error));
  });

  win.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
    forwardConsole("error", `Unhandled rejection: ${formatConsoleArg(event.reason)}`);
  });

  win.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (port === null) return;
      if (event.key === "Escape") port.postMessage({ kind: "widget-escape" });
      if (event.key === "Alt") port.postMessage({ kind: "widget-alt", down: true });
    },
    true
  );

  win.addEventListener("keyup", (event: KeyboardEvent) => {
    if (port === null) return;
    if (event.key === "Alt") port.postMessage({ kind: "widget-alt", down: false });
  });

  // The host cannot see focus leave the frame's content, so the frame reports
  // its own blur and the host writes the buffered localStorage bag.
  win.addEventListener("blur", () => {
    if (port === null) return;
    port.postMessage({ kind: "widget-blur" });
  });

  win.addEventListener("wheel", relayWheel, { capture: true, passive: false });

  // Capture before the author's document so its own contextmenu listener never
  // sees the event: the host owns the Item Menu for a right-click in the frame.
  win.addEventListener(
    "contextmenu",
    (event: MouseEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (port === null) return;
      port.postMessage({
        kind: "widget-context-menu",
        clientX: event.clientX,
        clientY: event.clientY,
      });
    },
    true
  );
}
