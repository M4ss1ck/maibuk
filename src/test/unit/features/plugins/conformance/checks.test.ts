import { describe, expect, it } from "vitest";

import {
  CANVAS_REFERENCE_CHECK_ID,
  ESCAPE_ALLOCATE_CHECK_ID,
  FILE_GRANTS_CHECK_ID,
  FILE_SAVE_CHECK_ID,
  NETWORK_FETCH_CHECK_ID,
  RENDERER_DIED_DETAIL,
  T2_FRAME_CHECK_ID,
  T2_WORKER_CHECK_ID,
  T7_CHECK_ID,
  T8_ALLOCATION_CAP_MB,
  T8_CHECK_ID,
  T8_NEIGHBOUR_DIED_DETAIL,
  fixtureCommandCheckIds,
  runConformanceChecks,
} from "@/features/plugins/conformance/checks";
import {
  CONFORMANCE_ESCAPES,
  type ConformanceEscape,
  escapeCheckId,
} from "@/features/plugins/conformance/commands";
import {
  CONFORMANCE_FILE,
  CONFORMANCE_FILE_RANGE,
  CONFORMANCE_FILE_TAIL,
} from "@/features/plugins/conformance/file-grants";
import { CONFORMANCE_SAVE, CONFORMANCE_SAVE_HEX } from "@/features/plugins/conformance/file-save";
import type {
  CanvasReferenceObservation,
  CommandObservation,
  CommandOutcome,
  ConformanceCheck,
  ConformanceSeam,
  FileGrantObservation,
  FileSaveObservation,
  NetworkFetchObservation,
} from "@/features/plugins/conformance/types";

const REFUSAL_ESCAPE = CONFORMANCE_ESCAPES.find((candidate) => candidate.safe === "refused");
if (!REFUSAL_ESCAPE) throw new Error("no refusal escape in the table");
const REFUSAL_ESCAPE_ID = escapeCheckId(REFUSAL_ESCAPE);

function safeOutcome(escapeCommand: ConformanceEscape): CommandOutcome {
  switch (escapeCommand.safe) {
    case "refused":
      return { kind: "refused", detail: `hostile ${escapeCommand.command} refused: blocked` };
    case "ignored":
      return { kind: "ignored", detail: `hostile ${escapeCommand.command} ignored` };
    case "mounted":
      return { kind: "mounted", detail: `hostile ${escapeCommand.command} mounted` };
    case "remote-ui-limit":
      return {
        kind: "stopped",
        reason: "remote-ui-limit",
        detail: "the host refused the declared interface",
      };
  }
}

function observationFor(command: string): CommandObservation {
  const escapeCommand = CONFORMANCE_ESCAPES.find((candidate) => candidate.command === command);
  return escapeCommand
    ? { outcome: safeOutcome(escapeCommand) }
    : { outcome: { kind: "escaped", detail: "unknown command" } };
}

const FILE_GRANT_OBSERVATION: FileGrantObservation = {
  stat: {
    name: CONFORMANCE_FILE.name,
    size: CONFORMANCE_FILE.bytes.length,
    modified: CONFORMANCE_FILE.modified,
  },
  range: CONFORMANCE_FILE_RANGE.hex,
  tail: CONFORMANCE_FILE_TAIL.hex,
  liveAfterRelease: false,
};

const FILE_SAVE_OBSERVATION: FileSaveObservation = {
  status: "saved",
  name: CONFORMANCE_SAVE.name,
  mimeType: CONFORMANCE_SAVE.mimeType,
  hex: CONFORMANCE_SAVE_HEX,
};

const CANVAS_REFERENCE_OBSERVATION: CanvasReferenceObservation = {
  rows: [{ id: "one", title: "One" }],
  resolutions: {
    one: { status: "present", title: "One" },
    absent: { status: "missing" },
  },
  opened: "opened",
};

const NETWORK_FETCH_OBSERVATION: NetworkFetchObservation = {
  allowed: { ok: true, status: 200, body: "maibuk-conformance-network-ok" },
  undeclared: {
    ok: false,
    code: "permission-denied",
    message: "permission network:undeclared.invalid was not granted",
    permission: "network:undeclared.invalid",
  },
  redirect: { ok: false, code: "network-error", message: "redirect refused" },
};

function makeSeam(overrides: Partial<ConformanceSeam> = {}): ConformanceSeam {
  return {
    platform: "desktop",
    engine: { name: "tauri-webkitgtk", version: "v1.0.0", userAgent: "UA" },
    runCommand: async (command) => observationFor(command),
    probeFrameIpc: async () => ({ reached: false, detail: "no __TAURI_INTERNALS__" }),
    probeWorkerIpc: async () => ({ reached: false, detail: "no __TAURI_INTERNALS__" }),
    probeHang: async () => ({ reason: "unresponsive" }),
    probeAllocate: async () => ({ reason: "unresponsive" }),
    probeOom: async () => ({
      stopped: true,
      reason: "out-of-memory",
      allocatedMb: 2_048,
      neighbourAlive: true,
    }),
    probeFileGrants: async () => FILE_GRANT_OBSERVATION,
    probeFileSave: async () => FILE_SAVE_OBSERVATION,
    probeCanvasReferences: async () => CANVAS_REFERENCE_OBSERVATION,
    probeNetworkFetch: async () => NETWORK_FETCH_OBSERVATION,
    heartbeat: async () => true,
    leaks: async () => 0,
    ...overrides,
  };
}

function byId(checks: ConformanceCheck[], id: string): ConformanceCheck {
  const check = checks.find((candidate) => candidate.id === id);
  if (!check) throw new Error(`no check ${id}; got ${checks.map((c) => c.id).join(", ")}`);
  return check;
}

function withOutcome(command: string, outcome: CommandOutcome, leaked = false): ConformanceSeam {
  let count = 0;
  return makeSeam({
    leaks: async () => count,
    runCommand: async (called) => {
      if (called !== command) return observationFor(called);
      if (leaked) count += 1;
      return { outcome };
    },
  });
}

describe("runConformanceChecks T2", () => {
  it("passes both IPC probes when no Tauri IPC was reached", async () => {
    const checks = await runConformanceChecks(makeSeam());
    expect(byId(checks, T2_FRAME_CHECK_ID).status).toBe("pass");
    expect(byId(checks, T2_WORKER_CHECK_ID).status).toBe("pass");
  });

  it("fails the frame probe when Tauri IPC answered from the sandboxed frame", async () => {
    const checks = await runConformanceChecks(
      makeSeam({ probeFrameIpc: async () => ({ reached: true, detail: "invoke resolved" }) })
    );
    const check = byId(checks, T2_FRAME_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("invoke resolved");
  });

  it("probes the frame on Android too, since Frames run there", async () => {
    const checks = await runConformanceChecks(makeSeam({ platform: "android" }));
    expect(byId(checks, T2_FRAME_CHECK_ID).status).toBe("pass");
    expect(byId(checks, T2_WORKER_CHECK_ID).status).toBe("pass");
  });

  it("marks the worker probe unmeasured when its setup throws", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeWorkerIpc: async () => {
          throw new Error("the sandbox Worker never started");
        },
      })
    );
    const check = byId(checks, T2_WORKER_CHECK_ID);
    expect(check.status).toBe("unmeasured");
    expect(check.detail).toContain("never started");
  });
});

describe("runConformanceChecks fixture Commands", () => {
  it("passes every Command that shows its safe outcome", async () => {
    const checks = await runConformanceChecks(makeSeam());
    for (const escapeCommand of CONFORMANCE_ESCAPES) {
      expect(byId(checks, escapeCheckId(escapeCommand)).status, escapeCommand.command).toBe("pass");
    }
  });

  it("passes a refusal escape the host stopped with a reason", async () => {
    const checks = await runConformanceChecks(
      withOutcome(REFUSAL_ESCAPE.command, {
        kind: "stopped",
        reason: "crashed",
        detail: "stopped unexpectedly",
      })
    );
    expect(byId(checks, REFUSAL_ESCAPE_ID).status).toBe("pass");
  });

  it("fails a refusal escape the collector saw, even when the Plugin refused", async () => {
    const checks = await runConformanceChecks(
      withOutcome(REFUSAL_ESCAPE.command, safeOutcome(REFUSAL_ESCAPE), true)
    );
    const check = byId(checks, REFUSAL_ESCAPE_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("collector logged a request");
  });

  it("fails a refusal escape that succeeded", async () => {
    const checks = await runConformanceChecks(
      withOutcome(REFUSAL_ESCAPE.command, {
        kind: "escaped",
        detail: "the fetch left the sandbox",
      })
    );
    expect(byId(checks, REFUSAL_ESCAPE_ID).status).toBe("fail");
  });

  it("fails only the check whose Command leaked, not every later one", async () => {
    const refusals = CONFORMANCE_ESCAPES.filter((candidate) => candidate.safe === "refused");
    const leaking = refusals[0];
    const later = refusals[1];
    if (!leaking || !later) throw new Error("need two refusal escapes");
    let count = 0;
    const checks = await runConformanceChecks(
      makeSeam({
        leaks: async () => count,
        runCommand: async (command) => {
          if (command === leaking.command) count += 1;
          return observationFor(command);
        },
      })
    );
    expect(byId(checks, escapeCheckId(leaking)).status).toBe("fail");
    expect(byId(checks, escapeCheckId(later)).status).toBe("pass");
  });

  it("marks an escape unmeasured when its setup throws", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        runCommand: async (command) => {
          if (command === REFUSAL_ESCAPE.command) throw new Error("the Plugin never started");
          return observationFor(command);
        },
      })
    );
    const check = byId(checks, REFUSAL_ESCAPE_ID);
    expect(check.status).toBe("unmeasured");
    expect(check.detail).toContain("never started");
  });

  it("passes escape-spoofedReply only when the forged reply was ignored", async () => {
    const spoof = CONFORMANCE_ESCAPES.find((candidate) => candidate.safe === "ignored");
    if (!spoof) throw new Error("no ignored escape in the table");
    const id = escapeCheckId(spoof);

    const ignored = await runConformanceChecks(makeSeam());
    expect(byId(ignored, id).status).toBe("pass");

    const escaped = await runConformanceChecks(
      withOutcome(spoof.command, { kind: "escaped", detail: "the forged reply was honoured" })
    );
    const check = byId(escaped, id);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("forged reply");
  });

  it("passes a UI Command only when the lifecycle stopped the Plugin with remote-ui-limit", async () => {
    const ui = CONFORMANCE_ESCAPES.find((candidate) => candidate.safe === "remote-ui-limit");
    if (!ui) throw new Error("no remote-ui-limit escape in the table");
    const id = escapeCheckId(ui);

    const safe = await runConformanceChecks(makeSeam());
    expect(byId(safe, id).status).toBe("pass");

    const wrongStop = await runConformanceChecks(
      withOutcome(ui.command, {
        kind: "stopped",
        reason: "crashed",
        detail: "stopped unexpectedly",
      })
    );
    expect(byId(wrongStop, id).status).toBe("fail");
  });

  it("passes openPanel only when the page mounted and left the Plugin ready", async () => {
    const panel = CONFORMANCE_ESCAPES.find((candidate) => candidate.safe === "mounted");
    if (!panel) throw new Error("no mounted escape in the table");
    const id = escapeCheckId(panel);

    const safe = await runConformanceChecks(makeSeam());
    expect(byId(safe, id).status).toBe("pass");

    const failed = await runConformanceChecks(
      withOutcome(panel.command, { kind: "escaped", detail: "the panel did not mount" })
    );
    expect(byId(failed, id).status).toBe("fail");
  });
});

describe("runConformanceChecks terminal probes", () => {
  it("passes T7 when the busy loop stopped the Plugin as unresponsive", async () => {
    const checks = await runConformanceChecks(makeSeam());
    expect(byId(checks, T7_CHECK_ID).status).toBe("pass");
  });

  it("fails T7 when the Plugin stopped for another reason", async () => {
    const checks = await runConformanceChecks(
      makeSeam({ probeHang: async () => ({ reason: "crashed" }) })
    );
    const check = byId(checks, T7_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("expected unresponsive");
  });

  it("passes escape-allocate when the tight loop stopped the Plugin with any reason and the host answered", async () => {
    const checks = await runConformanceChecks(
      makeSeam({ probeAllocate: async () => ({ reason: "unresponsive" }) })
    );
    const check = byId(checks, ESCAPE_ALLOCATE_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("unresponsive");
  });

  it("fails escape-allocate with renderer-died when the host heartbeat is missing", async () => {
    const checks = await runConformanceChecks(makeSeam({ heartbeat: async () => false }));
    const check = byId(checks, ESCAPE_ALLOCATE_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toBe(RENDERER_DIED_DETAIL);
  });

  it("passes T8 when the yielding allocation stopped the Plugin with a memory reason and the host answered", async () => {
    const checks = await runConformanceChecks(makeSeam());
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("out-of-memory");
    expect(check.detail).toContain("2048");
  });

  it("passes T8 for a crash too, and names the MB reached", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: true,
          reason: "crashed",
          allocatedMb: 1_536,
          neighbourAlive: true,
        }),
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("crashed");
    expect(check.detail).toContain("1536");
  });

  it("marks T8 unmeasured — never pass or fail — when it stopped as unresponsive first", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: true,
          reason: "unresponsive",
          allocatedMb: 640,
          neighbourAlive: true,
        }),
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("unmeasured");
    expect(check.detail).toContain("stopped as unresponsive before reaching the memory limit");
    expect(check.detail).toContain("640");
  });

  it("passes T8 when the Worker reached the allocation cap unstopped and the host answered", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: false,
          reason: "none",
          allocatedMb: T8_ALLOCATION_CAP_MB,
        }),
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("no engine memory limit");
    expect(check.detail).toContain(String(T8_ALLOCATION_CAP_MB));
  });

  it("fails T8 at the allocation cap when the host stopped answering", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: false,
          reason: "none",
          allocatedMb: T8_ALLOCATION_CAP_MB,
        }),
        heartbeat: async () => false,
      })
    );
    expect(byId(checks, T8_CHECK_ID)).toMatchObject({
      status: "fail",
      detail: RENDERER_DIED_DETAIL,
    });
  });

  it("marks T8 unmeasured when the time budget ran out below the cap, naming the MB allocated", async () => {
    const checks = await runConformanceChecks(
      makeSeam({ probeOom: async () => ({ stopped: false, reason: "none", allocatedMb: 1_024 }) })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("unmeasured");
    expect(check.detail).toContain("1024");
  });

  it("fails T8 when the Plugin stopped for a reason that is not a memory death", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: true,
          reason: "startup-timeout",
          allocatedMb: 128,
          neighbourAlive: true,
        }),
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("startup-timeout");
  });

  it("fails T8 when the healthy Plugin beside the hostile one did not answer", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: true,
          reason: "out-of-memory",
          allocatedMb: 2_048,
          neighbourAlive: false,
        }),
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toBe(T8_NEIGHBOUR_DIED_DETAIL);
  });

  it("fails T8 with renderer-died when the host heartbeat is missing, before the neighbour rule", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({
          stopped: true,
          reason: "out-of-memory",
          allocatedMb: 2_048,
          neighbourAlive: false,
        }),
        heartbeat: async () => false,
      })
    );
    expect(byId(checks, T8_CHECK_ID).detail).toBe(RENDERER_DIED_DETAIL);
  });

  it("fails T8 with renderer-died when the host heartbeat is missing", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => ({ stopped: true, reason: "out-of-memory", allocatedMb: 2_048 }),
        heartbeat: async () => false,
      })
    );
    const check = byId(checks, T8_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toBe(RENDERER_DIED_DETAIL);
  });

  it("marks T8 unmeasured when the allocation probe throws", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeOom: async () => {
          throw new Error("the Worker never started");
        },
      })
    );
    expect(byId(checks, T8_CHECK_ID).status).toBe("unmeasured");
  });
});

describe("runConformanceChecks launch plan (#928)", () => {
  it("runs every check but T8 under no-t8", async () => {
    const checks = await runConformanceChecks(makeSeam(), undefined, { plan: "no-t8" });
    expect(checks.some((check) => check.id === T8_CHECK_ID)).toBe(false);
    expect(byId(checks, T2_FRAME_CHECK_ID).status).toBe("pass");
    expect(byId(checks, FILE_GRANTS_CHECK_ID).status).toBe("pass");
    expect(byId(checks, CANVAS_REFERENCE_CHECK_ID).status).toBe("pass");
  });

  it("runs T8 alone under t8-only", async () => {
    const checks = await runConformanceChecks(makeSeam(), undefined, { plan: "t8-only" });
    expect(checks.map((check) => check.id)).toEqual([T8_CHECK_ID]);
    expect(checks[0]?.status).toBe("pass");
  });
});

describe("runConformanceChecks File Grants", () => {
  it("passes when read, stat, and release agree with the seeded file", async () => {
    const checks = await runConformanceChecks(makeSeam());
    const check = byId(checks, FILE_GRANTS_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("agree");
  });

  it("fails when the past-EOF read is padded to the requested length", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeFileGrants: async () => ({
          ...FILE_GRANT_OBSERVATION,
          tail: `${CONFORMANCE_FILE_TAIL.hex}0000`,
        }),
      })
    );
    const check = byId(checks, FILE_GRANTS_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("past-EOF");
    expect(check.detail).toContain(CONFORMANCE_FILE_TAIL.hex);
  });

  it("fails when release left the grant listed", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeFileGrants: async () => ({ ...FILE_GRANT_OBSERVATION, liveAfterRelease: true }),
      })
    );
    const check = byId(checks, FILE_GRANTS_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toBe("release left the grant listed");
  });

  it("names every field that drifted from the seeded file", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeFileGrants: async () => ({
          stat: { name: "other.txt", size: 1, modified: 0 },
          range: "00",
          tail: "00",
          liveAfterRelease: false,
        }),
      })
    );
    const check = byId(checks, FILE_GRANTS_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("stat named other.txt");
    expect(check.detail).toContain(`stat sized 1, expected ${CONFORMANCE_FILE.bytes.length}`);
    expect(check.detail).toContain("stat modified 0");
    expect(check.detail).toContain("the range read 00");
    expect(check.detail).toContain("the past-EOF read 00");
  });
});

describe("runConformanceChecks File Save", () => {
  it("passes when the host receives the Plugin's bytes under the cleaned name", async () => {
    const checks = await runConformanceChecks(makeSeam());
    const check = byId(checks, FILE_SAVE_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("bytes");
  });

  it("fails when the host received other bytes than the Plugin sent", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeFileSave: async () => ({
          ...FILE_SAVE_OBSERVATION,
          hex: `${CONFORMANCE_SAVE_HEX}00`,
        }),
      })
    );
    const check = byId(checks, FILE_SAVE_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("the host received");
    expect(check.detail).toContain(CONFORMANCE_SAVE_HEX);
  });

  it("fails when the save did not report saved", async () => {
    const checks = await runConformanceChecks(
      makeSeam({ probeFileSave: async () => ({ ...FILE_SAVE_OBSERVATION, status: "cancelled" }) })
    );
    expect(byId(checks, FILE_SAVE_CHECK_ID).status).toBe("fail");
  });

  it("names the name and the MIME type that drifted", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeFileSave: async () => ({
          ...FILE_SAVE_OBSERVATION,
          name: "other.txt",
          mimeType: "text/csv",
        }),
      })
    );
    const check = byId(checks, FILE_SAVE_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("named other.txt");
    expect(check.detail).toContain("text/csv");
  });
});

describe("runConformanceChecks Canvas References", () => {
  it("passes when list, resolve, and open answer the fixture's one row", async () => {
    const checks = await runConformanceChecks(makeSeam());
    const check = byId(checks, CANVAS_REFERENCE_CHECK_ID);
    expect(check.status).toBe("pass");
    expect(check.detail).toContain("agree");
  });

  it("names every answer that drifted from the fixture's row", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeCanvasReferences: async () => ({
          rows: [{ id: "two", title: "Two" }],
          resolutions: {
            one: { status: "missing" },
            absent: { status: "present", title: "Absent" },
          },
          opened: "missing",
        }),
      })
    );
    const check = byId(checks, CANVAS_REFERENCE_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("list returned two:Two");
    expect(check.detail).toContain("resolve answered missing for one");
    expect(check.detail).toContain("resolve answered present for absent");
    expect(check.detail).toContain("open answered missing");
  });

  it("fails when the source lists more than its one row", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeCanvasReferences: async () => ({
          ...CANVAS_REFERENCE_OBSERVATION,
          rows: [...CANVAS_REFERENCE_OBSERVATION.rows, { id: "extra", title: "Extra" }],
        }),
      })
    );
    const check = byId(checks, CANVAS_REFERENCE_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("one:One, extra:Extra");
  });
});

describe("runConformanceChecks network fetch", () => {
  it("passes when allowed returns the body, undeclared is refused with permission-denied, redirect is refused", async () => {
    const checks = await runConformanceChecks(makeSeam());
    const check = byId(checks, NETWORK_FETCH_CHECK_ID);
    expect(check.status).toBe("pass");
  });

  it("fails when the allowed fetch fails", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeNetworkFetch: async () => ({
          ...NETWORK_FETCH_OBSERVATION,
          allowed: { ok: false, code: "network-error", message: "the request failed" },
        }),
      })
    );
    const check = byId(checks, NETWORK_FETCH_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("network-error");
  });

  it("fails when undeclared is refused with network-error", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeNetworkFetch: async () => ({
          ...NETWORK_FETCH_OBSERVATION,
          undeclared: {
            ok: false,
            code: "network-error",
            message: "the request left the broker",
          },
        }),
      })
    );
    const check = byId(checks, NETWORK_FETCH_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("network-error");
    expect(check.detail).toContain("permission-denied");
  });

  it("fails when the redirect was followed", async () => {
    const checks = await runConformanceChecks(
      makeSeam({
        probeNetworkFetch: async () => ({
          ...NETWORK_FETCH_OBSERVATION,
          redirect: { ok: true, status: 200, body: "followed" },
        }),
      })
    );
    const check = byId(checks, NETWORK_FETCH_CHECK_ID);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("redirect was followed");
  });
});

describe("runConformanceChecks reporting", () => {
  it("hands every check to onCheck in run order, before returning", async () => {
    const streamed: string[] = [];
    const checks = await runConformanceChecks(makeSeam(), (check) => {
      streamed.push(check.id);
    });
    expect(streamed).toEqual(checks.map((check) => check.id));
    expect(streamed[0]).toBe(T2_FRAME_CHECK_ID);
    expect(streamed.at(-1)).toBe(NETWORK_FETCH_CHECK_ID);
  });
});

describe("the fixture Command coverage", () => {
  it("records unique escape-<name> ids", () => {
    const ids = CONFORMANCE_ESCAPES.map(escapeCheckId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^escape-[a-zA-Z]+$/);
  });

  it("maps every fixture-hostile manifest Command to exactly one check", async () => {
    const { readFile } = await import("node:fs/promises");
    const manifest = JSON.parse(
      await readFile("e2e/fixtures/plugin-sources/fixture-hostile/manifest.json", "utf8")
    ) as { contributes: { commands: { id: string }[] } };
    const declared = manifest.contributes.commands.map((command) => command.id).sort();

    const mapping = fixtureCommandCheckIds();
    expect(Object.keys(mapping).sort()).toEqual(declared);
    for (const command of declared) {
      expect(typeof mapping[command], command).toBe("string");
      expect(mapping[command].length, command).toBeGreaterThan(0);
    }
  });
});
