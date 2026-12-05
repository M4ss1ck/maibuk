import type { Locator } from "@playwright/test";

/**
 * Runs, inside a Canvas Widget's frame, the probes a hostile widget would try:
 * reading the host document, finding Tauri's IPC globals, and calling fetch.
 */
export async function probeWidgetIsolation(iframe: Locator) {
  const handle = await iframe.elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("the Widget frame did not load");
  return frame.evaluate(async () => {
    const globals = window as unknown as Record<string, unknown>;
    let parentDocument: "readable" | "blocked";
    try {
      parentDocument = window.parent.document === null ? "blocked" : "readable";
    } catch {
      parentDocument = "blocked";
    }
    const network = await fetch("https://example.com").then(
      () => "ok" as const,
      () => "failed" as const
    );
    return {
      parentDocument,
      tauriInternals: typeof globals.__TAURI_INTERNALS__,
      tauri: typeof globals.__TAURI__,
      network,
    };
  });
}
