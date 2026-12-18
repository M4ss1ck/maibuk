import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProblemReport, type ProblemReportInput } from "@/features/diagnostics";
import {
  formatTimeline,
  joinTimeline,
  parseProblemReport,
} from "../../../../scripts/problem-report-join.mjs";

const ROOT = resolve(import.meta.dirname, "../../../..");
const T0 = Date.parse("2026-01-02T00:00:00.000Z");

function pocketBaseDate(ms: number): string {
  return new Date(ms).toISOString().replace("T", " ");
}

function baseInput(overrides: Partial<ProblemReportInput> = {}): ProblemReportInput {
  return {
    events: [],
    versions: { app: "v0.30.1", platform: "desktop" },
    syncState: [],
    tombstones: [],
    generatedAt: T0,
    ...overrides,
  };
}

function runCli(args: string[]) {
  try {
    execFileSync(process.execPath, [join(ROOT, "scripts/problem-report-join.mjs"), ...args], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout: "", stderr: "" };
  } catch (error) {
    const failure = error as { status: number; stdout: string; stderr: string };
    return { status: failure.status, stdout: failure.stdout, stderr: failure.stderr };
  }
}

describe("joinTimeline()", () => {
  it("orders entries by timestamp and keeps original order on ties", () => {
    const report = buildProblemReport(
      baseInput({
        events: [
          {
            ts: T0 + 1000,
            kind: "sync-item",
            entityType: "note",
            entityId: "note-1",
            decision: "push",
          },
          {
            ts: T0 + 1000,
            kind: "sync-item",
            entityType: "note",
            entityId: "note-2",
            decision: "pull",
          },
        ],
        syncState: [
          {
            entityType: "book",
            entityId: "book-1",
            syncedAt: (T0 + 3000) / 1000,
          },
        ],
        tombstones: [{ entityType: "note", entityId: "note-3", deletedAt: (T0 + 2000) / 1000 }],
      })
    );
    const serverObjects = [
      {
        id: "rec-4",
        kind: "canvas",
        key: "canvas-1",
        checksum: "01234567",
        deleted: false,
        updated: pocketBaseDate(T0 + 500),
      },
    ];

    const entries = joinTimeline(report, serverObjects);

    expect(entries.map((entry) => [entry.source, entry.entityId])).toEqual([
      ["server-object", "canvas-1"],
      ["device-event", "note-1"],
      ["device-event", "note-2"],
      ["device-tombstone", "note-3"],
      ["device-sync-state", "book-1"],
    ]);
    expect(entries.map((entry) => entry.ts)).toEqual([
      T0 + 500,
      T0 + 1000,
      T0 + 1000,
      T0 + 2000,
      T0 + 3000,
    ]);
  });

  it("attaches the matching server metadata to a device sync-item", () => {
    const report = buildProblemReport(
      baseInput({
        events: [
          {
            ts: T0,
            kind: "sync-item",
            entityType: "note",
            entityId: "note-1",
            decision: "conflict",
            localChecksum: "0123456789abcdef",
            remoteChecksum: "fedcba9876543210",
          },
        ],
      })
    );
    const serverRecord = {
      id: "rec-1",
      kind: "note",
      key: "note-1",
      checksum: "01234567",
      deleted: false,
      updated: pocketBaseDate(T0),
      meta: "encrypted payload that must not be copied",
    };

    const entries = joinTimeline(report, [serverRecord]);
    const eventEntry = entries.find((entry) => entry.source === "device-event");

    expect(entries).toHaveLength(1);
    expect(eventEntry?.serverRecord).toEqual({
      id: "rec-1",
      kind: "note",
      key: "note-1",
      checksum: "01234567",
      deleted: false,
      updated: pocketBaseDate(T0),
    });
    expect(eventEntry?.missingOnServer).toBeUndefined();
    expect(JSON.stringify(entries)).not.toContain("encrypted payload");
  });

  it("marks a device sync-item missing on the server when no record matches", () => {
    const report = buildProblemReport(
      baseInput({
        events: [
          {
            ts: T0,
            kind: "sync-item",
            entityType: "note",
            entityId: "note-2",
            decision: "push",
          },
        ],
      })
    );

    const entries = joinTimeline(report, [
      {
        id: "rec-other-type",
        kind: "book",
        key: "note-2",
        checksum: "01234567",
        deleted: false,
        updated: pocketBaseDate(T0),
      },
    ]);
    const eventEntry = entries.find((entry) => entry.source === "device-event");
    const serverEntry = entries.find((entry) => entry.source === "server-object");

    expect(eventEntry?.serverRecord).toBeNull();
    expect(eventEntry?.missingOnServer).toBe(true);
    expect(serverEntry?.entityId).toBe("note-2");
    expect(serverEntry?.entityType).toBe("book");
  });

  it("emits server objects with no device entry as server-object entries", () => {
    const report = buildProblemReport(
      baseInput({
        syncState: [
          {
            entityType: "book",
            entityId: "book-1",
            syncedAt: T0 / 1000,
            baseLocalChecksum: "0123456789abcdef",
          },
        ],
      })
    );

    const entries = joinTimeline(report, [
      {
        id: "rec-book-1",
        kind: "book",
        key: "book-1",
        checksum: "abcdef01",
        deleted: false,
        updated: pocketBaseDate(T0),
      },
      {
        id: "rec-book-2",
        kind: "book",
        key: "book-2",
        checksum: "abcdef02",
        deleted: true,
        updated: pocketBaseDate(T0 + 1000),
      },
    ]);

    expect(entries.map((entry) => entry.source)).toEqual(["device-sync-state", "server-object"]);
    expect(entries[1]).toMatchObject({
      source: "server-object",
      ts: T0 + 1000,
      entityType: "book",
      entityId: "book-2",
      id: "rec-book-2",
      checksum: "abcdef02",
      deleted: true,
      updated: pocketBaseDate(T0 + 1000),
    });
  });

  it("joins a report produced by buildProblemReport cleanly", () => {
    const report = buildProblemReport({
      events: [
        {
          ts: T0 + 2000,
          kind: "sync-item",
          entityType: "note",
          entityId: "note_raw-1",
          decision: "conflict",
          localChecksum: "0123456789abcdef",
          baseRemoteChecksum: "fedcba9876543210",
        },
        {
          ts: T0 + 2500,
          kind: "sync-run",
          trigger: "manual",
          scope: "notes",
          direction: "bidirectional",
          outcome: "ok",
          counts: { pushed: 1, pulled: 2, conflicts: 1, deferred: 0, errors: 0 },
        },
      ],
      versions: { app: "v0.30.1", platform: "android", os: "Android 15" },
      syncState: [
        {
          entityType: "note",
          entityId: "note_raw-1",
          syncedAt: (T0 + 1000) / 1000,
          baseLocalChecksum: "0123456789abcdef",
          baseRemoteChecksum: "fedcba9876543210",
        },
      ],
      tombstones: [
        { entityType: "canvas", entityId: "canvas_raw-1", deletedAt: (T0 + 500) / 1000 },
      ],
      generatedAt: T0 + 3000,
    } as ProblemReportInput);
    const serverObjects = [
      {
        id: "rec-1",
        kind: "note",
        key: "note_raw-1",
        checksum: "01234567",
        deleted: false,
        updated: pocketBaseDate(T0),
      },
      {
        id: "rec-2",
        kind: "canvas",
        key: "canvas_raw-2",
        checksum: "89abcdef",
        deleted: false,
        updated: pocketBaseDate(T0),
      },
    ];

    const parsed = parseProblemReport(JSON.stringify(report));
    const entries = joinTimeline(parsed, serverObjects);

    expect(entries.map((entry) => entry.source)).toEqual([
      "server-object",
      "device-tombstone",
      "device-sync-state",
      "device-event",
      "device-event",
    ]);
    expect(entries[0]).toMatchObject({ entityType: "canvas", entityId: "canvas_raw-2" });
    expect(entries[1]).toMatchObject({ entityType: "canvas", entityId: "canvas_raw-1" });
    const syncItem = entries.find((entry) => entry.kind === "sync-item");
    expect(syncItem?.serverRecord).toMatchObject({ id: "rec-1", key: "note_raw-1" });
    expect(syncItem?.localChecksum).toBe("01234567");
    const run = entries.find((entry) => entry.kind === "sync-run");
    expect(run?.counts).toEqual({ pushed: 1, pulled: 2, conflicts: 1, deferred: 0, errors: 0 });
  });
});

describe("formatTimeline()", () => {
  const report = buildProblemReport(
    baseInput({
      events: [
        {
          ts: T0,
          kind: "sync-item",
          entityType: "note",
          entityId: "note-1",
          decision: "push",
        },
        {
          ts: T0 + 1000,
          kind: "sync-item",
          entityType: "note",
          entityId: "note-2",
          decision: "pull",
        },
      ],
    })
  );

  it("prints one line per entry and filters by entity id", () => {
    const entries = joinTimeline(report, [
      {
        id: "rec-1",
        kind: "note",
        key: "note-1",
        checksum: "01234567",
        deleted: false,
        updated: pocketBaseDate(T0),
      },
    ]);

    const all = formatTimeline(entries);
    expect(all).toHaveLength(2);
    expect(all[0]).toContain("device-event");
    expect(all[0]).toContain("entityId=note-1");
    expect(all[0]).toContain("serverRecord=");
    expect(all[1]).toContain("missingOnServer=true");

    const filtered = formatTimeline(entries, { entityId: "note-2" });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toContain("note-2");
    expect(filtered[0]).not.toContain("note-1");
  });
});

describe("parseProblemReport()", () => {
  it("rejects a wrong schemaVersion", () => {
    const text = JSON.stringify({
      schemaVersion: 2,
      generatedAt: 0,
      versions: { app: "x", platform: "android" },
      events: [],
      syncState: [],
      tombstones: [],
    });

    expect(() => parseProblemReport(text)).toThrow(/schemaVersion/);
  });

  it("rejects a report whose arrays are missing", () => {
    const text = JSON.stringify({ schemaVersion: 1, events: [], syncState: [] });

    expect(() => parseProblemReport(text)).toThrow(/"tombstones"/);
  });
});

describe("problem-report-join CLI", () => {
  it("prints usage and exits two with no arguments", () => {
    const result = runCli([]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Usage:");
  });

  it("exits two on unknown arguments", () => {
    const result = runCli(["--nope"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Usage:");
  });

  it("exits two when both --report and --serial are passed", () => {
    const result = runCli(["--report", "a.json", "--serial", "emu-1", "--server", "sync.example"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Usage:");
  });
});
