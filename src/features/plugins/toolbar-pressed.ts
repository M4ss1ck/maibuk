const pressed = new Map<string, Set<string>>();
let revision = 0;
const listeners = new Set<() => void>();

function notify(): void {
  revision += 1;
  for (const listener of [...listeners]) listener();
}

export function setToolbarPressed(pluginId: string, localId: string, value: boolean): void {
  const current = pressed.get(pluginId);
  const isOn = current?.has(localId) ?? false;
  if (isOn === value) return;
  if (value) {
    const set = current ?? new Set<string>();
    set.add(localId);
    pressed.set(pluginId, set);
  } else {
    current?.delete(localId);
    if (current?.size === 0) pressed.delete(pluginId);
  }
  notify();
}

export function isToolbarPressed(pluginId: string, localId: string): boolean {
  return pressed.get(pluginId)?.has(localId) ?? false;
}

export function clearToolbarPressed(pluginId: string): void {
  if (!pressed.delete(pluginId)) return;
  notify();
}

export function subscribeToolbarPressed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toolbarPressedRevision(): number {
  return revision;
}
