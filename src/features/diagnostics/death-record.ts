import {
  androidDeathRecordBridge,
  takeDeathRecordOnce,
  type DeathRecordBridge,
} from "@/features/plugins/crash-containment";
import { recordDiagnostic } from "@/features/diagnostics/repo";
import type {
  DiagnosticRendererDeathReason,
  RendererDeathDiagnosticEvent,
} from "@/features/diagnostics/types";

interface RendererDeathRecordFields {
  at: number;
  didCrash?: boolean;
  foreground?: boolean;
  rendererPriorityAtExit?: number;
}

function parseRendererDeathRecord(raw: string): RendererDeathRecordFields | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.at !== "number" || !Number.isFinite(record.at)) return null;
  const fields: RendererDeathRecordFields = { at: record.at };
  if (typeof record.didCrash === "boolean") fields.didCrash = record.didCrash;
  if (typeof record.foreground === "boolean") fields.foreground = record.foreground;
  if (
    typeof record.rendererPriorityAtExit === "number" &&
    Number.isFinite(record.rendererPriorityAtExit)
  ) {
    fields.rendererPriorityAtExit = record.rendererPriorityAtExit;
  }
  return fields;
}

function deathReason(didCrash: boolean | undefined): DiagnosticRendererDeathReason {
  if (didCrash === true) return "crashed";
  if (didCrash === false) return "exited";
  return "unknown";
}

export async function ingestDeathRecord(
  options: { bridge?: () => DeathRecordBridge | undefined } = {}
): Promise<void> {
  try {
    const bridge = (options.bridge ?? androidDeathRecordBridge)();
    if (!bridge) return;
    const raw = takeDeathRecordOnce(bridge);
    if (raw === null) return;
    const record = parseRendererDeathRecord(raw);
    if (record === null) return;
    const event: RendererDeathDiagnosticEvent = {
      ts: record.at,
      kind: "renderer-death",
      reason: deathReason(record.didCrash),
    };
    if (record.didCrash !== undefined) event.didCrash = record.didCrash;
    if (record.foreground !== undefined) event.foreground = record.foreground;
    if (record.rendererPriorityAtExit !== undefined) {
      event.rendererPriorityAtExit = record.rendererPriorityAtExit;
    }
    await recordDiagnostic(event);
  } catch {
    return;
  }
}
