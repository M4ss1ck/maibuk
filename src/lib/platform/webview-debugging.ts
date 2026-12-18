export interface WebViewDebuggingBridge {
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
}

function androidWebViewDebugging(): WebViewDebuggingBridge | undefined {
  return (globalThis.window as { MaibukWebViewDebugging?: WebViewDebuggingBridge } | undefined)
    ?.MaibukWebViewDebugging;
}

export function isWebViewDebuggingAvailable(
  bridge: () => WebViewDebuggingBridge | undefined = androidWebViewDebugging
): boolean {
  return bridge() !== undefined;
}

export function isWebViewDebuggingEnabled(
  bridge: () => WebViewDebuggingBridge | undefined = androidWebViewDebugging
): boolean {
  return bridge()?.isEnabled() ?? false;
}

export function setWebViewDebugging(
  enabled: boolean,
  bridge: () => WebViewDebuggingBridge | undefined = androidWebViewDebugging
): boolean {
  const debugging = bridge();
  if (!debugging) return false;
  debugging.setEnabled(enabled);
  return true;
}
