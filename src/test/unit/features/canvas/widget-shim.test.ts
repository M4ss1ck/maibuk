// @vitest-environment jsdom
/**
 * The Canvas Widget shim, called directly in jsdom the way frame-shim.test.ts
 * drives the Frame shim: a fake window, a fake parent, and a fake MessagePort.
 * This proves the synchronous first-paint tokens, the one parent-only init
 * handshake, the theme updates over the transferred port, and the Esc, Alt,
 * wheel and contextmenu relay, without a host.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  WIDGET_ALT_MESSAGE,
  WIDGET_BLUR_MESSAGE,
  WIDGET_CONSOLE_LOG_MESSAGE,
  WIDGET_CONSOLE_MESSAGE,
  WIDGET_CONTEXT_MENU_MESSAGE,
  WIDGET_ESCAPE_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_MEASURE_MESSAGE,
  WIDGET_SIZE_MESSAGE,
  WIDGET_STORAGE_MESSAGE,
  WIDGET_WHEEL_MESSAGE,
  parseWidgetConsoleMessage,
  widgetShim,
} from "@/features/canvas/widgetShim";

type Listener = (event: Event) => void;
type ConsoleMethod = (...args: unknown[]) => void;
type FakeConsole = { error: ConsoleMethod; warn: ConsoleMethod; log: ConsoleMethod };

interface Registration {
  listener: Listener;
  options?: boolean | AddEventListenerOptions;
}

interface FakeWindow {
  parent: FakeWindow;
  document: Document;
  console: FakeConsole;
  addEventListener: (
    type: string,
    listener: Listener,
    options?: boolean | AddEventListenerOptions
  ) => void;
  getComputedStyle: (element: Element) => CSSStyleDeclaration;
}

interface Harness {
  win: FakeWindow;
  listeners: Map<string, Registration[]>;
  originalConsole: FakeConsole;
}

interface FakePort {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

type ScrollMetric =
  | "scrollTop"
  | "clientHeight"
  | "scrollHeight"
  | "scrollLeft"
  | "clientWidth"
  | "scrollWidth";

function makeWindow(): Harness {
  const listeners = new Map<string, Registration[]>();
  const originalConsole: FakeConsole = { error: vi.fn(), warn: vi.fn(), log: vi.fn() };
  const win = {
    parent: null as unknown as FakeWindow,
    document,
    console: { ...originalConsole },
    addEventListener: (
      type: string,
      listener: Listener,
      options?: boolean | AddEventListenerOptions
    ) => {
      const registrations = listeners.get(type) ?? [];
      registrations.push({ listener, options });
      listeners.set(type, registrations);
    },
    getComputedStyle: (element: Element) => window.getComputedStyle(element),
  };
  win.parent = win;
  return { win, listeners, originalConsole };
}

function port(): FakePort {
  return { onmessage: null, postMessage: vi.fn() };
}

function dispatch(
  harness: Harness,
  data: unknown,
  ports: MessagePort[] = [],
  source?: unknown
): void {
  const event = { source: source ?? harness.win, data, ports } as unknown as MessageEvent;
  for (const { listener } of harness.listeners.get("message") ?? []) listener(event);
}

function init(harness: Harness, fake: FakePort, consoleLog?: boolean): void {
  dispatch(
    harness,
    { kind: WIDGET_INIT_MESSAGE, ...(typeof consoleLog === "boolean" ? { consoleLog } : {}) },
    [fake as unknown as MessagePort]
  );
}

function fire(
  harness: Harness,
  type: string,
  event: Event | Record<string, unknown>,
  target?: EventTarget
): void {
  if (target) Object.defineProperty(event, "target", { value: target, configurable: true });
  const candidate = event as Event;
  // fire() calls the registered listeners itself instead of going through DOM
  // dispatch, so honour stopImmediatePropagation the way a real dispatch would.
  let stopped = false;
  if (typeof candidate.stopImmediatePropagation === "function") {
    const stop = candidate.stopImmediatePropagation.bind(candidate);
    candidate.stopImmediatePropagation = () => {
      stopped = true;
      stop();
    };
  }
  for (const { listener } of harness.listeners.get(type) ?? []) {
    if (stopped) break;
    listener(candidate);
  }
}

function setScroll(element: Element, values: Partial<Record<ScrollMetric, number>>): void {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(element, name, { value, configurable: true, writable: true });
  }
}

function overPort(fake: FakePort, data: unknown): void {
  fake.onmessage?.({ data } as MessageEvent);
}

function storage(harness: Harness, name: "localStorage" | "sessionStorage"): Storage {
  return (harness.win as unknown as Window)[name];
}

function quotaName(action: () => void): string {
  try {
    action();
  } catch (error) {
    return (error as DOMException).name;
  }
  return "no error";
}

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-motion");
  for (const name of [
    "scrollTop",
    "clientHeight",
    "scrollHeight",
    "scrollLeft",
    "clientWidth",
    "scrollWidth",
  ] satisfies ScrollMetric[]) {
    Reflect.deleteProperty(document.documentElement, name);
  }
});

describe("widgetShim()", () => {
  it("applies initial tokens synchronously, including theme and motion", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {
      "--maibuk-color-primary": "red",
      "--maibuk-color-scheme": "dark",
      "--maibuk-motion": "reduce",
    });

    expect(document.documentElement.style.getPropertyValue("--maibuk-color-primary")).toBe("red");
    expect(document.documentElement.style.getPropertyValue("--maibuk-color-scheme")).toBe("dark");
    expect(document.documentElement.style.getPropertyValue("--maibuk-motion")).toBe("reduce");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-motion")).toBe("reduce");
  });

  it("skips non-string token values and leaves theme attributes unset", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {
      "--x": 7 as unknown as string,
      "--maibuk-color-scheme": 9 as unknown as string,
    });

    expect(document.documentElement.style.getPropertyValue("--x")).toBe("");
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
    expect(document.documentElement.getAttribute("data-motion")).toBeNull();
  });

  it("handles one init from the parent and applies theme messages over its port", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, { "--maibuk-color-scheme": "light" });
    const fake = port();
    dispatch(harness, { kind: "widget-init" }, [fake as unknown as MessagePort]);
    expect(fake.onmessage).not.toBeNull();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    overPort(fake, {
      kind: "widget-theme",
      tokens: { "--x": "blue", "--maibuk-color-scheme": "dark", "--maibuk-motion": "reduce" },
    });
    expect(document.documentElement.style.getPropertyValue("--x")).toBe("blue");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-motion")).toBe("reduce");
  });

  it("answers a measure request with the documentElement scroll sizes", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);
    setScroll(document.documentElement, { scrollWidth: 640, scrollHeight: 480 });

    overPort(fake, { kind: WIDGET_MEASURE_MESSAGE });

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_SIZE_MESSAGE,
      width: 640,
      height: 480,
    });
  });

  it("does not answer a measure request before init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();

    overPort(fake, { kind: WIDGET_MEASURE_MESSAGE });
    dispatch(harness, { kind: WIDGET_MEASURE_MESSAGE });

    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("ignores an init from a non-parent source", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    const foreign = makeWindow().win;
    dispatch(harness, { kind: "widget-init" }, [fake as unknown as MessagePort], foreign);
    expect(fake.onmessage).toBeNull();
    overPort(fake, { kind: "widget-theme", tokens: { "--x": "nope" } });
    expect(document.documentElement.style.getPropertyValue("--x")).toBe("");
  });

  it("accepts only the first init from the parent", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const first = port();
    const second = port();
    dispatch(harness, { kind: "widget-init" }, [first as unknown as MessagePort]);
    dispatch(harness, { kind: "widget-init" }, [second as unknown as MessagePort]);
    expect(first.onmessage).not.toBeNull();
    expect(second.onmessage).toBeNull();
  });

  it("ignores other window messages and other port messages", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    dispatch(harness, { kind: "widget-theme", tokens: { "--x": "no" } });
    dispatch(harness, "widget-init");
    dispatch(harness, null);
    expect(document.documentElement.style.getPropertyValue("--x")).toBe("");

    const fake = port();
    dispatch(harness, { kind: "widget-init" }, [fake as unknown as MessagePort]);
    overPort(fake, { kind: "widget-ready" });
    overPort(fake, "widget-theme");
    overPort(fake, { kind: "widget-theme", tokens: null });
    expect(document.documentElement.style.getPropertyValue("--x")).toBe("");
  });
});

describe("widgetShim() input relay", () => {
  it("sends nothing before init, even when input events fire first", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    fire(harness, "keydown", new KeyboardEvent("keydown", { key: "Escape" }));
    fire(harness, "keyup", new KeyboardEvent("keyup", { key: "Alt" }));
    fire(harness, "blur", new Event("blur"));
    fire(
      harness,
      "wheel",
      new WheelEvent("wheel", { deltaY: 10, ctrlKey: true, cancelable: true }),
      document.body
    );

    const fake = port();
    init(harness, fake);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("listens for Escape and wheel in the capture phase, with wheel non-passive", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});

    expect(harness.listeners.get("keydown")?.[0].options).toBe(true);
    expect(harness.listeners.get("wheel")?.[0].options).toEqual({ capture: true, passive: false });
  });

  it("relays Escape keydown only, ignoring other keys and Escape keyup", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    fire(harness, "keydown", new KeyboardEvent("keydown", { key: "Escape" }));
    expect(fake.postMessage).toHaveBeenCalledTimes(1);
    expect(fake.postMessage).toHaveBeenCalledWith({ kind: WIDGET_ESCAPE_MESSAGE });

    fake.postMessage.mockClear();
    fire(harness, "keyup", new KeyboardEvent("keyup", { key: "Escape" }));
    fire(harness, "keydown", new KeyboardEvent("keydown", { key: "a" }));
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("relays Alt keydown and keyup with the down flag", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    fire(harness, "keydown", new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    fire(harness, "keyup", new KeyboardEvent("keyup", { key: "Alt" }));

    expect(fake.postMessage).toHaveBeenCalledTimes(2);
    expect(fake.postMessage).toHaveBeenNthCalledWith(1, {
      kind: WIDGET_ALT_MESSAGE,
      down: true,
    });
    expect(fake.postMessage).toHaveBeenNthCalledWith(2, {
      kind: WIDGET_ALT_MESSAGE,
      down: false,
    });
  });

  it("reports its own blur, without releasing Alt, so an Alt-drag stays held", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    // The Alt-drag's pointerdown lands on the host and blurs the frame; an Alt
    // up sent then would hand the pointer back to the frame mid-drag.
    fire(harness, "keydown", new KeyboardEvent("keydown", { key: "Alt" }));
    fire(harness, "blur", new Event("blur"));
    expect(fake.postMessage).toHaveBeenCalledTimes(2);
    expect(fake.postMessage).toHaveBeenNthCalledWith(1, {
      kind: WIDGET_ALT_MESSAGE,
      down: true,
    });
    expect(fake.postMessage).toHaveBeenNthCalledWith(2, { kind: WIDGET_BLUR_MESSAGE });
  });

  it("posts a widget-blur when the frame window blurs after init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    fire(harness, "blur", new Event("blur"));

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({ kind: WIDGET_BLUR_MESSAGE });
  });

  it("relays ctrl+wheel with every field and prevents the default", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowY = "auto";
    document.body.appendChild(target);
    setScroll(target, { scrollTop: 0, clientHeight: 100, scrollHeight: 1000 });
    const event = new WheelEvent("wheel", {
      deltaX: 3,
      deltaY: 120,
      deltaMode: 1,
      ctrlKey: true,
      clientX: 12,
      clientY: 34,
      cancelable: true,
    });

    fire(harness, "wheel", event, target);
    expect(event.defaultPrevented).toBe(true);
    expect(fake.postMessage).toHaveBeenCalledTimes(1);
    expect(fake.postMessage).toHaveBeenCalledWith({
      kind: WIDGET_WHEEL_MESSAGE,
      deltaX: 3,
      deltaY: 120,
      deltaMode: 1,
      ctrlKey: true,
      clientX: 12,
      clientY: 34,
    });
  });

  it("relays a wheel nothing can scroll, from a plain object event", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    document.body.appendChild(target);
    const preventDefault = vi.fn();
    fire(harness, "wheel", {
      target,
      ctrlKey: false,
      deltaX: 0,
      deltaY: -12,
      deltaMode: 0,
      clientX: 5,
      clientY: 6,
      preventDefault,
    });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_WHEEL_MESSAGE,
      deltaX: 0,
      deltaY: -12,
      deltaMode: 0,
      ctrlKey: false,
      clientX: 5,
      clientY: 6,
    });
  });

  it("leaves a downward wheel alone when an ancestor with overflow-y scroll can still scroll", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const outer = document.createElement("div");
    outer.style.overflowY = "scroll";
    setScroll(outer, { scrollTop: 0, clientHeight: 100, scrollHeight: 500 });
    const inner = document.createElement("div");
    outer.appendChild(inner);
    document.body.appendChild(outer);
    const event = new WheelEvent("wheel", { deltaY: 50, cancelable: true });

    fire(harness, "wheel", event, inner);
    expect(event.defaultPrevented).toBe(false);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("leaves an upward wheel alone when an ancestor with overflow-y auto can still scroll up", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowY = "auto";
    setScroll(target, { scrollTop: 40, clientHeight: 100, scrollHeight: 500 });
    document.body.appendChild(target);
    const event = new WheelEvent("wheel", { deltaY: -10, cancelable: true });

    fire(harness, "wheel", event, target);
    expect(event.defaultPrevented).toBe(false);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("relays a downward wheel when the only scrollable ancestor is already at its bottom", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowY = "auto";
    setScroll(target, { scrollTop: 400, clientHeight: 100, scrollHeight: 500 });
    document.body.appendChild(target);
    const event = new WheelEvent("wheel", { deltaY: 30, cancelable: true });

    fire(harness, "wheel", event, target);
    expect(event.defaultPrevented).toBe(true);
    expect(fake.postMessage).toHaveBeenCalledTimes(1);
  });

  it("does not count overflow hidden as scrollable", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowY = "hidden";
    setScroll(target, { scrollTop: 0, clientHeight: 100, scrollHeight: 500 });
    document.body.appendChild(target);
    const event = new WheelEvent("wheel", { deltaY: 30, cancelable: true });

    fire(harness, "wheel", event, target);
    expect(event.defaultPrevented).toBe(true);
    expect(fake.postMessage).toHaveBeenCalledTimes(1);
  });

  it("leaves horizontal wheels alone when an ancestor can still scroll either way", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowX = "auto";
    setScroll(target, { scrollLeft: 0, clientWidth: 100, scrollWidth: 400 });
    document.body.appendChild(target);

    const right = new WheelEvent("wheel", { deltaX: 30, cancelable: true });
    fire(harness, "wheel", right, target);
    expect(right.defaultPrevented).toBe(false);

    setScroll(target, { scrollLeft: 300 });
    const left = new WheelEvent("wheel", { deltaX: -30, cancelable: true });
    fire(harness, "wheel", left, target);
    expect(left.defaultPrevented).toBe(false);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("relays a horizontal wheel when only vertical overflow is scrollable", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    const target = document.createElement("div");
    target.style.overflowY = "auto";
    setScroll(target, { scrollTop: 0, clientHeight: 100, scrollHeight: 500 });
    document.body.appendChild(target);
    const event = new WheelEvent("wheel", { deltaX: 20, cancelable: true });

    fire(harness, "wheel", event, target);
    expect(event.defaultPrevented).toBe(true);
    expect(fake.postMessage).toHaveBeenCalledTimes(1);
  });

  it("treats documentElement as scrollable even without an auto overflow", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    setScroll(document.documentElement, { scrollTop: 0, clientHeight: 100, scrollHeight: 500 });
    const event = new WheelEvent("wheel", { deltaY: 50, cancelable: true });

    fire(harness, "wheel", event, document.body);
    expect(event.defaultPrevented).toBe(false);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("prevents a right-click even before init, without posting", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });

    fire(harness, "contextmenu", event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("relays a right-click with coordinates, stopping the native menu and later listeners", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);
    const authorListener = vi.fn();
    harness.win.addEventListener("contextmenu", authorListener);

    expect(harness.listeners.get("contextmenu")?.[0].options).toBe(true);

    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 27,
      clientY: 43,
    });
    fire(harness, "contextmenu", event);

    expect(event.defaultPrevented).toBe(true);
    expect(authorListener).not.toHaveBeenCalled();
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONTEXT_MENU_MESSAGE,
      clientX: 27,
      clientY: 43,
    });
  });
});

describe("widgetShim() console forwarding", () => {
  it("delivers a console.error from before init exactly once, after init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    harness.win.console.error("before");
    const fake = port();

    init(harness, fake);

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "before",
    });
  });

  it("drops a buffered console.log before init unless init carried consoleLog", () => {
    const withoutSwitch = makeWindow();
    widgetShim(withoutSwitch.win as unknown as Window, {});
    withoutSwitch.win.console.log("hidden");
    const dropped = port();
    init(withoutSwitch, dropped);
    expect(dropped.postMessage).not.toHaveBeenCalled();

    const withSwitch = makeWindow();
    widgetShim(withSwitch.win as unknown as Window, {});
    withSwitch.win.console.log("shown");
    const flushed = port();
    init(withSwitch, flushed, true);
    expect(flushed.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "log",
      text: "shown",
    });
  });

  it("forwards console.warn after init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    harness.win.console.warn("careful");

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "warn",
      text: "careful",
    });
  });

  it("gates console.log on the widget-console-log switch after init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    harness.win.console.log("off");
    expect(fake.postMessage).not.toHaveBeenCalled();

    overPort(fake, { kind: WIDGET_CONSOLE_LOG_MESSAGE, on: true });
    harness.win.console.log("on");
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "log",
      text: "on",
    });

    fake.postMessage.mockClear();
    overPort(fake, { kind: WIDGET_CONSOLE_LOG_MESSAGE, on: false });
    harness.win.console.log("off again");
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("ignores a non-boolean on in the widget-console-log switch", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    overPort(fake, { kind: WIDGET_CONSOLE_LOG_MESSAGE, on: "yes" });
    harness.win.console.log("still off");

    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("still calls the original console method with the same args", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    harness.win.console.error("a", 2, false);

    expect(harness.originalConsole.error).toHaveBeenCalledWith("a", 2, false);
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "a 2 false",
    });
  });

  it("forwards an uncaught error event with its message, falling back to formatted error", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    fire(harness, "error", { message: "Script failed" });
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "Script failed",
    });

    fake.postMessage.mockClear();
    fire(harness, "error", { error: new Error("kaboom") });
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "Error: kaboom",
    });
  });

  it("forwards an unhandled rejection with an Error reason", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    fire(harness, "unhandledrejection", { reason: new TypeError("bad value") });

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "Unhandled rejection: TypeError: bad value",
    });
  });

  it("JSON-formats object args and falls back to String for a circular object", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    harness.win.console.error({ a: 1, b: "two" });
    expect(fake.postMessage).toHaveBeenNthCalledWith(1, {
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: '{"a":1,"b":"two"}',
    });

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    harness.win.console.error(circular);
    expect(fake.postMessage).toHaveBeenNthCalledWith(2, {
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: String(circular),
    });
  });

  it("truncates forwarded text to 2000 chars", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    const fake = port();
    init(harness, fake);

    harness.win.console.error("x".repeat(2500));

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "x".repeat(2000),
    });
  });

  it("keeps only the first 100 entries buffered before init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {});
    for (let i = 0; i < 105; i += 1) harness.win.console.error(`e${i}`);
    const fake = port();

    init(harness, fake);

    expect(fake.postMessage).toHaveBeenCalledTimes(100);
    expect(fake.postMessage).toHaveBeenNthCalledWith(1, {
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "e0",
    });
    expect(fake.postMessage).toHaveBeenNthCalledWith(100, {
      kind: WIDGET_CONSOLE_MESSAGE,
      level: "error",
      text: "e99",
    });
  });
});

describe("widgetShim() storage", () => {
  it("preloads localStorage from the node bag as a copy and starts sessionStorage empty", () => {
    const harness = makeWindow();
    const initial = { answer: "42", name: "Ada" };
    widgetShim(harness.win as unknown as Window, {}, initial);
    const local = storage(harness, "localStorage");

    expect(local.getItem("answer")).toBe("42");
    expect(local.getItem("name")).toBe("Ada");
    expect(local.getItem("missing")).toBeNull();
    expect(local.length).toBe(2);
    expect((local as unknown as Record<string, unknown>).answer).toBeUndefined();

    initial.answer = "changed";
    expect(local.getItem("answer")).toBe("42");
    expect(storage(harness, "sessionStorage").length).toBe(0);
  });

  it("defines both stand-ins as configurable own properties", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, {});

    expect(Object.getOwnPropertyDescriptor(harness.win, "localStorage")?.configurable).toBe(true);
    expect(Object.getOwnPropertyDescriptor(harness.win, "sessionStorage")?.configurable).toBe(true);
  });

  it("supports getItem, setItem, removeItem, clear, key and length with String coercion", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, {});
    const local = storage(harness, "localStorage");

    local.setItem(7 as unknown as string, 42 as unknown as string);
    local.setItem(null as unknown as string, undefined as unknown as string);
    expect(local.getItem("7")).toBe("42");
    expect(local.getItem("null")).toBe("undefined");
    expect(local.length).toBe(2);
    expect(local.key(0)).toBe("7");
    expect(local.key(1)).toBe("null");
    expect(local.key(2)).toBeNull();
    expect(local.key(-1)).toBeNull();

    local.removeItem("7");
    expect(local.getItem("7")).toBeNull();
    expect(local.length).toBe(1);
    local.clear();
    expect(local.length).toBe(0);
    expect(local.key(0)).toBeNull();
  });

  it("stores a __proto__ key like any other key", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, {});
    const local = storage(harness, "localStorage");

    local.setItem("__proto__", "x");

    expect(local.getItem("__proto__")).toBe("x");
    expect(local.length).toBe(1);
  });

  it("throws QuotaExceededError past 64 KB and leaves the bag unchanged", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, { keep: "value" });
    const local = storage(harness, "localStorage");

    expect(() => local.setItem("big", "x".repeat(65536))).toThrowError(DOMException);
    expect(quotaName(() => local.setItem("big", "x".repeat(65536)))).toBe("QuotaExceededError");
    expect(local.getItem("big")).toBeNull();
    expect(local.getItem("keep")).toBe("value");
    expect(local.length).toBe(1);

    expect(quotaName(() => local.setItem("big", "x".repeat(65536)))).toBe("QuotaExceededError");
    expect(local.getItem("keep")).toBe("value");
  });

  it("keeps the old value when an overwrite would exceed the cap, for both stand-ins", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, {});
    const local = storage(harness, "localStorage");
    const session = storage(harness, "sessionStorage");
    local.setItem("key", "old");
    session.setItem("key", "old");

    expect(quotaName(() => local.setItem("key", "x".repeat(65536)))).toBe("QuotaExceededError");
    expect(quotaName(() => session.setItem("key", "x".repeat(65536)))).toBe("QuotaExceededError");
    expect(local.getItem("key")).toBe("old");
    expect(session.getItem("key")).toBe("old");
  });

  it("posts a copy of the bag to the port after every localStorage change", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, {});
    const fake = port();
    init(harness, fake);
    const local = storage(harness, "localStorage");

    local.setItem("a", "1");
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_STORAGE_MESSAGE,
      storage: { a: "1" },
    });
    const sent = fake.postMessage.mock.calls[0][0] as { storage: Record<string, string> };

    fake.postMessage.mockClear();
    local.setItem("a", "1");
    local.removeItem("missing");
    expect(fake.postMessage).not.toHaveBeenCalled();

    local.clear();
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_STORAGE_MESSAGE,
      storage: {},
    });
    local.clear();
    expect(fake.postMessage).toHaveBeenCalledTimes(1);

    fake.postMessage.mockClear();
    local.setItem("b", "2");
    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_STORAGE_MESSAGE,
      storage: { b: "2" },
    });
    expect(sent.storage).toEqual({ a: "1" });
  });

  it("posts the current bag once on init when changes happened before init", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, { seed: "yes" });
    const local = storage(harness, "localStorage");
    local.setItem("a", "1");
    local.setItem("b", "2");
    const fake = port();
    expect(fake.postMessage).not.toHaveBeenCalled();

    init(harness, fake);

    expect(fake.postMessage).toHaveBeenCalledExactlyOnceWith({
      kind: WIDGET_STORAGE_MESSAGE,
      storage: { seed: "yes", a: "1", b: "2" },
    });
    fake.postMessage.mockClear();
    init(harness, port());
    expect(fake.postMessage).not.toHaveBeenCalled();
  });

  it("keeps sessionStorage in memory and never posts it", () => {
    const harness = makeWindow();
    widgetShim(harness.win as unknown as Window, {}, { local: "kept" });
    const session = storage(harness, "sessionStorage");
    session.setItem("temp", "value");
    const fake = port();
    init(harness, fake);

    expect(session.getItem("temp")).toBe("value");
    expect(fake.postMessage).not.toHaveBeenCalled();
    session.removeItem("temp");
    session.clear();
    expect(session.length).toBe(0);
    expect(fake.postMessage).not.toHaveBeenCalled();
  });
});

describe("parseWidgetConsoleMessage()", () => {
  for (const level of ["error", "warn", "log"] as const) {
    it(`accepts a valid ${level} console message`, () => {
      expect(
        parseWidgetConsoleMessage({ kind: WIDGET_CONSOLE_MESSAGE, level, text: "hello" })
      ).toEqual({ level, text: "hello" });
    });
  }

  it("rejects a bad level", () => {
    expect(
      parseWidgetConsoleMessage({ kind: WIDGET_CONSOLE_MESSAGE, level: "info", text: "hello" })
    ).toBeNull();
  });

  it("rejects a non-string text", () => {
    expect(
      parseWidgetConsoleMessage({ kind: WIDGET_CONSOLE_MESSAGE, level: "error", text: 42 })
    ).toBeNull();
  });

  it("rejects the wrong kind and a message without a kind", () => {
    expect(
      parseWidgetConsoleMessage({ kind: "widget-theme", level: "error", text: "hello" })
    ).toBeNull();
    expect(parseWidgetConsoleMessage({ level: "error", text: "hello" })).toBeNull();
  });

  it("rejects null and other non-object values", () => {
    expect(parseWidgetConsoleMessage(null)).toBeNull();
    expect(parseWidgetConsoleMessage("widget-console")).toBeNull();
  });
});
