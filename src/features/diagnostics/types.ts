import { CANVAS_FILE_ITEM_KINDS, type CanvasFileItemCounts } from "@/features/canvas/types";
import type { PluginLifecycleStopReason } from "@/features/plugins/types";
import type {
  ConflictResolver,
  SyncDirection,
  SyncScope,
  SyncTrigger,
} from "@/features/sync/types";

export const SYNC_ITEM_ENTITY_TYPES = [
  "book",
  "chapter",
  "note",
  "canvas",
  "presentation",
] as const;
export type DiagnosticSyncEntityType = (typeof SYNC_ITEM_ENTITY_TYPES)[number];

export const SYNC_ITEM_DECISIONS = [
  "push",
  "pull",
  "conflict",
  "review",
  "deferred",
  "cancelled",
  "skipped",
  "error",
] as const;
export type SyncItemDecision = (typeof SYNC_ITEM_DECISIONS)[number];

export const SYNC_ITEM_CHOICES = [
  "push",
  "pull",
  "cancel",
  "skip",
] as const satisfies readonly Awaited<ReturnType<ConflictResolver>>[];
export type SyncItemChoice = (typeof SYNC_ITEM_CHOICES)[number];

export const SYNC_RUN_TRIGGERS = ["manual", "auto"] as const satisfies readonly SyncTrigger[];
export type DiagnosticSyncTrigger = (typeof SYNC_RUN_TRIGGERS)[number];

export const SYNC_RUN_SCOPES = [
  "all",
  "books",
  "notes",
  "canvases",
  "presentations",
  "metrics",
] as const satisfies readonly SyncScope[];
export type DiagnosticSyncScope = (typeof SYNC_RUN_SCOPES)[number];

export const SYNC_RUN_DIRECTIONS = [
  "bidirectional",
  "pull",
  "push",
] as const satisfies readonly SyncDirection[];
export type DiagnosticSyncDirection = (typeof SYNC_RUN_DIRECTIONS)[number];

export const SYNC_RUN_OUTCOMES = ["ok", "error", "cancelled"] as const;
export type DiagnosticSyncOutcome = (typeof SYNC_RUN_OUTCOMES)[number];

export interface SyncRunDiagnosticCounts {
  pushed: number;
  pulled: number;
  conflicts: number;
  deferred: number;
  errors: number;
}

export const RENDERER_DEATH_REASONS = ["crashed", "exited", "unknown"] as const;
export type DiagnosticRendererDeathReason = (typeof RENDERER_DEATH_REASONS)[number];

export const PLUGIN_STOP_REASONS = [
  "requested",
  "idle",
  "startup-timeout",
  "unresponsive",
  "throttled",
  "remote-ui-limit",
  "out-of-memory",
  "crashed",
] as const satisfies readonly PluginLifecycleStopReason[];
export type DiagnosticPluginStopReason = (typeof PLUGIN_STOP_REASONS)[number];

export const DATABASE_ERROR_PHASES = ["open", "migrate", "query"] as const;
export type DiagnosticDatabaseErrorPhase = (typeof DATABASE_ERROR_PHASES)[number];

export const BACKUP_FAILURE_TRIGGERS = [
  "manual",
  "daily",
  "close",
  "pre-sync",
  "pre-restore",
] as const;
export type DiagnosticBackupFailureTrigger = (typeof BACKUP_FAILURE_TRIGGERS)[number];

export const UNHANDLED_ERROR_SOURCES = ["error", "rejection"] as const;
export type DiagnosticUnhandledErrorSource = (typeof UNHANDLED_ERROR_SOURCES)[number];

export const CANVAS_FILE_OPERATIONS = ["import", "export"] as const;
export type DiagnosticCanvasFileOperation = (typeof CANVAS_FILE_OPERATIONS)[number];

export const CANVAS_FILE_FAILURES = [
  "not-json",
  "not-canvas-file",
  "newer-version",
  "damaged",
  "failed",
] as const;
export type DiagnosticCanvasFileFailure = (typeof CANVAS_FILE_FAILURES)[number];

const BUILT_IN_ERROR_CLASSES: ReadonlySet<string> = new Set([
  "Error",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
  "AggregateError",
  "DOMException",
  "AbortError",
  "ConstraintError",
  "DataCloneError",
  "DataError",
  "EncodingError",
  "HierarchyRequestError",
  "InUseAttributeError",
  "IndexSizeError",
  "InvalidAccessError",
  "InvalidCharacterError",
  "InvalidModificationError",
  "InvalidNodeTypeError",
  "InvalidStateError",
  "NamespaceError",
  "NetworkError",
  "NoModificationAllowedError",
  "NotFoundError",
  "NotReadableError",
  "NotSupportedError",
  "OperationError",
  "QuotaExceededError",
  "ReadOnlyError",
  "SecurityError",
  "TimeoutError",
  "TransactionInactiveError",
  "TypeMismatchError",
  "URLMismatchError",
  "UnknownError",
  "VersionError",
  "WrongDocumentError",
]);

export const DIAGNOSTIC_ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,40}$/;

export function isDiagnosticErrorClass(value: unknown): value is string {
  return typeof value === "string" && BUILT_IN_ERROR_CLASSES.has(value);
}

export function pickNonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

export function pickCanvasFileUnreadable(value: unknown): CanvasFileItemCounts | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const counts: CanvasFileItemCounts = {};
  for (const kind of CANVAS_FILE_ITEM_KINDS) {
    const count = raw[kind];
    if (typeof count === "number" && Number.isInteger(count) && count > 0) counts[kind] = count;
  }
  return Object.keys(counts).length === 0 ? undefined : counts;
}

export function errorFields(err: unknown): { errorClass: string; errorCode?: string } {
  let name: unknown;
  let code: unknown;
  try {
    if (typeof err === "object" && err !== null) {
      const candidate = err as { name?: unknown; code?: unknown };
      name = candidate.name;
      code = candidate.code;
    }
  } catch {
    return { errorClass: "Error" };
  }
  const errorClass = isDiagnosticErrorClass(name) ? name : "Error";
  const errorCode =
    typeof code === "string" && DIAGNOSTIC_ERROR_CODE_PATTERN.test(code) ? code : undefined;
  return errorCode === undefined ? { errorClass } : { errorClass, errorCode };
}

export interface SyncItemDiagnosticEvent {
  ts?: number;
  kind: "sync-item";
  entityType: DiagnosticSyncEntityType;
  entityId: string;
  decision: SyncItemDecision;
  choice?: SyncItemChoice;
  localChecksum?: string;
  baseLocalChecksum?: string;
  baseRemoteChecksum?: string;
  remoteChecksum?: string;
  errorCode?: string;
}

export interface SyncRunDiagnosticEvent {
  ts?: number;
  kind: "sync-run";
  trigger: DiagnosticSyncTrigger;
  scope: DiagnosticSyncScope;
  direction: DiagnosticSyncDirection;
  outcome: DiagnosticSyncOutcome;
  counts?: SyncRunDiagnosticCounts;
  errorCode?: string;
}

export interface RendererDeathDiagnosticEvent {
  ts?: number;
  kind: "renderer-death";
  reason: DiagnosticRendererDeathReason;
  didCrash?: boolean;
  foreground?: boolean;
  rendererPriorityAtExit?: number;
}

export interface PluginStoppedDiagnosticEvent {
  ts?: number;
  kind: "plugin-stopped";
  pluginId: string;
  reason: DiagnosticPluginStopReason;
}

export interface DatabaseErrorDiagnosticEvent {
  ts?: number;
  kind: "database-error";
  phase: DiagnosticDatabaseErrorPhase;
  errorClass: string;
  errorCode?: string;
}

export interface BackupFailureDiagnosticEvent {
  ts?: number;
  kind: "backup-failure";
  trigger: DiagnosticBackupFailureTrigger;
  errorClass: string;
  errorCode?: string;
}

export interface CanvasFileDiagnosticEvent {
  ts?: number;
  kind: "canvas-file";
  operation: DiagnosticCanvasFileOperation;
  reason: DiagnosticCanvasFileFailure;
  schemaVersion?: number;
  sizeBytes?: number;
  unreadable?: CanvasFileItemCounts;
  errorClass?: string;
  errorCode?: string;
}

export interface UnhandledErrorDiagnosticEvent {
  ts?: number;
  kind: "unhandled-error";
  source: DiagnosticUnhandledErrorSource;
  errorClass: string;
}

export type DiagnosticEvent =
  | SyncItemDiagnosticEvent
  | SyncRunDiagnosticEvent
  | RendererDeathDiagnosticEvent
  | PluginStoppedDiagnosticEvent
  | DatabaseErrorDiagnosticEvent
  | BackupFailureDiagnosticEvent
  | CanvasFileDiagnosticEvent
  | UnhandledErrorDiagnosticEvent;

export type DiagnosticEventKind = DiagnosticEvent["kind"];

export type StoredDiagnosticEvent = DiagnosticEvent & { ts: number };
