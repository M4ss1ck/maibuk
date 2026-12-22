export { errorFields } from "@/features/diagnostics/types";
export { CANVAS_FILE_FAILURES, CANVAS_FILE_OPERATIONS } from "@/features/diagnostics/types";
export type {
  BackupFailureDiagnosticEvent,
  CanvasFileDiagnosticEvent,
  DatabaseErrorDiagnosticEvent,
  DiagnosticBackupFailureTrigger,
  DiagnosticCanvasFileFailure,
  DiagnosticCanvasFileOperation,
  DiagnosticDatabaseErrorPhase,
  DiagnosticEvent,
  DiagnosticEventKind,
  DiagnosticPluginStopReason,
  DiagnosticRendererDeathReason,
  DiagnosticSyncDirection,
  DiagnosticSyncEntityType,
  DiagnosticSyncOutcome,
  DiagnosticSyncScope,
  DiagnosticSyncTrigger,
  DiagnosticUnhandledErrorSource,
  PluginStoppedDiagnosticEvent,
  RendererDeathDiagnosticEvent,
  StoredDiagnosticEvent,
  SyncItemChoice,
  SyncItemDecision,
  SyncItemDiagnosticEvent,
  SyncRunDiagnosticCounts,
  SyncRunDiagnosticEvent,
  UnhandledErrorDiagnosticEvent,
} from "@/features/diagnostics/types";
export {
  clearDiagnosticLog,
  DIAGNOSTIC_LOG_MAX_AGE_MS,
  DIAGNOSTIC_LOG_MAX_ROWS,
  flushPendingDiagnostics,
  listDiagnosticEvents,
  PENDING_DIAGNOSTIC_QUEUE_MAX,
  queueDiagnosticUntilDatabaseReady,
  recordDiagnostic,
} from "@/features/diagnostics/repo";
export { ingestDeathRecord } from "@/features/diagnostics/death-record";
export {
  installUnhandledErrorHandlers,
  UNHANDLED_ERROR_FLOOD_WINDOW_MS,
} from "@/features/diagnostics/global-handlers";
export {
  buildProblemReport,
  collectProblemReport,
  problemReportFileName,
  problemReportIssueUrl,
  serializeProblemReport,
} from "@/features/diagnostics/problem-report";
export type {
  ProblemReport,
  ProblemReportInput,
  ProblemReportSyncStateEntry,
  ProblemReportTombstoneEntry,
  ProblemReportVersions,
} from "@/features/diagnostics/problem-report";
