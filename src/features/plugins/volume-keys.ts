/**
 * The volume-key claim (#952): a Plugin whose page is on screen claims the
 * volume keys, and on Android volume up and down then run two of its own
 * Commands instead of changing the volume. The claim belongs to the page shown
 * when it was made and ends when that page leaves the screen. While the
 * document is hidden (the app in the background) the keys change the volume;
 * the claim is held again when the same page is visible. Off Android the bridge
 * is absent, so a claim is recorded and nothing else happens.
 */

import {
  onVolumeKey,
  setVolumeKeysClaimed,
  type VolumeKeyDirection,
} from "@/lib/platform/volume-keys";

/** A Plugin page on screen and how to run one of its Plugin's Commands. */
interface ShownPage {
  pluginId: string;
  pageId: string;
  run(localId: string): void;
}

interface Claim {
  page: ShownPage;
  up: string;
  down: string;
}

let shown: ShownPage | null = null;
let claim: Claim | null = null;
let unsubscribeKeys: (() => void) | null = null;

function documentVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

function onVisibilityChange(): void {
  if (claim !== null) setVolumeKeysClaimed(documentVisible());
}

function onKey(direction: VolumeKeyDirection): void {
  if (claim === null || !documentVisible()) return;
  claim.page.run(direction === "up" ? claim.up : claim.down);
}

/**
 * Records the Plugin page on screen, or that none is; returns the cleanup that
 * clears it. A claim made by any other page ends.
 */
export function showPluginPage(page: ShownPage): () => void {
  shown = page;
  if (claim !== null && claim.page !== page) releaseVolumeKeys(claim.page.pluginId);
  return () => {
    if (shown !== page) return;
    shown = null;
    if (claim?.page === page) releaseVolumeKeys(page.pluginId);
  };
}

/**
 * Claims the volume keys for `pluginId`'s page on screen: up runs Command `up`,
 * down runs Command `down`. `claimed` is false, claiming nothing, when no page
 * of that Plugin is on screen. `delivered` is true when a platform bridge took
 * the claim, so key presses reach the Commands (Android only).
 */
export function claimVolumeKeys(
  pluginId: string,
  up: string,
  down: string
): { claimed: boolean; delivered: boolean } {
  if (shown === null || shown.pluginId !== pluginId) return { claimed: false, delivered: false };
  const first = claim === null;
  claim = { page: shown, up, down };
  if (first) {
    unsubscribeKeys = onVolumeKey(onKey);
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  const delivered = setVolumeKeysClaimed(documentVisible());
  return { claimed: true, delivered };
}

/** Ends `pluginId`'s claim, if it holds one, and gives the keys back. */
export function releaseVolumeKeys(pluginId: string): void {
  if (claim === null || claim.page.pluginId !== pluginId) return;
  claim = null;
  unsubscribeKeys?.();
  unsubscribeKeys = null;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  setVolumeKeysClaimed(false);
}

/** The Plugin holding the claim, or null. */
export function volumeKeysClaimant(): string | null {
  return claim?.page.pluginId ?? null;
}
