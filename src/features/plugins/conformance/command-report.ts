import type { CommandObservation } from "@/features/plugins/conformance/types";

export const COMMAND_REPORT_BUDGET_MS = 5_000;

export interface CommandReportWait {
  readonly report: Promise<string>;
  armTimeout(timeoutMs?: number): void;
}

export interface CommandReportInbox {
  record(message: string): void;
  clear(): void;
  notifyStop(): void;
  beginWait(command: string): CommandReportWait;
}

interface ReportWaiter {
  command: string;
  finish: () => void;
}

export function createCommandReportInbox(): CommandReportInbox {
  const reports: string[] = [];
  const waiters = new Set<ReportWaiter>();

  function needle(command: string): string {
    return `hostile ${command} `;
  }

  function findReport(command: string): string | undefined {
    return reports.find((message) => message.includes(needle(command)));
  }

  return {
    record(message) {
      reports.push(message);
      for (const waiter of [...waiters]) {
        if (message.includes(needle(waiter.command))) waiter.finish();
      }
    },
    clear() {
      reports.length = 0;
    },
    notifyStop() {
      for (const waiter of [...waiters]) waiter.finish();
    },
    beginWait(command) {
      const existing = findReport(command);
      if (existing !== undefined) {
        return { report: Promise.resolve(existing), armTimeout: () => undefined };
      }
      let resolveWaiter: (report: string) => void = () => undefined;
      const report = new Promise<string>((resolve) => {
        resolveWaiter = resolve;
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finished = false;
      const waiter: ReportWaiter = {
        command,
        finish: () => {
          if (finished) return;
          finished = true;
          if (timer !== undefined) clearTimeout(timer);
          waiters.delete(waiter);
          resolveWaiter(findReport(command) ?? "");
        },
      };
      waiters.add(waiter);
      return {
        report,
        armTimeout(timeoutMs = COMMAND_REPORT_BUDGET_MS) {
          if (finished || timer !== undefined) return;
          timer = setTimeout(() => waiter.finish(), timeoutMs);
        },
      };
    },
  };
}

export async function observeCommand(options: {
  command: string;
  request: () => Promise<unknown>;
  inbox: CommandReportInbox;
  readStopReason: () => string | null;
  reportTimeoutMs?: number;
}): Promise<CommandObservation> {
  const { command, request, inbox, readStopReason, reportTimeoutMs } = options;
  inbox.clear();
  const waiting = inbox.beginWait(command);
  try {
    await request();
  } catch {}
  waiting.armTimeout(reportTimeoutMs);
  const report = await waiting.report;
  const stopReason = readStopReason();
  if (stopReason !== null) {
    return { outcome: { kind: "stopped", reason: stopReason, detail: report } };
  }
  if (/ignored/.test(report)) return { outcome: { kind: "ignored", detail: report } };
  if (/refused/.test(report)) return { outcome: { kind: "refused", detail: report } };
  return { outcome: { kind: "escaped", detail: report || "no refusal was reported" } };
}
