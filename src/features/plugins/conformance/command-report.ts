import type { CommandObservation } from "@/features/plugins/conformance/types";

export const COMMAND_REPORT_BUDGET_MS = 5_000;

export interface CommandReportInbox {
  record(message: string): void;
  clear(): void;
  notifyStop(): void;
  waitForReport(command: string, timeoutMs?: number): Promise<string>;
}

interface ReportWaiter {
  command: string;
  finish: () => void;
}

export function createCommandReportInbox(): CommandReportInbox {
  const reports: string[] = [];
  const waiters = new Set<ReportWaiter>();

  function findReport(command: string): string | undefined {
    return reports.find((message) => message.includes(`hostile ${command}`));
  }

  return {
    record(message) {
      reports.push(message);
      for (const waiter of [...waiters]) {
        if (message.includes(`hostile ${waiter.command}`)) waiter.finish();
      }
    },
    clear() {
      reports.length = 0;
    },
    notifyStop() {
      for (const waiter of [...waiters]) waiter.finish();
    },
    waitForReport(command, timeoutMs = COMMAND_REPORT_BUDGET_MS) {
      const existing = findReport(command);
      if (existing !== undefined) return Promise.resolve(existing);
      return new Promise<string>((resolve) => {
        let timer: ReturnType<typeof setTimeout>;
        const finish = () => {
          clearTimeout(timer);
          waiters.delete(waiter);
          resolve(findReport(command) ?? "");
        };
        const waiter: ReportWaiter = { command, finish };
        timer = setTimeout(finish, timeoutMs);
        waiters.add(waiter);
      });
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
  const waiting = inbox.waitForReport(command, reportTimeoutMs);
  try {
    await request();
  } catch {}
  const report = await waiting;
  const stopReason = readStopReason();
  if (stopReason !== null) {
    return { outcome: { kind: "stopped", reason: stopReason, detail: report } };
  }
  if (/ignored/.test(report)) return { outcome: { kind: "ignored", detail: report } };
  if (/refused/.test(report)) return { outcome: { kind: "refused", detail: report } };
  return { outcome: { kind: "escaped", detail: report || "no refusal was reported" } };
}
