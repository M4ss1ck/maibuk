import type { UpdatePhase } from "@/features/update/types";

export function updateProgressPercent(state: UpdatePhase): number | null {
  if (state.phase !== "downloading" || !state.total) return null;
  return Math.min(100, (state.received / state.total) * 100);
}
