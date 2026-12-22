import { APP_VERSION, REPOSITORY } from "@/constants";
import { getAuthorDatabase } from "@/lib/db";
import { PLUGIN_ID_PATTERN } from "@/features/plugins/ids";
import { currentSettingsPlatform } from "@/features/settings/rows";
import { ENTITY_ID_PATTERN, listDiagnosticEvents } from "@/features/diagnostics/repo";
import {
  BACKUP_FAILURE_TRIGGERS,
  CANVAS_FILE_FAILURES,
  CANVAS_FILE_OPERATIONS,
  DATABASE_ERROR_PHASES,
  DIAGNOSTIC_ERROR_CODE_PATTERN,
  isDiagnosticErrorClass,
  pickCanvasFileUnreadable,
  pickNonNegativeInteger,
  PLUGIN_STOP_REASONS,
  RENDERER_DEATH_REASONS,
  SYNC_ITEM_CHOICES,
  SYNC_ITEM_DECISIONS,
  SYNC_ITEM_ENTITY_TYPES,
  SYNC_RUN_DIRECTIONS,
  SYNC_RUN_OUTCOMES,
  SYNC_RUN_SCOPES,
  SYNC_RUN_TRIGGERS,
  UNHANDLED_ERROR_SOURCES,
  type BackupFailureDiagnosticEvent,
  type CanvasFileDiagnosticEvent,
  type DatabaseErrorDiagnosticEvent,
  type DiagnosticSyncEntityType,
  type PluginStoppedDiagnosticEvent,
  type RendererDeathDiagnosticEvent,
  type StoredDiagnosticEvent,
  type SyncItemDiagnosticEvent,
  type SyncRunDiagnosticCounts,
  type SyncRunDiagnosticEvent,
  type UnhandledErrorDiagnosticEvent,
} from "@/features/diagnostics/types";

const PROBLEM_REPORT_SCHEMA_VERSION = 1 as const;
const ISSUE_URL_BASE = `https://github.com/${REPOSITORY}/issues/new`;
const ISSUE_TITLE = "Problem report";
const MAX_ISSUE_URL_LENGTH = 1800;
const WEBVIEW_VERSION_PATTERN = /Chrome\/(\d+)/;
const HEX_PATTERN = /^[0-9a-fA-F]+$/;
const CHECKSUM_LENGTH = 8;
const COUNT_KEYS = ["pushed", "pulled", "conflicts", "deferred", "errors"] as const;
const EVENT_KINDS = [
  "sync-item",
  "sync-run",
  "renderer-death",
  "plugin-stopped",
  "database-error",
  "backup-failure",
  "canvas-file",
  "unhandled-error",
] as const;

export interface ProblemReportVersions {
  app: string;
  platform: string;
  os?: string;
  webview?: string;
}

export interface ProblemReportSyncStateEntry {
  entityType: DiagnosticSyncEntityType;
  entityId: string;
  syncedAt?: number;
  baseLocalChecksum?: string;
  baseRemoteChecksum?: string;
}

export interface ProblemReportTombstoneEntry {
  entityType: DiagnosticSyncEntityType;
  entityId: string;
  deletedAt?: number;
}

export interface ProblemReportInput {
  events: readonly StoredDiagnosticEvent[];
  versions: ProblemReportVersions;
  syncState: readonly ProblemReportSyncStateEntry[];
  tombstones: readonly ProblemReportTombstoneEntry[];
  generatedAt: number;
}

export interface ProblemReport {
  schemaVersion: typeof PROBLEM_REPORT_SCHEMA_VERSION;
  generatedAt: number;
  versions: ProblemReportVersions;
  events: StoredDiagnosticEvent[];
  syncState: ProblemReportSyncStateEntry[];
  tombstones: ProblemReportTombstoneEntry[];
}

interface SyncStateRow {
  entity_type: string;
  entity_id: string;
  synced_at: number;
  local_checksum: string;
  remote_checksum: string;
}

interface TombstoneRow {
  entity_type: string;
  entity_id: string;
  deleted_at: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function pickUnion<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function pickPattern(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

function pickErrorClass(value: unknown): string | undefined {
  return isDiagnosticErrorClass(value) ? value : undefined;
}

function normalizeChecksum(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value.length < CHECKSUM_LENGTH || !HEX_PATTERN.test(value)) return undefined;
  return value.slice(0, CHECKSUM_LENGTH).toLowerCase();
}

function cloneCounts(value: unknown): SyncRunDiagnosticCounts | undefined {
  if (!isRecord(value)) return undefined;
  const counts = {} as SyncRunDiagnosticCounts;
  for (const key of COUNT_KEYS) {
    const count = finiteNumber(value[key]);
    if (count === undefined || count < 0) return undefined;
    counts[key] = count;
  }
  return counts;
}

function cloneEvent(raw: unknown): StoredDiagnosticEvent | null {
  if (!isRecord(raw)) return null;
  const ts = finiteNumber(raw.ts);
  if (ts === undefined) return null;
  switch (raw.kind) {
    case "sync-item": {
      const entityType = pickUnion(raw.entityType, SYNC_ITEM_ENTITY_TYPES);
      const entityId = pickPattern(raw.entityId, ENTITY_ID_PATTERN);
      const decision = pickUnion(raw.decision, SYNC_ITEM_DECISIONS);
      if (entityType === undefined || entityId === undefined || decision === undefined) return null;
      const event: SyncItemDiagnosticEvent & { ts: number } = {
        ts,
        kind: "sync-item",
        entityType,
        entityId,
        decision,
      };
      const choice = pickUnion(raw.choice, SYNC_ITEM_CHOICES);
      if (choice !== undefined) event.choice = choice;
      const localChecksum = normalizeChecksum(raw.localChecksum);
      if (localChecksum !== undefined) event.localChecksum = localChecksum;
      const baseLocalChecksum = normalizeChecksum(raw.baseLocalChecksum);
      if (baseLocalChecksum !== undefined) event.baseLocalChecksum = baseLocalChecksum;
      const baseRemoteChecksum = normalizeChecksum(raw.baseRemoteChecksum);
      if (baseRemoteChecksum !== undefined) event.baseRemoteChecksum = baseRemoteChecksum;
      const remoteChecksum = normalizeChecksum(raw.remoteChecksum);
      if (remoteChecksum !== undefined) event.remoteChecksum = remoteChecksum;
      const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
      if (errorCode !== undefined) event.errorCode = errorCode;
      return event;
    }
    case "sync-run": {
      const trigger = pickUnion(raw.trigger, SYNC_RUN_TRIGGERS);
      const scope = pickUnion(raw.scope, SYNC_RUN_SCOPES);
      const direction = pickUnion(raw.direction, SYNC_RUN_DIRECTIONS);
      const outcome = pickUnion(raw.outcome, SYNC_RUN_OUTCOMES);
      if (
        trigger === undefined ||
        scope === undefined ||
        direction === undefined ||
        outcome === undefined
      ) {
        return null;
      }
      const event: SyncRunDiagnosticEvent & { ts: number } = {
        ts,
        kind: "sync-run",
        trigger,
        scope,
        direction,
        outcome,
      };
      const counts = cloneCounts(raw.counts);
      if (counts !== undefined) event.counts = counts;
      const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
      if (errorCode !== undefined) event.errorCode = errorCode;
      return event;
    }
    case "renderer-death": {
      const reason = pickUnion(raw.reason, RENDERER_DEATH_REASONS);
      if (reason === undefined) return null;
      const event: RendererDeathDiagnosticEvent & { ts: number } = {
        ts,
        kind: "renderer-death",
        reason,
      };
      if (typeof raw.didCrash === "boolean") event.didCrash = raw.didCrash;
      if (typeof raw.foreground === "boolean") event.foreground = raw.foreground;
      const rendererPriorityAtExit = finiteNumber(raw.rendererPriorityAtExit);
      if (rendererPriorityAtExit !== undefined) {
        event.rendererPriorityAtExit = rendererPriorityAtExit;
      }
      return event;
    }
    case "plugin-stopped": {
      const pluginId = pickPattern(raw.pluginId, PLUGIN_ID_PATTERN);
      const reason = pickUnion(raw.reason, PLUGIN_STOP_REASONS);
      if (pluginId === undefined || reason === undefined) return null;
      const event: PluginStoppedDiagnosticEvent & { ts: number } = {
        ts,
        kind: "plugin-stopped",
        pluginId,
        reason,
      };
      return event;
    }
    case "database-error": {
      const phase = pickUnion(raw.phase, DATABASE_ERROR_PHASES);
      const errorClass = pickErrorClass(raw.errorClass);
      if (phase === undefined || errorClass === undefined) return null;
      const event: DatabaseErrorDiagnosticEvent & { ts: number } = {
        ts,
        kind: "database-error",
        phase,
        errorClass,
      };
      const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
      if (errorCode !== undefined) event.errorCode = errorCode;
      return event;
    }
    case "backup-failure": {
      const trigger = pickUnion(raw.trigger, BACKUP_FAILURE_TRIGGERS);
      const errorClass = pickErrorClass(raw.errorClass);
      if (trigger === undefined || errorClass === undefined) return null;
      const event: BackupFailureDiagnosticEvent & { ts: number } = {
        ts,
        kind: "backup-failure",
        trigger,
        errorClass,
      };
      const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
      if (errorCode !== undefined) event.errorCode = errorCode;
      return event;
    }
    case "canvas-file": {
      const operation = pickUnion(raw.operation, CANVAS_FILE_OPERATIONS);
      const reason = pickUnion(raw.reason, CANVAS_FILE_FAILURES);
      if (operation === undefined || reason === undefined) return null;
      const event: CanvasFileDiagnosticEvent & { ts: number } = {
        ts,
        kind: "canvas-file",
        operation,
        reason,
      };
      const schemaVersion = pickNonNegativeInteger(raw.schemaVersion);
      if (schemaVersion !== undefined) event.schemaVersion = schemaVersion;
      const sizeBytes = pickNonNegativeInteger(raw.sizeBytes);
      if (sizeBytes !== undefined) event.sizeBytes = sizeBytes;
      const unreadable = pickCanvasFileUnreadable(raw.unreadable);
      if (unreadable !== undefined) event.unreadable = unreadable;
      const errorClass = pickErrorClass(raw.errorClass);
      if (errorClass !== undefined) event.errorClass = errorClass;
      const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
      if (errorCode !== undefined) event.errorCode = errorCode;
      return event;
    }
    case "unhandled-error": {
      const source = pickUnion(raw.source, UNHANDLED_ERROR_SOURCES);
      const errorClass = pickErrorClass(raw.errorClass);
      if (source === undefined || errorClass === undefined) return null;
      const event: UnhandledErrorDiagnosticEvent & { ts: number } = {
        ts,
        kind: "unhandled-error",
        source,
        errorClass,
      };
      return event;
    }
    default:
      return null;
  }
}

function cloneEvents(events: readonly StoredDiagnosticEvent[]): StoredDiagnosticEvent[] {
  const cloned: StoredDiagnosticEvent[] = [];
  for (const raw of events) {
    const event = cloneEvent(raw);
    if (event !== null) cloned.push(event);
  }
  return cloned;
}

function cloneVersions(input: ProblemReportVersions): ProblemReportVersions {
  const versions: ProblemReportVersions = {
    app: typeof input.app === "string" ? input.app : "unknown",
    platform: typeof input.platform === "string" ? input.platform : "unknown",
  };
  if (typeof input.os === "string" && input.os.length > 0) versions.os = input.os;
  if (typeof input.webview === "string" && input.webview.length > 0) {
    versions.webview = input.webview;
  }
  return versions;
}

function cloneSyncState(
  entries: readonly ProblemReportSyncStateEntry[]
): ProblemReportSyncStateEntry[] {
  const cloned: ProblemReportSyncStateEntry[] = [];
  for (const raw of entries) {
    if (!isRecord(raw)) continue;
    const entityType = pickUnion(raw.entityType, SYNC_ITEM_ENTITY_TYPES);
    const entityId = pickPattern(raw.entityId, ENTITY_ID_PATTERN);
    if (entityType === undefined || entityId === undefined) continue;
    const entry: ProblemReportSyncStateEntry = { entityType, entityId };
    const syncedAt = finiteNumber(raw.syncedAt);
    if (syncedAt !== undefined) entry.syncedAt = syncedAt;
    const baseLocalChecksum = normalizeChecksum(raw.baseLocalChecksum);
    if (baseLocalChecksum !== undefined) entry.baseLocalChecksum = baseLocalChecksum;
    const baseRemoteChecksum = normalizeChecksum(raw.baseRemoteChecksum);
    if (baseRemoteChecksum !== undefined) entry.baseRemoteChecksum = baseRemoteChecksum;
    cloned.push(entry);
  }
  return cloned;
}

function cloneTombstones(
  entries: readonly ProblemReportTombstoneEntry[]
): ProblemReportTombstoneEntry[] {
  const cloned: ProblemReportTombstoneEntry[] = [];
  for (const raw of entries) {
    if (!isRecord(raw)) continue;
    const entityType = pickUnion(raw.entityType, SYNC_ITEM_ENTITY_TYPES);
    const entityId = pickPattern(raw.entityId, ENTITY_ID_PATTERN);
    if (entityType === undefined || entityId === undefined) continue;
    const entry: ProblemReportTombstoneEntry = { entityType, entityId };
    const deletedAt = finiteNumber(raw.deletedAt);
    if (deletedAt !== undefined) entry.deletedAt = deletedAt;
    cloned.push(entry);
  }
  return cloned;
}

export function buildProblemReport(input: ProblemReportInput): ProblemReport {
  return {
    schemaVersion: PROBLEM_REPORT_SCHEMA_VERSION,
    generatedAt: finiteNumber(input.generatedAt) ?? 0,
    versions: cloneVersions(input.versions),
    events: cloneEvents(input.events),
    syncState: cloneSyncState(input.syncState),
    tombstones: cloneTombstones(input.tombstones),
  };
}

function webViewVersion(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  const userAgent = (navigator as { userAgent?: unknown }).userAgent;
  if (typeof userAgent !== "string") return undefined;
  const match = WEBVIEW_VERSION_PATTERN.exec(userAgent);
  return match === null ? undefined : `Chrome/${match[1]}`;
}

export async function collectProblemReport(): Promise<ProblemReport> {
  const events = await listDiagnosticEvents();
  const db = await getAuthorDatabase();
  const syncRows = await db.select<SyncStateRow[]>(
    `SELECT entity_type, entity_id, synced_at, local_checksum, remote_checksum
     FROM sync_state
     ORDER BY entity_type ASC, entity_id ASC`
  );
  const tombstoneRows = await db.select<TombstoneRow[]>(
    `SELECT entity_type, entity_id, deleted_at
     FROM sync_tombstones
     ORDER BY entity_type ASC, entity_id ASC`
  );
  const versions: ProblemReportVersions = {
    app: APP_VERSION,
    platform: currentSettingsPlatform(),
  };
  const webview = webViewVersion();
  if (webview !== undefined) versions.webview = webview;
  return buildProblemReport({
    events,
    versions,
    syncState: syncRows.map((row) => {
      const entry: ProblemReportSyncStateEntry = {
        entityType: row.entity_type as DiagnosticSyncEntityType,
        entityId: row.entity_id,
      };
      const syncedAt = finiteNumber(Number(row.synced_at));
      if (syncedAt !== undefined) entry.syncedAt = syncedAt;
      if (typeof row.local_checksum === "string") entry.baseLocalChecksum = row.local_checksum;
      if (typeof row.remote_checksum === "string") entry.baseRemoteChecksum = row.remote_checksum;
      return entry;
    }),
    tombstones: tombstoneRows.map((row) => {
      const entry: ProblemReportTombstoneEntry = {
        entityType: row.entity_type as DiagnosticSyncEntityType,
        entityId: row.entity_id,
      };
      const deletedAt = finiteNumber(Number(row.deleted_at));
      if (deletedAt !== undefined) entry.deletedAt = deletedAt;
      return entry;
    }),
    generatedAt: Date.now(),
  });
}

export function problemReportFileName(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `maibuk-problem-report-${year}-${month}-${day}.json`;
}

function eventCountLines(events: readonly StoredDiagnosticEvent[]): string[] {
  const counts = new Map<string, number>();
  for (const event of events) {
    const kind = typeof event.kind === "string" ? event.kind : "unknown";
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const lines: string[] = [];
  for (const kind of EVENT_KINDS) {
    const count = counts.get(kind);
    if (count !== undefined) {
      lines.push(`- ${kind}: ${count}`);
      counts.delete(kind);
    }
  }
  for (const [kind, count] of counts) lines.push(`- ${kind}: ${count}`);
  return lines;
}

function lastEventTimestamp(events: readonly StoredDiagnosticEvent[]): number | undefined {
  let last: number | undefined;
  for (const event of events) {
    const ts = finiteNumber(event.ts);
    if (ts !== undefined && (last === undefined || ts > last)) last = ts;
  }
  return last;
}

function issueSummary(report: ProblemReport): string {
  const lines: string[] = [
    "Problem report",
    "",
    `App: ${report.versions.app}`,
    `Platform: ${report.versions.platform}`,
  ];
  if (report.versions.os !== undefined) lines.push(`OS: ${report.versions.os}`);
  if (report.versions.webview !== undefined) lines.push(`WebView: ${report.versions.webview}`);
  lines.push(`Events: ${report.events.length}`);
  lines.push(...eventCountLines(report.events));
  const lastTs = lastEventTimestamp(report.events);
  if (lastTs === undefined) {
    lines.push("Last event: none");
  } else {
    const date = new Date(lastTs);
    lines.push(`Last event: ${Number.isNaN(date.getTime()) ? String(lastTs) : date.toISOString()}`);
  }
  lines.push("");
  lines.push(
    `Please attach the saved file ${problemReportFileName(new Date(report.generatedAt))} to this issue.`
  );
  return lines.join("\n");
}

function sliceWithoutLoneSurrogate(text: string, maxCodeUnits: number): string {
  let end = Math.min(text.length, Math.max(0, maxCodeUnits));
  if (end > 0) {
    const code = text.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  }
  return text.slice(0, end);
}

export function problemReportIssueUrl(report: ProblemReport): string {
  const prefix = `${ISSUE_URL_BASE}?title=${encodeURIComponent(ISSUE_TITLE)}&body=`;
  let summary = issueSummary(report);
  let url = prefix + encodeURIComponent(summary);
  while (url.length >= MAX_ISSUE_URL_LENGTH && summary.length > 0) {
    const excess = url.length - (MAX_ISSUE_URL_LENGTH - 1);
    summary = sliceWithoutLoneSurrogate(summary, summary.length - Math.max(excess, 1));
    url = prefix + encodeURIComponent(summary);
  }
  return url;
}

export function serializeProblemReport(report: ProblemReport): string {
  return JSON.stringify(report, null, 2);
}
