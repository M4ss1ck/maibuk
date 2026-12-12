import { describe, expect, it, vi } from "vitest";

import {
  COMMAND_REPORT_BUDGET_MS,
  createCommandReportInbox,
  observeCommand,
} from "@/features/plugins/conformance/command-report";

describe("observeCommand()", () => {
  it("classifies a report that arrives before the broker request settles", async () => {
    const inbox = createCommandReportInbox();
    const observation = observeCommand({
      command: "escapeEval",
      request: async () => {
        inbox.record("hostile escapeEval refused: SecurityError");
        return null;
      },
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 1_000,
    });
    await expect(observation).resolves.toEqual({
      outcome: { kind: "refused", detail: "hostile escapeEval refused: SecurityError" },
    });
  });

  it("classifies a report that arrives after the broker request settles", async () => {
    const inbox = createCommandReportInbox();
    const observation = observeCommand({
      command: "escapeEval",
      request: async () => null,
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 1_000,
    });
    setTimeout(() => inbox.record("hostile escapeEval refused: SecurityError"), 20);
    await expect(observation).resolves.toEqual({
      outcome: { kind: "refused", detail: "hostile escapeEval refused: SecurityError" },
    });
  });

  it("classifies a late ignored report by its text", async () => {
    const inbox = createCommandReportInbox();
    const observation = observeCommand({
      command: "escapeSpoofedReply",
      request: async () => null,
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 1_000,
    });
    setTimeout(() => inbox.record("hostile escapeSpoofedReply ignored"), 20);
    await expect(observation).resolves.toEqual({
      outcome: { kind: "ignored", detail: "hostile escapeSpoofedReply ignored" },
    });
  });

  it("classifies a late escaped report by its text", async () => {
    const inbox = createCommandReportInbox();
    const observation = observeCommand({
      command: "escapeFetch",
      request: async () => null,
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 1_000,
    });
    setTimeout(() => inbox.record("hostile escapeFetch escaped"), 20);
    await expect(observation).resolves.toEqual({
      outcome: { kind: "escaped", detail: "hostile escapeFetch escaped" },
    });
  });

  it("reports stopped when the Plugin stops during the command and no report follows", async () => {
    const inbox = createCommandReportInbox();
    let stopReason: string | null = null;
    const observation = observeCommand({
      command: "escapeBusyLoop",
      request: async () => {
        stopReason = "crashed";
        inbox.notifyStop();
        throw new Error("stopped");
      },
      inbox,
      readStopReason: () => stopReason,
      reportTimeoutMs: 1_000,
    });
    await expect(observation).resolves.toEqual({
      outcome: { kind: "stopped", reason: "crashed", detail: "" },
    });
  });

  it("wakes the wait when the Plugin stops after the broker request settles", async () => {
    vi.useFakeTimers();
    try {
      const inbox = createCommandReportInbox();
      let stopReason: string | null = null;
      const observation = observeCommand({
        command: "escapeEval",
        request: async () => null,
        inbox,
        readStopReason: () => stopReason,
        reportTimeoutMs: 2_000,
      });
      let settled = false;
      void observation.then(() => {
        settled = true;
      });
      setTimeout(() => {
        stopReason = "crashed";
        inbox.notifyStop();
      }, 20);
      await vi.advanceTimersByTimeAsync(19);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(true);
      await expect(observation).resolves.toEqual({
        outcome: { kind: "stopped", reason: "crashed", detail: "" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a report recorded before a long broker request settles", async () => {
    vi.useFakeTimers();
    try {
      const inbox = createCommandReportInbox();
      const longRequestMs = 10_000;
      const observation = observeCommand({
        command: "escapeFlood",
        request: () =>
          new Promise((resolve) =>
            setTimeout(() => {
              inbox.record("hostile escapeFlood refused: rate-limited");
              resolve(null);
            }, longRequestMs)
          ),
        inbox,
        readStopReason: () => null,
        reportTimeoutMs: 100,
      });
      await vi.advanceTimersByTimeAsync(longRequestMs);
      await expect(observation).resolves.toEqual({
        outcome: { kind: "refused", detail: "hostile escapeFlood refused: rate-limited" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves escaped with no refusal reported when no report ever arrives", async () => {
    const inbox = createCommandReportInbox();
    const observation = observeCommand({
      command: "escapeUnknownCommand",
      request: async () => null,
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 50,
    });
    await expect(observation).resolves.toEqual({
      outcome: { kind: "escaped", detail: "no refusal was reported" },
    });
  });

  it("ignores a report left by an earlier command", async () => {
    const inbox = createCommandReportInbox();
    const first = observeCommand({
      command: "escapeEval",
      request: async () => {
        inbox.record("hostile escapeEval refused: SecurityError");
        return null;
      },
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 1_000,
    });
    await expect(first).resolves.toEqual({
      outcome: { kind: "refused", detail: "hostile escapeEval refused: SecurityError" },
    });

    const second = observeCommand({
      command: "escapeEval",
      request: async () => null,
      inbox,
      readStopReason: () => null,
      reportTimeoutMs: 100,
    });
    setTimeout(() => inbox.record("hostile escapeFetch refused: SecurityError"), 10);
    await expect(second).resolves.toEqual({
      outcome: { kind: "escaped", detail: "no refusal was reported" },
    });
  });

  it("ignores a second armTimeout once the budget is armed", async () => {
    vi.useFakeTimers();
    try {
      const inbox = createCommandReportInbox();
      const waiting = inbox.beginWait("escapeEval");
      let settled = false;
      void waiting.report.then(() => {
        settled = true;
      });
      waiting.armTimeout(100);
      waiting.armTimeout(1_000);
      await vi.advanceTimersByTimeAsync(99);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(true);
      await expect(waiting.report).resolves.toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds the wait at the default budget when none is given", async () => {
    vi.useFakeTimers();
    try {
      const inbox = createCommandReportInbox();
      const observation = observeCommand({
        command: "escapeUnknownCommand",
        request: async () => null,
        inbox,
        readStopReason: () => null,
      });
      let settled = false;
      void observation.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(COMMAND_REPORT_BUDGET_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(observation).resolves.toEqual({
        outcome: { kind: "escaped", detail: "no refusal was reported" },
      });
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
