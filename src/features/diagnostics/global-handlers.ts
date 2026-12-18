import { recordDiagnostic } from "@/features/diagnostics/repo";
import { errorFields, type DiagnosticUnhandledErrorSource } from "@/features/diagnostics/types";

export const UNHANDLED_ERROR_FLOOD_WINDOW_MS = 1_000;

interface LastRecorded {
  source: DiagnosticUnhandledErrorSource;
  errorClass: string;
  at: number;
}

const installedTargets = new WeakSet<EventTarget>();
const lastRecorded = new WeakMap<EventTarget, LastRecorded>();

function shouldRecord(
  target: EventTarget,
  source: DiagnosticUnhandledErrorSource,
  errorClass: string
): boolean {
  const now = Date.now();
  const previous = lastRecorded.get(target);
  if (
    previous !== undefined &&
    previous.source === source &&
    previous.errorClass === errorClass &&
    now - previous.at < UNHANDLED_ERROR_FLOOD_WINDOW_MS
  ) {
    return false;
  }
  lastRecorded.set(target, { source, errorClass, at: now });
  return true;
}

function reportUnhandled(
  target: EventTarget,
  source: DiagnosticUnhandledErrorSource,
  error: unknown
): void {
  const fields = errorFields(error);
  if (!shouldRecord(target, source, fields.errorClass)) return;
  void recordDiagnostic({ kind: "unhandled-error", source, ...fields });
}

export function installUnhandledErrorHandlers(target: EventTarget = window): void {
  if (installedTargets.has(target)) return;
  installedTargets.add(target);
  target.addEventListener("error", (event) => {
    reportUnhandled(target, "error", (event as ErrorEvent).error);
  });
  target.addEventListener("unhandledrejection", (event) => {
    reportUnhandled(target, "rejection", (event as PromiseRejectionEvent).reason);
  });
}
