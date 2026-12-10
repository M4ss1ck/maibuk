export const VOLUME_KEY_EVENT = "maibuk:volume-key";

export type VolumeKeyDirection = "up" | "down";

export interface VolumeKeysBridge {
  setClaimed(claimed: boolean): void;
}

function androidVolumeKeys(): VolumeKeysBridge | undefined {
  return (globalThis.window as { MaibukVolumeKeys?: VolumeKeysBridge } | undefined)
    ?.MaibukVolumeKeys;
}

export function setVolumeKeysClaimed(
  claimed: boolean,
  bridge: () => VolumeKeysBridge | undefined = androidVolumeKeys
): boolean {
  const keys = bridge();
  if (!keys) return false;
  keys.setClaimed(claimed);
  return true;
}

export function onVolumeKey(listener: (direction: VolumeKeyDirection) => void): () => void {
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (detail === "up" || detail === "down") listener(detail);
  };
  window.addEventListener(VOLUME_KEY_EVENT, handle);
  return () => window.removeEventListener(VOLUME_KEY_EVENT, handle);
}
