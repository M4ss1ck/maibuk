import type { DatabaseAdapter } from "@/lib/platform/types";
import { getAuthorDatabase, peekAuthorDatabase } from "@/lib/db";
import { PLUGIN_ID_PATTERN } from "@/features/plugins/ids";
import { trackAuthorLibraryWork } from "@/features/tutorial/library-switch";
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
  type DiagnosticEvent,
  type DiagnosticEventKind,
  type StoredDiagnosticEvent,
  type SyncRunDiagnosticCounts,
} from "@/features/diagnostics/types";

export const DIAGNOSTIC_LOG_MAX_ROWS = 2000;
export const DIAGNOSTIC_LOG_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const ENTITY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CHECKSUM_PREFIX_PATTERN = /^[0-9a-f]{8}$/;
const COUNT_KEYS = ["pushed", "pulled", "conflicts", "deferred", "errors"] as const;

interface DiagnosticLogRow {
  ts: number;
  kind: string;
  data: string;
}

type SanitizedData = Record<string, unknown>;

interface SanitizedEvent {
  kind: DiagnosticEventKind;
  data: SanitizedData;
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

function sanitizeCounts(value: unknown): SyncRunDiagnosticCounts | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const counts = {} as SyncRunDiagnosticCounts;
  for (const key of COUNT_KEYS) {
    const count = raw[key];
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return undefined;
    counts[key] = count;
  }
  return counts;
}

function sanitizeSyncItem(raw: Record<string, unknown>): SanitizedData | null {
  const entityType = pickUnion(raw.entityType, SYNC_ITEM_ENTITY_TYPES);
  const entityId = pickPattern(raw.entityId, ENTITY_ID_PATTERN);
  const decision = pickUnion(raw.decision, SYNC_ITEM_DECISIONS);
  if (entityType === undefined || entityId === undefined || decision === undefined) return null;
  const data: SanitizedData = { entityType, entityId, decision };
  const choice = pickUnion(raw.choice, SYNC_ITEM_CHOICES);
  if (choice !== undefined) data.choice = choice;
  for (const key of [
    "localChecksum",
    "baseLocalChecksum",
    "baseRemoteChecksum",
    "remoteChecksum",
  ] as const) {
    const checksum = pickPattern(raw[key], CHECKSUM_PREFIX_PATTERN);
    if (checksum !== undefined) data[key] = checksum;
  }
  const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
  if (errorCode !== undefined) data.errorCode = errorCode;
  return data;
}

function sanitizeSyncRun(raw: Record<string, unknown>): SanitizedData | null {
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
  const data: SanitizedData = { trigger, scope, direction, outcome };
  const counts = sanitizeCounts(raw.counts);
  if (counts !== undefined) data.counts = counts;
  const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
  if (errorCode !== undefined) data.errorCode = errorCode;
  return data;
}

function sanitizeRendererDeath(raw: Record<string, unknown>): SanitizedData | null {
  const reason = pickUnion(raw.reason, RENDERER_DEATH_REASONS);
  if (reason === undefined) return null;
  const data: SanitizedData = { reason };
  if (typeof raw.didCrash === "boolean") data.didCrash = raw.didCrash;
  if (typeof raw.foreground === "boolean") data.foreground = raw.foreground;
  if (
    typeof raw.rendererPriorityAtExit === "number" &&
    Number.isFinite(raw.rendererPriorityAtExit)
  ) {
    data.rendererPriorityAtExit = raw.rendererPriorityAtExit;
  }
  return data;
}

function sanitizePluginStopped(raw: Record<string, unknown>): SanitizedData | null {
  const pluginId = pickPattern(raw.pluginId, PLUGIN_ID_PATTERN);
  const reason = pickUnion(raw.reason, PLUGIN_STOP_REASONS);
  if (pluginId === undefined || reason === undefined) return null;
  return { pluginId, reason };
}

function sanitizeDatabaseError(raw: Record<string, unknown>): SanitizedData | null {
  const phase = pickUnion(raw.phase, DATABASE_ERROR_PHASES);
  const errorClass = pickErrorClass(raw.errorClass);
  if (phase === undefined || errorClass === undefined) return null;
  const data: SanitizedData = { phase, errorClass };
  const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
  if (errorCode !== undefined) data.errorCode = errorCode;
  return data;
}

function sanitizeBackupFailure(raw: Record<string, unknown>): SanitizedData | null {
  const trigger = pickUnion(raw.trigger, BACKUP_FAILURE_TRIGGERS);
  const errorClass = pickErrorClass(raw.errorClass);
  if (trigger === undefined || errorClass === undefined) return null;
  const data: SanitizedData = { trigger, errorClass };
  const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
  if (errorCode !== undefined) data.errorCode = errorCode;
  return data;
}

function sanitizeCanvasFile(raw: Record<string, unknown>): SanitizedData | null {
  const operation = pickUnion(raw.operation, CANVAS_FILE_OPERATIONS);
  const reason = pickUnion(raw.reason, CANVAS_FILE_FAILURES);
  if (operation === undefined || reason === undefined) return null;
  const data: SanitizedData = { operation, reason };
  const schemaVersion = pickNonNegativeInteger(raw.schemaVersion);
  if (schemaVersion !== undefined) data.schemaVersion = schemaVersion;
  const sizeBytes = pickNonNegativeInteger(raw.sizeBytes);
  if (sizeBytes !== undefined) data.sizeBytes = sizeBytes;
  const unreadable = pickCanvasFileUnreadable(raw.unreadable);
  if (unreadable !== undefined) data.unreadable = unreadable;
  const errorClass = pickErrorClass(raw.errorClass);
  if (errorClass !== undefined) data.errorClass = errorClass;
  const errorCode = pickPattern(raw.errorCode, DIAGNOSTIC_ERROR_CODE_PATTERN);
  if (errorCode !== undefined) data.errorCode = errorCode;
  return data;
}

function sanitizeUnhandledError(raw: Record<string, unknown>): SanitizedData | null {
  const source = pickUnion(raw.source, UNHANDLED_ERROR_SOURCES);
  const errorClass = pickErrorClass(raw.errorClass);
  if (source === undefined || errorClass === undefined) return null;
  return { source, errorClass };
}

function sanitizeEvent(raw: unknown): SanitizedEvent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  switch (record.kind) {
    case "sync-item": {
      const data = sanitizeSyncItem(record);
      return data === null ? null : { kind: "sync-item", data };
    }
    case "sync-run": {
      const data = sanitizeSyncRun(record);
      return data === null ? null : { kind: "sync-run", data };
    }
    case "renderer-death": {
      const data = sanitizeRendererDeath(record);
      return data === null ? null : { kind: "renderer-death", data };
    }
    case "plugin-stopped": {
      const data = sanitizePluginStopped(record);
      return data === null ? null : { kind: "plugin-stopped", data };
    }
    case "database-error": {
      const data = sanitizeDatabaseError(record);
      return data === null ? null : { kind: "database-error", data };
    }
    case "backup-failure": {
      const data = sanitizeBackupFailure(record);
      return data === null ? null : { kind: "backup-failure", data };
    }
    case "canvas-file": {
      const data = sanitizeCanvasFile(record);
      return data === null ? null : { kind: "canvas-file", data };
    }
    case "unhandled-error": {
      const data = sanitizeUnhandledError(record);
      return data === null ? null : { kind: "unhandled-error", data };
    }
    default:
      return null;
  }
}

function eventTimestamp(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : Date.now();
}

function parseStoredEvent(row: DiagnosticLogRow): StoredDiagnosticEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.data);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const sanitized = sanitizeEvent({ ...(parsed as Record<string, unknown>), kind: row.kind });
  if (sanitized === null) return null;
  return {
    ...sanitized.data,
    kind: sanitized.kind,
    ts: Number(row.ts),
  } as StoredDiagnosticEvent;
}

export const PENDING_DIAGNOSTIC_QUEUE_MAX = 20;

interface PreparedDiagnosticEvent {
  ts: number;
  kind: DiagnosticEventKind;
  data: SanitizedData;
}

const pendingDiagnostics: PreparedDiagnosticEvent[] = [];

async function diagnosticLogEnabled(): Promise<boolean> {
  try {
    const { useSettingsStore } = await import("@/features/settings/store");
    return useSettingsStore.getState().diagnosticLogEnabled;
  } catch {
    return false;
  }
}

function prepareDiagnosticEvent(event: DiagnosticEvent): PreparedDiagnosticEvent | null {
  const sanitized = sanitizeEvent(event);
  if (sanitized === null) return null;
  const rawTs =
    typeof event === "object" && event !== null ? (event as { ts?: unknown }).ts : undefined;
  return { ts: eventTimestamp(rawTs), kind: sanitized.kind, data: sanitized.data };
}

async function pruneDiagnosticLog(db: DatabaseAdapter, now: number): Promise<void> {
  await db.execute("DELETE FROM diagnostic_log WHERE ts < ?", [now - DIAGNOSTIC_LOG_MAX_AGE_MS]);
  await db.execute(
    "DELETE FROM diagnostic_log WHERE id NOT IN (SELECT id FROM diagnostic_log ORDER BY ts DESC, id DESC LIMIT ?)",
    [DIAGNOSTIC_LOG_MAX_ROWS]
  );
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

async function isDuplicateSyncItem(
  db: DatabaseAdapter,
  event: PreparedDiagnosticEvent
): Promise<boolean> {
  if (event.kind !== "sync-item") return false;
  const { entityType, entityId } = event.data;
  if (typeof entityType !== "string" || typeof entityId !== "string") return false;
  const rows = await db.select<{ data: string }[]>(
    "SELECT data FROM diagnostic_log WHERE kind = 'sync-item' AND data LIKE ? AND data LIKE ? ORDER BY ts DESC, id DESC",
    [`%"entityType":${JSON.stringify(entityType)}%`, `%"entityId":${JSON.stringify(entityId)}%`]
  );
  const current = canonicalJson(event.data);
  for (const row of rows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.data);
    } catch {
      continue;
    }
    if (typeof parsed !== "object" || parsed === null) continue;
    const record = parsed as Record<string, unknown>;
    if (record.entityType !== entityType || record.entityId !== entityId) continue;
    return canonicalJson(parsed) === current;
  }
  return false;
}

async function writeDiagnosticEvent(
  db: DatabaseAdapter,
  event: PreparedDiagnosticEvent
): Promise<void> {
  if (await isDuplicateSyncItem(db, event)) return;
  await db.execute("INSERT INTO diagnostic_log (ts, kind, data) VALUES (?, ?, ?)", [
    event.ts,
    event.kind,
    JSON.stringify(event.data),
  ]);
  await pruneDiagnosticLog(db, Date.now());
}

export function queueDiagnosticUntilDatabaseReady(event: DiagnosticEvent): void {
  try {
    if (pendingDiagnostics.length >= PENDING_DIAGNOSTIC_QUEUE_MAX) return;
    const prepared = prepareDiagnosticEvent(event);
    if (prepared === null) return;
    pendingDiagnostics.push(prepared);
  } catch {
    return;
  }
}

export async function flushPendingDiagnostics(db: DatabaseAdapter): Promise<void> {
  if (pendingDiagnostics.length === 0) return;
  try {
    if (!(await diagnosticLogEnabled())) {
      pendingDiagnostics.length = 0;
      return;
    }
    const pending = pendingDiagnostics.splice(0, pendingDiagnostics.length);
    for (const event of pending) {
      await writeDiagnosticEvent(db, event);
    }
  } catch {
    return;
  }
}

export async function recordDiagnostic(event: DiagnosticEvent): Promise<void> {
  try {
    if (!(await diagnosticLogEnabled())) return;
    const prepared = prepareDiagnosticEvent(event);
    if (prepared === null) return;
    const db = await peekAuthorDatabase();
    if (db === null) {
      queueDiagnosticUntilDatabaseReady(event);
      return;
    }
    await trackAuthorLibraryWork(writeDiagnosticEvent(db, prepared));
  } catch {
    return;
  }
}

export async function listDiagnosticEvents(): Promise<StoredDiagnosticEvent[]> {
  const db = await getAuthorDatabase();
  const rows = await db.select<DiagnosticLogRow[]>(
    "SELECT ts, kind, data FROM diagnostic_log ORDER BY ts ASC, id ASC"
  );
  const events: StoredDiagnosticEvent[] = [];
  for (const row of rows) {
    const event = parseStoredEvent(row);
    if (event !== null) events.push(event);
  }
  return events;
}

export async function clearDiagnosticLog(): Promise<void> {
  const db = await getAuthorDatabase();
  await db.execute("DELETE FROM diagnostic_log");
}
