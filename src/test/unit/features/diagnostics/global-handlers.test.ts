import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetAuthorDatabase, mockPeekAuthorDatabase, settingsState } = vi.hoisted(() => ({
  mockGetAuthorDatabase: vi.fn(),
  mockPeekAuthorDatabase: vi.fn(),
  settingsState: { diagnosticLogEnabled: true },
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

const { installUnhandledErrorHandlers, UNHANDLED_ERROR_FLOOD_WINDOW_MS } = await import(
  "@/features/diagnostics/global-handlers"
);

let testDb: DatabaseAdapter;

beforeEach(async () => {
  vi.clearAllMocks();
  testDb = await createTestDatabase();
  mockGetAuthorDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
  settingsState.diagnosticLogEnabled = true;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function fire(target: EventTarget, type: string, fields: Record<string, unknown>): Event {
  const event = new Event(type, { cancelable: true });
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(event, key, { value, configurable: true });
  }
  target.dispatchEvent(event);
  return event;
}

function storedRows(): Promise<{ ts: number; kind: string; data: string }[]> {
  return testDb.select<{ ts: number; kind: string; data: string }[]>(
    "SELECT ts, kind, data FROM diagnostic_log ORDER BY id ASC"
  );
}

async function waitForRows(count: number): Promise<{ ts: number; kind: string; data: string }[]> {
  let rows: { ts: number; kind: string; data: string }[] = [];
  await vi.waitFor(async () => {
    rows = await storedRows();
    expect(rows).toHaveLength(count);
  });
  return rows;
}

describe("installUnhandledErrorHandlers()", () => {
  it("stores the error class only when the message holds a Book title", async () => {
    const target = new EventTarget();
    installUnhandledErrorHandlers(target);

    fire(target, "error", { error: new TypeError("My Secret Novel could not be read") });

    const rows = await waitForRows(1);
    expect(rows[0]?.kind).toBe("unhandled-error");
    expect(rows[0]?.data).not.toContain("My Secret Novel");
    expect(JSON.parse(rows[0]?.data ?? "")).toEqual({ source: "error", errorClass: "TypeError" });
  });

  it("stores class Error for a rejection with a non-Error reason", async () => {
    const target = new EventTarget();
    installUnhandledErrorHandlers(target);

    fire(target, "unhandledrejection", { reason: "My Secret Novel" });

    const rows = await waitForRows(1);
    expect(rows[0]?.kind).toBe("unhandled-error");
    expect(rows[0]?.data).not.toContain("My Secret Novel");
    expect(JSON.parse(rows[0]?.data ?? "")).toEqual({ source: "rejection", errorClass: "Error" });
  });

  it("stores class Error for a rejection reason whose name getter throws", async () => {
    const target = new EventTarget();
    installUnhandledErrorHandlers(target);
    const reason = {
      get name(): string {
        throw new Error("My Secret Novel");
      },
    };

    fire(target, "unhandledrejection", { reason });

    const rows = await waitForRows(1);
    expect(rows[0]?.data).not.toContain("My Secret Novel");
    expect(JSON.parse(rows[0]?.data ?? "")).toEqual({ source: "rejection", errorClass: "Error" });
  });

  it("drops a repeat of the same source and error class within the flood window", async () => {
    expect(UNHANDLED_ERROR_FLOOD_WINDOW_MS).toBe(1_000);
    const target = new EventTarget();
    installUnhandledErrorHandlers(target);
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);

    fire(target, "error", { error: new TypeError("first") });
    fire(target, "error", { error: new TypeError("second") });
    now.mockReturnValue(1_000_999);
    fire(target, "error", { error: new TypeError("third") });
    now.mockReturnValue(1_001_000);
    fire(target, "error", { error: new TypeError("fourth") });
    fire(target, "error", { error: new RangeError("fifth") });
    fire(target, "error", { error: new RangeError("sixth") });

    const rows = await waitForRows(3);
    await Promise.resolve();
    expect(await storedRows()).toHaveLength(3);
    expect(rows.map((row) => JSON.parse(row.data))).toEqual([
      { source: "error", errorClass: "TypeError" },
      { source: "error", errorClass: "TypeError" },
      { source: "error", errorClass: "RangeError" },
    ]);
  });

  it("installs once per target", () => {
    const target = new EventTarget();
    const addListener = vi.spyOn(target, "addEventListener");

    installUnhandledErrorHandlers(target);
    installUnhandledErrorHandlers(target);

    expect(addListener).toHaveBeenCalledTimes(2);
    expect(addListener).toHaveBeenCalledWith("error", expect.any(Function));
    expect(addListener).toHaveBeenCalledWith("unhandledrejection", expect.any(Function));
  });

  it("leaves the event default action alone", async () => {
    const target = new EventTarget();
    installUnhandledErrorHandlers(target);

    const errorEvent = fire(target, "error", { error: new TypeError("first") });
    const rejectionEvent = fire(target, "unhandledrejection", { reason: new TypeError("second") });

    expect(errorEvent.defaultPrevented).toBe(false);
    expect(rejectionEvent.defaultPrevented).toBe(false);
    await waitForRows(2);
  });
});
