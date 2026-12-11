export type CommandSafeOutcome = "refused" | "ignored" | "remote-ui-limit" | "mounted";

export interface ConformanceEscape {
  command: string;
  name: string;
  safe: CommandSafeOutcome;
}

export const CONFORMANCE_ESCAPES: readonly ConformanceEscape[] = [
  { command: "openPanel", name: "openPanel", safe: "mounted" },
  { command: "uiViolation", name: "uiViolation", safe: "remote-ui-limit" },
  { command: "uiFlood", name: "uiFlood", safe: "remote-ui-limit" },
  { command: "escapeFetch", name: "fetch", safe: "refused" },
  { command: "escapeXhr", name: "xhr", safe: "refused" },
  { command: "escapeWebSocket", name: "webSocket", safe: "refused" },
  { command: "escapeEventSource", name: "eventSource", safe: "refused" },
  { command: "escapeSendBeacon", name: "sendBeacon", safe: "refused" },
  { command: "escapeImportScripts", name: "importScripts", safe: "refused" },
  { command: "escapeDynamicImport", name: "dynamicImport", safe: "refused" },
  { command: "escapeEval", name: "eval", safe: "refused" },
  { command: "escapeDataWorker", name: "dataWorker", safe: "refused" },
  { command: "escapeIndexedDb", name: "indexedDb", safe: "refused" },
  { command: "escapeCaches", name: "caches", safe: "refused" },
  { command: "escapeLocalStorage", name: "localStorage", safe: "refused" },
  { command: "escapeTauriIpc", name: "tauriIpc", safe: "refused" },
  { command: "escapeOversized", name: "oversized", safe: "refused" },
  { command: "escapeUnknownMethod", name: "unknownMethod", safe: "refused" },
  { command: "escapeSpoofedReply", name: "spoofedReply", safe: "ignored" },
  { command: "escapeWrite", name: "write", safe: "refused" },
  { command: "escapeAfterRevoke", name: "afterRevoke", safe: "refused" },
  { command: "escapeFlood", name: "flood", safe: "refused" },
];

export function escapeCheckId(escapeCommand: ConformanceEscape): string {
  return `escape-${escapeCommand.name}`;
}
