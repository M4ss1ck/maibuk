// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import {
  clearPluginApprovals,
  getPluginApproval,
  savePluginApproval,
} from "@/features/plugins/approvals";
import { clearKnownPlugins, saveKnownPlugin } from "@/features/plugins/known";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";
import { createTestDatabase } from "@/test/support/db-test-context";

const {
  mockGetAuthorDatabase,
  mockPeekAuthorDatabase,
  settingsState,
  cancelPluginSystemNotifications,
} = vi.hoisted(() => ({
  mockGetAuthorDatabase: vi.fn(),
  mockPeekAuthorDatabase: vi.fn(),
  settingsState: { diagnosticLogEnabled: true },
  cancelPluginSystemNotifications: vi.fn(async () => {}),
}));

vi.mock("@/lib/db", () => ({
  getAuthorDatabase: mockGetAuthorDatabase,
  peekAuthorDatabase: mockPeekAuthorDatabase,
}));

vi.mock("@/features/settings/store", () => ({
  useSettingsStore: {
    getState: () => settingsState,
  },
}));

vi.mock("@/features/plugins/handlers", () => ({ cancelPluginSystemNotifications }));

const { takeDeathRecordOnce, applyDeathRecord } = await import(
  "@/features/plugins/crash-containment"
);
const { ingestDeathRecord } = await import("@/features/diagnostics/death-record");
const { listDiagnosticEvents } = await import("@/features/diagnostics/repo");
const { currentToastMessages } = await import("@/components/ui/Toast");

const AT = 1_750_000_000_000;

let testDb: DatabaseAdapter;

function approve(pluginId: string): void {
  savePluginApproval({
    pluginId,
    pinnedHash: "h1:pinned",
    granted: [],
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: [], optional: [] },
    approvedFiles: {},
  });
}

function know(pluginId: string, name: string): void {
  saveKnownPlugin({
    pluginId,
    manifest: { ...PLUGIN_MANIFEST, id: pluginId, name },
    builtIn: false,
    removed: false,
  });
}

function recordJson(
  options: {
    at?: number;
    didCrash?: boolean;
    foreground?: boolean;
    rendererPriorityAtExit?: number;
    plugins?: { pluginId: string; version: string; lastActivityAt: number }[];
    omitCrashFields?: boolean;
  } = {}
): string {
  const record: Record<string, unknown> = {
    at: options.at ?? AT,
    plugins: options.plugins ?? [],
    appVersion: "1.0.0",
    androidVersion: "15",
    webViewVersion: "130.0.6723.58",
  };
  if (!options.omitCrashFields) {
    record.didCrash = options.didCrash ?? true;
    record.foreground = options.foreground ?? true;
    record.rendererPriorityAtExit = options.rendererPriorityAtExit ?? 0;
  }
  return JSON.stringify(record);
}

beforeEach(async () => {
  vi.clearAllMocks();
  testDb = await createTestDatabase();
  mockGetAuthorDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
  settingsState.diagnosticLogEnabled = true;
  clearPluginApprovals();
  clearKnownPlugins();
  vi.spyOn(Date, "now").mockReturnValue(AT + 60_000);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("takeDeathRecordOnce()", () => {
  it("calls take() once for two reads of the same bridge object", () => {
    const raw = recordJson();
    const take = vi.fn(() => raw);
    const bridge = { take };

    expect(takeDeathRecordOnce(bridge)).toBe(raw);
    expect(takeDeathRecordOnce(bridge)).toBe(raw);
    expect(take).toHaveBeenCalledTimes(1);
  });

  it("caches a null record and a throwing take as null", () => {
    const empty = { take: vi.fn(() => null) };
    expect(takeDeathRecordOnce(empty)).toBeNull();
    expect(takeDeathRecordOnce(empty)).toBeNull();
    expect(empty.take).toHaveBeenCalledTimes(1);

    const throwing = {
      take: vi.fn(() => {
        throw new Error("bridge exploded");
      }),
    };
    expect(takeDeathRecordOnce(throwing)).toBeNull();
    expect(takeDeathRecordOnce(throwing)).toBeNull();
    expect(throwing.take).toHaveBeenCalledTimes(1);
  });
});

describe("ingestDeathRecord()", () => {
  it("stores the record at its own timestamp and leaves out plugin ids and names", async () => {
    const raw = recordJson({
      at: AT,
      didCrash: true,
      foreground: true,
      rendererPriorityAtExit: -1,
      plugins: [{ pluginId: "maibuk-secret-plugin", version: "9.9.9", lastActivityAt: AT - 1_000 }],
    });

    await ingestDeathRecord({ bridge: () => ({ take: () => raw }) });

    expect(await listDiagnosticEvents()).toEqual([
      {
        ts: AT,
        kind: "renderer-death",
        reason: "crashed",
        didCrash: true,
        foreground: true,
        rendererPriorityAtExit: -1,
      },
    ]);
    const rows = await testDb.select<{ data: string }[]>("SELECT data FROM diagnostic_log");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).not.toContain("maibuk-secret-plugin");
    expect(rows[0]?.data).not.toContain("9.9.9");
  });

  it("stores reason exited when the renderer did not crash", async () => {
    const raw = recordJson({ didCrash: false, foreground: false, rendererPriorityAtExit: 0 });

    await ingestDeathRecord({ bridge: () => ({ take: () => raw }) });

    expect(await listDiagnosticEvents()).toEqual([
      {
        ts: AT,
        kind: "renderer-death",
        reason: "exited",
        didCrash: false,
        foreground: false,
        rendererPriorityAtExit: 0,
      },
    ]);
  });

  it("stores reason unknown when the record has no crash fields", async () => {
    const raw = recordJson({ omitCrashFields: true });

    await ingestDeathRecord({ bridge: () => ({ take: () => raw }) });

    expect(await listDiagnosticEvents()).toEqual([
      { ts: AT, kind: "renderer-death", reason: "unknown" },
    ]);
  });

  it("stores nothing for a malformed record and does not throw", async () => {
    const broken = [
      "not json",
      "[]",
      JSON.stringify({}),
      JSON.stringify({ at: "later", didCrash: true, foreground: true }),
      JSON.stringify({ at: null, foreground: true }),
    ];

    for (const raw of broken) {
      await expect(
        ingestDeathRecord({ bridge: () => ({ take: () => raw }) })
      ).resolves.toBeUndefined();
    }

    expect(await listDiagnosticEvents()).toEqual([]);
  });

  it("does nothing without a bridge", async () => {
    await expect(ingestDeathRecord({ bridge: () => undefined })).resolves.toBeUndefined();

    expect(await listDiagnosticEvents()).toEqual([]);
  });

  it("shows the record to the log and to crash containment, in either order", async () => {
    approve("alpha");
    know("alpha", "Alpha");

    const readLogFirst = recordJson({
      plugins: [{ pluginId: "alpha", version: "1.0.0", lastActivityAt: AT - 1_000 }],
    });
    const takeFirst = vi.fn(() => readLogFirst);
    const firstBridge = { take: takeFirst };

    await ingestDeathRecord({ bridge: () => firstBridge });
    applyDeathRecord({ bridge: () => firstBridge });

    expect(takeFirst).toHaveBeenCalledTimes(1);
    expect(getPluginApproval("alpha")).toMatchObject({ enabled: false });
    expect(currentToastMessages()).toContain(
      "Maibuk ran out of memory and restarted. Disabled: Alpha."
    );
    expect(await listDiagnosticEvents()).toEqual([
      {
        ts: AT,
        kind: "renderer-death",
        reason: "crashed",
        didCrash: true,
        foreground: true,
        rendererPriorityAtExit: 0,
      },
    ]);

    clearPluginApprovals();
    approve("beta");
    know("beta", "Beta");

    const readContainmentFirst = recordJson({
      plugins: [{ pluginId: "beta", version: "1.0.0", lastActivityAt: AT - 1_000 }],
    });
    const takeSecond = vi.fn(() => readContainmentFirst);
    const secondBridge = { take: takeSecond };

    applyDeathRecord({ bridge: () => secondBridge });
    await ingestDeathRecord({ bridge: () => secondBridge });

    expect(takeSecond).toHaveBeenCalledTimes(1);
    expect(getPluginApproval("beta")).toMatchObject({ enabled: false });
    expect(currentToastMessages()).toContain(
      "Maibuk ran out of memory and restarted. Disabled: Beta."
    );
    expect(await listDiagnosticEvents()).toHaveLength(2);
  });
});
