import type { BundleType, UpdateFailureReason } from "@/lib/platform/types";

export type UpdatePhase =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "downloading"; received: number; total?: number }
  | { phase: "installed"; notSaved?: boolean }
  | { phase: "downloaded"; notSaved?: boolean }
  | { phase: "restarting" }
  | { phase: "failed"; reason: UpdateFailureReason };

export type { BundleType, UpdateFailureReason };
