import type { PluginTarget } from "@/features/plugins/contributions-registry";

export type PluginItemKind = Extract<PluginTarget, `plugin.${string}.${string}`>;

export interface PluginItemRef {
  kind: PluginItemKind;
  id: string;
}

const counts = new Map<string, number>();
const focusListeners = new Set<() => void>();
let focused: PluginItemRef | null = null;

function keyOf(kind: PluginItemKind, id: string): string {
  return `${kind}\u0000${id}`;
}

function sameItem(a: PluginItemRef | null, b: PluginItemRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.kind === b.kind && a.id === b.id;
}

function notifyFocused(): void {
  for (const listener of [...focusListeners]) listener();
}

export function registerRenderedPluginItem(target: PluginItemRef): () => void {
  const key = keyOf(target.kind, target.id);
  counts.set(key, (counts.get(key) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = counts.get(key) ?? 0;
    if (count > 1) {
      counts.set(key, count - 1);
    } else {
      counts.delete(key);
    }
    if (
      count <= 1 &&
      focused !== null &&
      focused.kind === target.kind &&
      focused.id === target.id
    ) {
      focused = null;
      notifyFocused();
    }
  };
}

export function isPluginItemRendered(kind: PluginItemKind, id: string): boolean {
  return (counts.get(keyOf(kind, id)) ?? 0) > 0;
}

export function setFocusedPluginItem(target: PluginItemRef | null): void {
  const next = target === null ? null : { kind: target.kind, id: target.id };
  if (sameItem(focused, next)) return;
  focused = next;
  notifyFocused();
}

export function readFocusedPluginItem(): PluginItemRef | null {
  return focused;
}

export function onFocusedPluginItemChange(listener: () => void): () => void {
  focusListeners.add(listener);
  return () => {
    focusListeners.delete(listener);
  };
}
