export interface SystemBarsBridge {
  setHidden(hidden: boolean): void;
}

function androidSystemBars(): SystemBarsBridge | undefined {
  return (globalThis.window as { MaibukSystemBars?: SystemBarsBridge } | undefined)
    ?.MaibukSystemBars;
}

export function setSystemBarsHidden(
  hidden: boolean,
  bridge: () => SystemBarsBridge | undefined = androidSystemBars
): boolean {
  const bars = bridge();
  if (!bars) return false;
  bars.setHidden(hidden);
  return true;
}
