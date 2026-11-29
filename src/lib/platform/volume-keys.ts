/**
 * Claims Android's volume keys for a Plugin page on screen (#952).
 * MainActivity exposes `window.MaibukVolumeKeys`; while claimed it consumes
 * volume up and down and dispatches `maibuk:volume-key` on the window with the
 * direction as `detail`. Desktop and web have no bridge: a no-op there.
 */

/** The window event MainActivity dispatches for a claimed key press. */
export const VOLUME_KEY_EVENT = "maibuk:volume-key";

export type VolumeKeyDirection = "up" | "down";

/** MainActivity's bridge to its key dispatch. */
export interface VolumeKeysBridge {
  setClaimed(claimed: boolean): void;
}

/** MainActivity's `window.MaibukVolumeKeys`, absent off Android. */
function androidVolumeKeys(): VolumeKeysBridge | undefined {
  return (globalThis.window as { MaibukVolumeKeys?: VolumeKeysBridge } | undefined)
    ?.MaibukVolumeKeys;
}

/** Claims or releases the volume keys; returns whether a bridge took the request. */
export function setVolumeKeysClaimed(
  claimed: boolean,
  bridge: () => VolumeKeysBridge | undefined = androidVolumeKeys
): boolean {
  const keys = bridge();
  if (!keys) return false;
  keys.setClaimed(claimed);
  return true;
}

/** Calls `listener` for each claimed key press; returns the unsubscribe. */
export function onVolumeKey(listener: (direction: VolumeKeyDirection) => void): () => void {
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (detail === "up" || detail === "down") listener(detail);
  };
  window.addEventListener(VOLUME_KEY_EVENT, handle);
  return () => window.removeEventListener(VOLUME_KEY_EVENT, handle);
}
