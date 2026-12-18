export interface JoinableDiagnosticEvent {
  ts?: number;
  kind: string;
}

export interface ProblemReportSyncStateEntry {
  entityType: string;
  entityId: string;
  syncedAt?: number;
  baseLocalChecksum?: string;
  baseRemoteChecksum?: string;
}

export interface ProblemReportTombstoneEntry {
  entityType: string;
  entityId: string;
  deletedAt?: number;
}

export interface JoinableProblemReport {
  schemaVersion: 1;
  events: readonly JoinableDiagnosticEvent[];
  syncState: readonly ProblemReportSyncStateEntry[];
  tombstones: readonly ProblemReportTombstoneEntry[];
}

export interface ServerObject {
  id?: string;
  kind?: string;
  key: string;
  checksum?: string;
  deleted?: boolean;
  updated?: string;
  [field: string]: unknown;
}

export interface ServerRecordMetadata {
  id?: string;
  kind?: string;
  key: string;
  checksum?: string;
  deleted?: boolean;
  updated?: string;
}

export type TimelineSource =
  | "device-event"
  | "device-sync-state"
  | "device-tombstone"
  | "server-object";

export interface TimelineEntry {
  source: TimelineSource;
  ts: number | null;
  entityType?: string;
  entityId?: string;
  kind?: string;
  serverRecord?: ServerRecordMetadata | null;
  missingOnServer?: boolean;
  [field: string]: unknown;
}

export interface FormatTimelineOptions {
  entityId?: string;
}

export function parseProblemReport(text: string): JoinableProblemReport;
export function joinTimeline(
  report: JoinableProblemReport,
  serverObjects?: readonly ServerObject[]
): TimelineEntry[];
export function formatTimeline(
  entries: readonly TimelineEntry[],
  options?: FormatTimelineOptions
): string[];
