import { describe, expect, it } from "vitest";
import { checkWindowsFrameRecord } from "../../../../../scripts/plugin-conformance-gate.mjs";
import {
  WINDOWS_FRAME_CHECK_IDS,
  readWindowsSlot,
  windowsFrameRecordPasses,
  type WindowsFrameCheck,
  type WindowsFrameRecord,
} from "@/features/plugins/windows-frame-record";

function passingChecks(): WindowsFrameCheck[] {
  return WINDOWS_FRAME_CHECK_IDS.map((id) => ({ id, status: "pass", detail: "ok" }));
}

function record(checks: WindowsFrameCheck[]): WindowsFrameRecord {
  return {
    ranAt: "2026-10-15T00:00:00.000Z",
    engine: { name: "tauri-webview2", version: "1.2.3.4", userAgent: "Mozilla/5.0" },
    appVersion: "0.11.0",
    commit: "abc1234",
    ranBy: "Andy",
    exit: 0,
    checks,
  };
}

describe("windowsFrameRecordPasses()", () => {
  it("passes when every required check id passed", () => {
    expect(windowsFrameRecordPasses(record(passingChecks()))).toBe(true);
  });

  it("fails when one required check id is missing", () => {
    const [first, ...rest] = WINDOWS_FRAME_CHECK_IDS;
    const missing = passingChecks().filter((check) => check.id !== first);
    expect(missing).toHaveLength(WINDOWS_FRAME_CHECK_IDS.length - 1);
    expect(rest).not.toContain(first);
    expect(windowsFrameRecordPasses(record(missing))).toBe(false);
  });

  it("fails when a listed check did not pass", () => {
    const checks = passingChecks().map((check, index) =>
      index === 0 ? { ...check, status: "fail" as const } : check
    );
    expect(windowsFrameRecordPasses(record(checks))).toBe(false);
  });

  it("fails with no record and with no checks", () => {
    expect(windowsFrameRecordPasses(null)).toBe(false);
    expect(windowsFrameRecordPasses(undefined)).toBe(false);
    expect(windowsFrameRecordPasses(record([]))).toBe(false);
  });
});

function validSlot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...record(passingChecks()), ...overrides };
}

function slotWithout(...fields: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(validSlot()).filter(([key]) => !fields.includes(key)));
}

function slotFile(slot: unknown): unknown {
  return { platforms: { windows: slot } };
}

const VALID_SLOTS: Array<{ name: string; slot: unknown }> = [
  { name: "a passing record", slot: validSlot() },
  { name: "a record with a device string", slot: validSlot({ device: "ratatoskr" }) },
  {
    name: "a genuine failure record with exit 1",
    slot: validSlot({
      exit: 1,
      checks: passingChecks().map((check, index) =>
        index === 0 ? { ...check, status: "fail" } : check
      ),
    }),
  },
  {
    name: "a record with an unmeasured check",
    slot: validSlot({
      exit: 1,
      checks: passingChecks().map((check, index) =>
        index === 0 ? { ...check, status: "unmeasured", detail: "the Frame never mounted" } : check
      ),
    }),
  },
];

const MALFORMED_SLOTS: Array<{ name: string; slot: unknown }> = [
  { name: "a null slot", slot: null },
  { name: "a string slot", slot: "nope" },
  { name: "a numeric slot", slot: 42 },
  { name: "an array slot", slot: [validSlot()] },
  { name: "a missing ranAt", slot: slotWithout("ranAt") },
  { name: "an empty ranAt", slot: validSlot({ ranAt: "" }) },
  { name: "a blank ranAt", slot: validSlot({ ranAt: "   " }) },
  { name: "a missing appVersion", slot: slotWithout("appVersion") },
  { name: "an empty appVersion", slot: validSlot({ appVersion: "" }) },
  { name: "a numeric commit", slot: validSlot({ commit: 42 }) },
  { name: "a missing ranBy", slot: slotWithout("ranBy") },
  { name: "an empty ranBy", slot: validSlot({ ranBy: "" }) },
  { name: "a null engine", slot: validSlot({ engine: null }) },
  { name: "an array engine", slot: validSlot({ engine: [] }) },
  {
    name: "an engine missing userAgent",
    slot: validSlot({ engine: { name: "tauri-webview2", version: "1.2.3.4" } }),
  },
  {
    name: "an engine with a numeric version",
    slot: validSlot({
      engine: { name: "tauri-webview2", version: 2, userAgent: "Mozilla/5.0" },
    }),
  },
  { name: "a missing exit", slot: slotWithout("exit") },
  { name: "an exit of 2", slot: validSlot({ exit: 2 }) },
  { name: "a string exit", slot: validSlot({ exit: "0" }) },
  { name: "non-array checks", slot: validSlot({ checks: "ok" }) },
  { name: "missing checks", slot: slotWithout("checks") },
  { name: "empty checks", slot: validSlot({ checks: [] }) },
  { name: "checks containing null", slot: validSlot({ checks: [null] }) },
  { name: "checks containing a string", slot: validSlot({ checks: ["ok"] }) },
  {
    name: "a check with a numeric id",
    slot: validSlot({ checks: [{ id: 7, status: "pass", detail: "ok" }] }),
  },
  {
    name: "a check missing id",
    slot: validSlot({ checks: [{ status: "pass", detail: "ok" }] }),
  },
  {
    name: "a check with a numeric detail",
    slot: validSlot({
      checks: [{ id: "frame-no-network", status: "pass", detail: 7 }],
    }),
  },
  {
    name: "a check missing detail",
    slot: validSlot({ checks: [{ id: "frame-no-network", status: "pass" }] }),
  },
  {
    name: "a check with a bad status",
    slot: validSlot({
      checks: [{ id: "frame-no-network", status: "escaped", detail: "ok" }],
    }),
  },
  {
    name: "checks missing a required id",
    slot: validSlot({ checks: passingChecks().slice(1) }),
  },
  { name: "a numeric device", slot: validSlot({ device: 42 }) },
  { name: "a null device", slot: validSlot({ device: null }) },
];

describe("readWindowsSlot()", () => {
  it("returns a valid record unchanged", () => {
    const valid = record(passingChecks());
    expect(readWindowsSlot(slotFile(valid))).toEqual(valid);
  });

  it("returns null when the platforms or windows slot is absent", () => {
    const files: Array<{ name: string; file: unknown }> = [
      { name: "a null file", file: null },
      { name: "an undefined file", file: undefined },
      { name: "a string file", file: "nope" },
      { name: "an array file", file: [] },
      { name: "a file with no platforms", file: {} },
      { name: "a file with null platforms", file: { platforms: null } },
      { name: "a file with array platforms", file: { platforms: [] } },
      { name: "a file with no windows slot", file: { platforms: {} } },
      { name: "a file with a null windows slot", file: { platforms: { windows: null } } },
    ];
    for (const { name, file } of files) {
      expect(readWindowsSlot(file), name).toBeNull();
    }
  });

  it("returns null for each malformed slot", () => {
    for (const { name, slot } of MALFORMED_SLOTS) {
      expect(readWindowsSlot(slotFile(slot)), name).toBeNull();
    }
  });

  it("returns each valid slot", () => {
    for (const { name, slot } of VALID_SLOTS) {
      expect(readWindowsSlot(slotFile(slot)), name).toEqual(slot);
    }
  });
});

describe("readWindowsSlot() and checkWindowsFrameRecord() agree", () => {
  it("judges the same fixtures the same way in the app and the gate script", () => {
    const cases = [
      ...VALID_SLOTS.map((entry) => ({ ...entry, valid: true })),
      ...MALFORMED_SLOTS.map((entry) => ({ ...entry, valid: false })),
    ];
    for (const { name, slot, valid } of cases) {
      const appAccepts = readWindowsSlot(slotFile(slot)) !== null;
      const gateAccepts = checkWindowsFrameRecord(slot).length === 0;
      expect(appAccepts, name).toBe(valid);
      expect(gateAccepts, name).toBe(valid);
      expect(appAccepts, name).toBe(gateAccepts);
    }
  });
});
