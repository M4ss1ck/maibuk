import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isPluginItemRendered,
  onFocusedPluginItemChange,
  readFocusedPluginItem,
  registerRenderedPluginItem,
  setFocusedPluginItem,
  type PluginItemKind,
} from "@/features/plugins/plugin-items";

const rowKind: PluginItemKind = "plugin.echoes.row";
const otherKind: PluginItemKind = "plugin.echoes.other";

const releases: Array<() => void> = [];
const unsubscribes: Array<() => void> = [];

function render(kind: PluginItemKind, id: string): () => void {
  const release = registerRenderedPluginItem({ kind, id });
  releases.push(release);
  return release;
}

function listen(listener: () => void): () => void {
  const unsubscribe = onFocusedPluginItemChange(listener);
  unsubscribes.push(unsubscribe);
  return unsubscribe;
}

afterEach(() => {
  while (unsubscribes.length > 0) unsubscribes.pop()?.();
  while (releases.length > 0) releases.pop()?.();
  setFocusedPluginItem(null);
});

describe("rendered Plugin Items", () => {
  it("keeps an item rendered until its last registration releases", () => {
    expect(isPluginItemRendered(rowKind, "a")).toBe(false);

    const first = render(rowKind, "a");
    const second = render(rowKind, "a");
    expect(isPluginItemRendered(rowKind, "a")).toBe(true);

    first();
    expect(isPluginItemRendered(rowKind, "a")).toBe(true);

    first();
    expect(isPluginItemRendered(rowKind, "a")).toBe(true);

    second();
    expect(isPluginItemRendered(rowKind, "a")).toBe(false);
  });

  it("separates the ids and kinds of rendered items", () => {
    render(rowKind, "a");
    render(otherKind, "a");

    expect(isPluginItemRendered(rowKind, "a")).toBe(true);
    expect(isPluginItemRendered(rowKind, "b")).toBe(false);
    expect(isPluginItemRendered(otherKind, "a")).toBe(true);
  });
});

describe("focused Plugin Item", () => {
  it("reads the focused item and notifies listeners until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = listen(listener);

    expect(readFocusedPluginItem()).toBeNull();
    setFocusedPluginItem({ kind: rowKind, id: "a" });
    expect(readFocusedPluginItem()).toEqual({ kind: rowKind, id: "a" });
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setFocusedPluginItem(null);
    expect(readFocusedPluginItem()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("clears the focus and notifies when the focused item releases its last registration", () => {
    const first = render(rowKind, "a");
    setFocusedPluginItem({ kind: rowKind, id: "a" });
    const second = render(rowKind, "a");
    const listener = vi.fn();
    listen(listener);

    first();
    expect(readFocusedPluginItem()).toEqual({ kind: rowKind, id: "a" });
    expect(listener).not.toHaveBeenCalled();

    second();
    expect(readFocusedPluginItem()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the focus when another item releases", () => {
    const focused = render(rowKind, "a");
    const other = render(rowKind, "b");
    setFocusedPluginItem({ kind: rowKind, id: "a" });

    other();
    expect(readFocusedPluginItem()).toEqual({ kind: rowKind, id: "a" });

    focused();
    expect(readFocusedPluginItem()).toBeNull();
  });
});
