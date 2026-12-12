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

const WINDOWS_FRAME_CHECK_STATUSES: ReadonlySet<string> = new Set(["pass", "fail", "unmeasured"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isWindowsFrameCheck(value: unknown): value is WindowsFrameCheck {
  if (!isRecord(value)) return false;
  return (
    isString(value.id) &&
    isString(value.detail) &&
    typeof value.status === "string" &&
    WINDOWS_FRAME_CHECK_STATUSES.has(value.status)
  );
}

function isWindowsFrameCheckArray(value: unknown): value is WindowsFrameCheck[] {
  return Array.isArray(value) && value.every(isWindowsFrameCheck);
}

function isWindowsFrameEngine(value: unknown): value is WindowsFrameEngine {
  if (!isRecord(value)) return false;
  return isString(value.name) && isString(value.version) && isString(value.userAgent);
}

function isWindowsFrameRecord(value: unknown): value is WindowsFrameRecord {
  if (!isRecord(value)) return false;
  if (
    !isNonEmptyString(value.ranAt) ||
    !isNonEmptyString(value.appVersion) ||
    !isNonEmptyString(value.commit) ||
    !isNonEmptyString(value.ranBy)
  ) {
    return false;
  }
  if (!isWindowsFrameEngine(value.engine)) return false;
  if (value.device !== undefined && !isString(value.device)) return false;
  if (value.exit !== 0 && value.exit !== 1) return false;
  const checks: unknown = value.checks;
  if (!isWindowsFrameCheckArray(checks)) return false;
  const ids = new Set(checks.map((check) => check.id));
  return WINDOWS_FRAME_CHECK_IDS.every((id) => ids.has(id));
}

export function readWindowsSlot(file: unknown): WindowsFrameRecord | null {
  if (!isRecord(file)) return null;
  if (!isRecord(file.platforms)) return null;
  const slot: unknown = file.platforms.windows;
  return isWindowsFrameRecord(slot) ? slot : null;
}

export const WINDOWS_FRAME_RECORD: WindowsFrameRecord | null = readWindowsSlot(results);
