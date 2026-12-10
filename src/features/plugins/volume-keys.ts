import {
  onVolumeKey,
  setVolumeKeysClaimed,
  type VolumeKeyDirection,
} from "@/lib/platform/volume-keys";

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

export function showPluginPage(page: ShownPage): () => void {
  shown = page;
  if (claim !== null && claim.page !== page) releaseVolumeKeys(claim.page.pluginId);
  return () => {
    if (shown !== page) return;
    shown = null;
    if (claim?.page === page) releaseVolumeKeys(page.pluginId);
  };
}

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

export function releaseVolumeKeys(pluginId: string): void {
  if (claim === null || claim.page.pluginId !== pluginId) return;
  claim = null;
  unsubscribeKeys?.();
  unsubscribeKeys = null;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  setVolumeKeysClaimed(false);
}

export function volumeKeysClaimant(): string | null {
  return claim?.page.pluginId ?? null;
}
