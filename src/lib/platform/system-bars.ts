/**
 * Hides or shows Android's status and navigation bars while a Frame fills the
 * screen (#950). Android's WebView never hides them for the Fullscreen API
 * (wry answers `onShowCustomView` by cancelling it), so MainActivity exposes
 * `window.MaibukSystemBars`. Desktop and web have no bridge: a no-op there.
 */

/** MainActivity's bridge to the window's insets controller. */
export interface SystemBarsBridge {
  setHidden(hidden: boolean): void;
}

/** MainActivity's `window.MaibukSystemBars`, absent off Android. */
function androidSystemBars(): SystemBarsBridge | undefined {
  return (globalThis.window as { MaibukSystemBars?: SystemBarsBridge } | undefined)
    ?.MaibukSystemBars;
}

/** Hides or shows the system bars; returns whether a bridge took the request. */
export function setSystemBarsHidden(
  hidden: boolean,
  bridge: () => SystemBarsBridge | undefined = androidSystemBars
): boolean {
  const bars = bridge();
  if (!bars) return false;
  bars.setHidden(hidden);
  return true;
}
