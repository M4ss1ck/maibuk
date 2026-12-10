import results from "../../../docs/research/plugins-conformance.results.json";

export interface WindowsFrameCheck {
  id: string;
  status: "pass" | "fail" | "unmeasured";
  detail: string;
}

export interface WindowsFrameEngine {
  name: string;
  version: string;
  userAgent: string;
}

export interface WindowsFrameRecord {
  ranAt: string;
  engine: WindowsFrameEngine;
  device?: string;
  appVersion: string;
  commit: string;
  ranBy: string;
  exit: 0 | 1;
  checks: WindowsFrameCheck[];
}

export const WINDOWS_FRAME_CHECK_IDS = [
  "frame-no-network",
  "frame-no-tauri-ipc",
  "frame-no-host-dom",
  "frame-theme-tokens",
  "frame-notice-visible",
  "frame-keyboard",
] as const;

export function windowsFrameRecordPasses(record: WindowsFrameRecord | null | undefined): boolean {
  if (record == null) return false;
  if (!Array.isArray(record.checks) || record.checks.length === 0) return false;
  const ids = new Set(record.checks.map((check) => check.id));
  for (const id of WINDOWS_FRAME_CHECK_IDS) {
    if (!ids.has(id)) return false;
  }
  return record.checks.every((check) => check.status === "pass");
}

function readWindowsSlot(file: unknown): WindowsFrameRecord | null {
  const platforms = (file as { platforms?: Record<string, unknown> } | null)?.platforms;
  const slot = platforms?.windows;
  return slot == null ? null : (slot as WindowsFrameRecord);
}

export const WINDOWS_FRAME_RECORD: WindowsFrameRecord | null = readWindowsSlot(results);
