// @vitest-environment jsdom
/**
 * The Canvas Widget shim, called directly in jsdom the way frame-shim.test.ts
 * drives the Frame shim: a fake window, a fake parent, and a fake MessagePort.
 * This proves the synchronous first-paint tokens, the one parent-only init
 * handshake, and the theme updates over the transferred port, without a host.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { widgetShim } from "@/features/canvas/widgetShim";

interface FakeWindow {
  parent: FakeWindow;
  document: Document;
  addEventListener: (type: string, listener: (event: MessageEvent) => void) => void;
}

interface Harness {
  win: FakeWindow;
  listeners: Array<(event: MessageEvent) => void>;
}

interface FakePort {
  onmessage: ((event: MessageEvent) => void) | null;
}

function makeWindow(): Harness {
  const listeners: Array<(event: MessageEvent) => void> = [];
  const win = {
    parent: null as unknown as FakeWindow,
    document,
    addEventListener: (type: string, listener: (event: MessageEvent) => void) => {
      if (type === "message") listeners.push(listener);
    },
  };
  win.parent = win;
  return { win, listeners };
}

function port(): FakePort {
  return { onmessage: null };
}

function dispatch(
  harness: Harness,
  data: unknown,
  ports: MessagePort[] = [],
  source?: unknown
): void {
  const event = { source: source ?? harness.win, data, ports } as unknown as MessageEvent;
  for (const listener of harness.listeners) listener(event);
}

function overPort(fake: FakePort, data: unknown): void {
  fake.onmessage?.({ data } as MessageEvent);
}

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-motion");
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
