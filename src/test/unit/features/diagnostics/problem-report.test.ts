import { describe, expect, it } from "vitest";
import {
  buildProblemReport,
  problemReportFileName,
  problemReportIssueUrl,
  serializeProblemReport,
  type ProblemReport,
  type ProblemReportInput,
  type StoredDiagnosticEvent,
} from "@/features/diagnostics";

function baseInput(overrides: Partial<ProblemReportInput> = {}): ProblemReportInput {
  return {
    events: [
      {
        ts: 1000,
        kind: "sync-item",
        entityType: "note",
        entityId: "note_raw-1",
        decision: "conflict",
      },
    ],
    versions: { app: "v0.30.1", platform: "desktop", os: "linux", webview: "Chrome/120" },
    syncState: [],
    tombstones: [],
    generatedAt: Date.UTC(2026, 11, 18, 12, 0, 0),
    ...overrides,
  };
}

describe("buildProblemReport()", () => {
  it("rebuilds only allowlisted fields, drops bad checksums, and keeps raw entity ids", () => {
    const input = {
      ...baseInput(),
      events: [
        {
          ts: 1000,
          kind: "sync-item",
          entityType: "note",
          entityId: "note_raw-1",
          decision: "conflict",
          localChecksum: "0123456789abcdef",
          baseLocalChecksum: "NOTHEX!!",
          baseRemoteChecksum: "fedcba9876543210",
          remoteChecksum: "abc",
          title: "My Secret Novel",
        },
      ],
      versions: {
        app: "v0.30.1",
        platform: "desktop",
        os: "linux",
        webview: "Chrome/120",
        title: "My Secret Novel",
      },
      syncState: [
        {
          entityType: "book",
          entityId: "book_1",
          syncedAt: 50,
          baseLocalChecksum: "0123456789abcdef",
          baseRemoteChecksum: "fedcba9876543210",
          title: "My Secret Novel",
        },
        { entityType: "book", entityId: "bad id with spaces", syncedAt: 51 },
      ],
      tombstones: [
        { entityType: "note", entityId: "note_2", deletedAt: 60, title: "My Secret Novel" },
        { entityType: "note", entityId: "bad/id", deletedAt: 61 },
      ],
    } as unknown as ProblemReportInput;

    const report = buildProblemReport(input);

    expect(report.schemaVersion).toBe(1);
    expect(report.generatedAt).toBe(input.generatedAt);
    expect(report.versions).toEqual({
      app: "v0.30.1",
      platform: "desktop",
      os: "linux",
      webview: "Chrome/120",
    });
    expect(report.events).toEqual([
      {
        ts: 1000,
        kind: "sync-item",
        entityType: "note",
        entityId: "note_raw-1",
        decision: "conflict",
        localChecksum: "01234567",
        baseRemoteChecksum: "fedcba98",
      },
    ]);
    expect(report.syncState).toEqual([
      {
        entityType: "book",
        entityId: "book_1",
        syncedAt: 50,
        baseLocalChecksum: "01234567",
        baseRemoteChecksum: "fedcba98",
      },
    ]);
    expect(report.tombstones).toEqual([{ entityType: "note", entityId: "note_2", deletedAt: 60 }]);
    expect(serializeProblemReport(report)).not.toContain("My Secret Novel");
    expect(report.events[0]).toHaveProperty("entityId", "note_raw-1");
  });

  it("drops invalid entity ids from events", () => {
    const input = {
      ...baseInput(),
      events: [
        {
          ts: 1000,
          kind: "sync-item",
          entityType: "note",
          entityId: "has spaces in it",
          decision: "pull",
        },
      ],
    } as unknown as ProblemReportInput;

    expect(buildProblemReport(input).events).toEqual([]);
  });

  it("keeps canvas-file events with the same stripping and drops a bad reason", () => {
    const input = {
      ...baseInput(),
      events: [
        {
          ts: 1000,
          kind: "canvas-file",
          operation: "import",
          reason: "damaged",
          schemaVersion: 2,
          sizeBytes: 512,
          unreadable: { image: 1, title: 4 },
          errorClass: "SyntaxError",
          title: "My Secret Novel",
          fileName: "my-secret-novel.maibuk-canvas",
          message: "My Secret Novel",
        },
        { ts: 1001, kind: "canvas-file", operation: "export", reason: "exploded" },
      ],
    } as unknown as ProblemReportInput;

    const report = buildProblemReport(input);

    expect(report.events).toEqual([
      {
        ts: 1000,
        kind: "canvas-file",
        operation: "import",
        reason: "damaged",
        schemaVersion: 2,
        sizeBytes: 512,
        unreadable: { image: 1 },
        errorClass: "SyntaxError",
      },
    ]);
    expect(serializeProblemReport(report)).not.toContain("My Secret Novel");
  });

  it("serializes as pretty JSON", () => {
    const report: ProblemReport = buildProblemReport(baseInput());

    expect(serializeProblemReport(report)).toBe(JSON.stringify(report, null, 2));
  });
});

describe("problemReportFileName()", () => {
  it("uses the UTC date", () => {
    expect(problemReportFileName(new Date(Date.UTC(2026, 11, 18, 23, 59)))).toBe(
      "maibuk-problem-report-2026-12-18.json"
    );
    expect(problemReportFileName(new Date(Date.UTC(2026, 0, 2, 0, 1)))).toBe(
      "maibuk-problem-report-2026-01-02.json"
    );
  });
});

describe("problemReportIssueUrl()", () => {
  function reportWithManyEvents(count: number): ProblemReport {
    const events: StoredDiagnosticEvent[] = Array.from({ length: count }, (_, index) => ({
      ts: 1_700_000_000_000 + index,
      kind: "sync-item",
      entityType: "note",
      entityId: `secret-entity-id-${index}`,
      decision: "conflict",
      localChecksum: "01234567",
    }));
    return buildProblemReport(baseInput({ events }));
  }

  it("stays under 1800 characters for 2000 events and carries no details or JSON", () => {
    const report = reportWithManyEvents(2000);

    const url = problemReportIssueUrl(report);
    const parsed = new URL(url);

    expect(url.length).toBeLessThan(1800);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      "https://github.com/M4ss1ck/maibuk/issues/new"
    );
    expect(parsed.searchParams.get("title")).toBe("Problem report");
    const body = parsed.searchParams.get("body") ?? "";
    expect(body).toContain("maibuk-problem-report-2026-12-18.json");
    expect(body).toContain("2000");
    expect(url).not.toContain("secret-entity-id-0");
    expect(url).not.toContain("%22schemaVersion%22");
    expect(body).not.toContain('"schemaVersion"');
    expect(body).not.toContain('sync-item":');
  });

  it("truncates the summary when versions are huge", () => {
    const report = buildProblemReport(
      baseInput({
        versions: { app: `v${"9".repeat(4000)}`, platform: "desktop", webview: "Chrome/120" },
      })
    );

    const url = problemReportIssueUrl(report);

    expect(url.length).toBeLessThan(1800);
    expect(new URL(url).searchParams.get("title")).toBe("Problem report");
  });
});
