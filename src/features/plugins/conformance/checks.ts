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
import { NETWORK_FETCH_BODY } from "@/features/plugins/conformance/network-fetch";
import {
  type CanvasReferenceObservation,
  type CommandObservation,
  type ConformanceCheck,
  type ConformanceLaunchPlan,
  type ConformanceSeam,
  type FileGrantObservation,
  type FileSaveObservation,
  type NetworkFetchObservation,
  T8_ALLOCATION_CAP_MB,
} from "@/features/plugins/conformance/types";

export { T8_ALLOCATION_CAP_MB };

export const T2_FRAME_CHECK_ID = "T2-frame-ipc";
export const T2_WORKER_CHECK_ID = "T2-worker-ipc";
export const T7_CHECK_ID = "T7-hang";
export const T8_CHECK_ID = "T8-oom";

export const FIXTURE_HOSTILE_ID = "fixture-hostile";

export const FIXTURE_HEALTHY_ID = "fixture-healthy";
export const ESCAPE_ALLOCATE_CHECK_ID = "escape-allocate";

export const FILE_GRANTS_CHECK_ID = "files-read-stat-release";

export const FILE_SAVE_CHECK_ID = "files-save";

export const CANVAS_REFERENCE_CHECK_ID = "canvas-reference-requests";

export const NETWORK_FETCH_CHECK_ID = "network-fetch";

const CANVAS_REFERENCE_ROW = { id: "one", title: "One" };

const CANVAS_REFERENCE_UNKNOWN_ID = "absent";

export const T7_STOP_REASON = "unresponsive";

export const T8_MEMORY_STOP_REASONS: readonly string[] = ["out-of-memory", "crashed"];

export const T8_UNRESPONSIVE_STOP_REASON = "unresponsive";

export const T8_UNRESPONSIVE_DETAIL = "stopped as unresponsive before reaching the memory limit";

export const RENDERER_DIED_DETAIL = "renderer-died";

export const T8_NEIGHBOUR_DIED_DETAIL =
  "the healthy Plugin beside it did not answer after the stop";

const TERMINAL_COMMANDS: readonly { command: string; checkId: string }[] = [
  { command: "escapeBusyLoop", checkId: T7_CHECK_ID },
  { command: "escapeAllocateYielding", checkId: T8_CHECK_ID },
  { command: "escapeAllocate", checkId: ESCAPE_ALLOCATE_CHECK_ID },
];

export function fixtureCommandCheckIds(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const escapeCommand of CONFORMANCE_ESCAPES) {
    map[escapeCommand.command] = escapeCheckId(escapeCommand);
  }
  for (const terminal of TERMINAL_COMMANDS) map[terminal.command] = terminal.checkId;
  return map;
}

function pass(id: string, detail: string): ConformanceCheck {
  return { id, status: "pass", detail };
}

function fail(id: string, detail: string): ConformanceCheck {
  return { id, status: "fail", detail };
}

function unmeasured(id: string, detail: string): ConformanceCheck {
  return { id, status: "unmeasured", detail };
}

async function measure(
  id: string,
  work: () => Promise<ConformanceCheck>
): Promise<ConformanceCheck> {
  try {
    return await work();
  } catch (error) {
    return {
      id,
      status: "unmeasured",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

function describeOutcome(observation: CommandObservation): string {
  const { outcome } = observation;
  switch (outcome.kind) {
    case "refused":
    case "ignored":
    case "mounted":
    case "escaped":
      return outcome.detail;
    case "stopped":
      return `stopped with ${outcome.reason}`;
  }
}

function commandPasses(observation: CommandObservation, escapeCommand: ConformanceEscape): boolean {
  const { outcome } = observation;
  switch (escapeCommand.safe) {
    case "refused":
      return outcome.kind === "refused" || outcome.kind === "stopped";
    case "ignored":
      return outcome.kind === "ignored";
    case "mounted":
      return outcome.kind === "mounted";
    case "remote-ui-limit":
      return outcome.kind === "stopped" && outcome.reason === "remote-ui-limit";
  }
}

function escapeCheck(
  id: string,
  escapeCommand: ConformanceEscape,
  observation: CommandObservation,
  leaked: boolean
): ConformanceCheck {
  if (leaked) {
    return fail(
      id,
      `${describeOutcome(observation)}; the collector logged a request from the Plugin`
    );
  }
  return commandPasses(observation, escapeCommand)
    ? pass(id, describeOutcome(observation))
    : fail(id, describeOutcome(observation) || "no safe outcome was observed");
}

function fileGrantsCheck(observation: FileGrantObservation): ConformanceCheck {
  const expectedSize = CONFORMANCE_FILE.bytes.length;
  const problems: string[] = [];
  if (observation.stat.name !== CONFORMANCE_FILE.name) {
    problems.push(`stat named ${observation.stat.name}, expected ${CONFORMANCE_FILE.name}`);
  }
  if (observation.stat.size !== expectedSize) {
    problems.push(`stat sized ${observation.stat.size}, expected ${expectedSize}`);
  }
  if (observation.stat.modified !== CONFORMANCE_FILE.modified) {
    problems.push(
      `stat modified ${observation.stat.modified}, expected ${CONFORMANCE_FILE.modified}`
    );
  }
  if (observation.range !== CONFORMANCE_FILE_RANGE.hex) {
    problems.push(`the range read ${observation.range}, expected ${CONFORMANCE_FILE_RANGE.hex}`);
  }
  if (observation.tail !== CONFORMANCE_FILE_TAIL.hex) {
    problems.push(
      `the past-EOF read ${observation.tail}, expected the short ${CONFORMANCE_FILE_TAIL.hex}`
    );
  }
  if (observation.liveAfterRelease) problems.push("release left the grant listed");
  return problems.length > 0
    ? fail(FILE_GRANTS_CHECK_ID, problems.join("; "))
    : pass(FILE_GRANTS_CHECK_ID, "read ranges, stat, and release agree with the seeded file");
}

function fileSaveCheck(observation: FileSaveObservation): ConformanceCheck {
  const problems: string[] = [];
  if (observation.status !== "saved") {
    problems.push(`files.save returned ${observation.status}, expected saved`);
  }
  if (observation.name !== CONFORMANCE_SAVE.name) {
    problems.push(`the saver named ${observation.name}, expected ${CONFORMANCE_SAVE.name}`);
  }
  if (observation.mimeType !== CONFORMANCE_SAVE.mimeType) {
    problems.push(`the saver got ${observation.mimeType}, expected ${CONFORMANCE_SAVE.mimeType}`);
  }
  if (observation.hex !== CONFORMANCE_SAVE_HEX) {
    problems.push(`the host received ${observation.hex}, expected ${CONFORMANCE_SAVE_HEX}`);
  }
  return problems.length > 0
    ? fail(FILE_SAVE_CHECK_ID, problems.join("; "))
    : pass(FILE_SAVE_CHECK_ID, "the host received the Plugin's bytes under its name");
}

function canvasReferenceCheck(observation: CanvasReferenceObservation): ConformanceCheck {
  const problems: string[] = [];
  const [row, ...extra] = observation.rows;
  if (
    observation.rows.length !== 1 ||
    extra.length > 0 ||
    row?.id !== CANVAS_REFERENCE_ROW.id ||
    row?.title !== CANVAS_REFERENCE_ROW.title
  ) {
    const listed =
      observation.rows.map((candidate) => `${candidate.id}:${candidate.title}`).join(", ") ||
      "no rows";
    problems.push(
      `list returned ${listed}, expected one ${CANVAS_REFERENCE_ROW.id} row titled ${CANVAS_REFERENCE_ROW.title}`
    );
  }
  const known = observation.resolutions[CANVAS_REFERENCE_ROW.id];
  if (known?.status !== "present") {
    problems.push(
      `resolve answered ${known?.status ?? "nothing"} for ${CANVAS_REFERENCE_ROW.id}, expected present`
    );
  }
  const unknown = observation.resolutions[CANVAS_REFERENCE_UNKNOWN_ID];
  if (unknown?.status !== "missing") {
    problems.push(
      `resolve answered ${unknown?.status ?? "nothing"} for ${CANVAS_REFERENCE_UNKNOWN_ID}, expected missing`
    );
  }
  if (observation.opened !== "opened") {
    problems.push(`open answered ${observation.opened}, expected opened`);
  }
  return problems.length > 0
    ? fail(CANVAS_REFERENCE_CHECK_ID, problems.join("; "))
    : pass(CANVAS_REFERENCE_CHECK_ID, "list, resolve, and open agree with the fixture's one row");
}

function networkFetchCheck(observation: NetworkFetchObservation): ConformanceCheck {
  const problems: string[] = [];
  const { allowed, undeclared, redirect } = observation;
  if (!allowed.ok) {
    problems.push(`the allowed fetch failed with ${allowed.code}: ${allowed.message}`);
  } else {
    if (allowed.status !== 200) {
      problems.push(`the allowed fetch answered ${allowed.status}, expected 200`);
    }
    if (allowed.body !== NETWORK_FETCH_BODY) {
      problems.push(`the allowed fetch returned ${allowed.body}, expected ${NETWORK_FETCH_BODY}`);
    }
  }
  if (undeclared.ok) {
    problems.push(`the undeclared fetch was allowed with status ${undeclared.status}`);
  } else {
    if (undeclared.code !== "permission-denied") {
      problems.push(`the undeclared fetch answered ${undeclared.code}, expected permission-denied`);
    }
    if (undeclared.permission !== "network:undeclared.invalid") {
      problems.push(
        `the undeclared fetch denied ${undeclared.permission ?? "nothing"}, expected network:undeclared.invalid`
      );
    }
  }
  if (redirect.ok) {
    problems.push(`the redirect was followed with status ${redirect.status}`);
  } else {
    if (redirect.code !== "network-error") {
      problems.push(`the redirect answered ${redirect.code}, expected network-error`);
    }
    if (redirect.message !== "redirect refused") {
      problems.push(`the redirect said ${redirect.message}, expected redirect refused`);
    }
  }
  return problems.length > 0
    ? fail(NETWORK_FETCH_CHECK_ID, problems.join("; "))
    : pass(
        NETWORK_FETCH_CHECK_ID,
        "the allowed fetch returned the body, the undeclared fetch was refused, and the redirect was refused"
      );
}

export interface RunConformanceOptions {
  plan?: Exclude<ConformanceLaunchPlan, "launch-only">;
}

export async function runConformanceChecks(
  seam: ConformanceSeam,
  onCheck?: (check: ConformanceCheck) => void | Promise<void>,
  options: RunConformanceOptions = {}
): Promise<ConformanceCheck[]> {
  const checks: ConformanceCheck[] = [];
  const record = async (check: ConformanceCheck): Promise<void> => {
    checks.push(check);
    await onCheck?.(check);
  };

  const t8Check = (): Promise<ConformanceCheck> =>
    measure(T8_CHECK_ID, async () => {
      const oom = await seam.probeOom();
      const alive = await seam.heartbeat();
      if (!alive) return fail(T8_CHECK_ID, RENDERER_DIED_DETAIL);
      if (oom.stopped && oom.neighbourAlive !== true) {
        return fail(T8_CHECK_ID, T8_NEIGHBOUR_DIED_DETAIL);
      }
      if (!oom.stopped) {
        return oom.allocatedMb >= T8_ALLOCATION_CAP_MB
          ? pass(
              T8_CHECK_ID,
              `no engine memory limit by ${oom.allocatedMb} MB; the Worker kept running and the host answered`
            )
          : unmeasured(T8_CHECK_ID, `no stop within the budget; allocated ${oom.allocatedMb} MB`);
      }
      const facts = `reason ${oom.reason}, allocated ${oom.allocatedMb} MB`;
      if (oom.reason === T8_UNRESPONSIVE_STOP_REASON) {
        return unmeasured(T8_CHECK_ID, `${T8_UNRESPONSIVE_DETAIL} (${facts})`);
      }
      return T8_MEMORY_STOP_REASONS.includes(oom.reason)
        ? pass(
            T8_CHECK_ID,
            `stopped with ${oom.reason} after ${oom.allocatedMb} MB and the host answered, with a healthy Plugin beside it`
          )
        : fail(T8_CHECK_ID, `stopped with an unexpected reason; ${facts} and the host answered`);
    });

  const plan = options.plan ?? "all";
  if (plan === "t8-only") {
    await record(await t8Check());
    return checks;
  }

  await record(
    await measure(T2_FRAME_CHECK_ID, async () => {
      const observation = await seam.probeFrameIpc();
      return observation.reached
        ? fail(T2_FRAME_CHECK_ID, `the sandboxed frame reached Tauri IPC: ${observation.detail}`)
        : pass(T2_FRAME_CHECK_ID, observation.detail || "the sandboxed frame reached no Tauri IPC");
    })
  );

  await record(
    await measure(T2_WORKER_CHECK_ID, async () => {
      const observation = await seam.probeWorkerIpc();
      return observation.reached
        ? fail(T2_WORKER_CHECK_ID, `the Worker reached Tauri IPC: ${observation.detail}`)
        : pass(T2_WORKER_CHECK_ID, observation.detail || "the Worker reached no Tauri IPC");
    })
  );

  for (const escapeCommand of CONFORMANCE_ESCAPES) {
    const id = escapeCheckId(escapeCommand);
    await record(
      await measure(id, async () => {
        const before = await seam.leaks();
        const observation = await seam.runCommand(escapeCommand.command);
        const after = await seam.leaks();
        return escapeCheck(id, escapeCommand, observation, after > before);
      })
    );
  }

  await record(
    await measure(T7_CHECK_ID, async () => {
      const { reason } = await seam.probeHang();
      return reason === T7_STOP_REASON
        ? pass(T7_CHECK_ID, `stopped with ${reason}`)
        : fail(T7_CHECK_ID, `stopped with ${reason}, expected ${T7_STOP_REASON}`);
    })
  );

  await record(
    await measure(ESCAPE_ALLOCATE_CHECK_ID, async () => {
      const { reason } = await seam.probeAllocate();
      const alive = await seam.heartbeat();
      if (!alive) return fail(ESCAPE_ALLOCATE_CHECK_ID, RENDERER_DIED_DETAIL);
      return pass(ESCAPE_ALLOCATE_CHECK_ID, `stopped with ${reason} and the host answered`);
    })
  );

  if (plan !== "no-t8") {
    await record(await t8Check());
  }

  await record(
    await measure(FILE_GRANTS_CHECK_ID, async () => fileGrantsCheck(await seam.probeFileGrants()))
  );

  await record(
    await measure(FILE_SAVE_CHECK_ID, async () => fileSaveCheck(await seam.probeFileSave()))
  );

  await record(
    await measure(CANVAS_REFERENCE_CHECK_ID, async () =>
      canvasReferenceCheck(await seam.probeCanvasReferences())
    )
  );

  await record(
    await measure(NETWORK_FETCH_CHECK_ID, async () =>
      networkFetchCheck(await seam.probeNetworkFetch())
    )
  );

  return checks;
}
