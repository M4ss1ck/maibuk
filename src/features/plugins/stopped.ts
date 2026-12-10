import { getPluginApproval } from "@/features/plugins/approvals";
import { startupErrorValue } from "@/features/plugins/startup-error";
import { hasStopMessage } from "@/features/plugins/stop-messages";
import type { PluginLifecycle, StoppedPlugin } from "@/features/plugins/types";

export type { StoppedPlugin, StoppedPluginReason } from "@/features/plugins/types";

const SETTINGS_ONLY_REFUSALS = new Set(["data-newer", "incompatible", "manifest-invalid"]);

function refused(startupError: string): StoppedPlugin {
  return {
    reason: { kind: "refusal", startupError },
    action: SETTINGS_ONLY_REFUSALS.has(startupError) ? "review" : "tryAgain",
  };
}

export function readStoppedPlugin(
  lifecycle: PluginLifecycle | null,
  pluginId: string
): StoppedPlugin | null {
  if (lifecycle === null) return null;
  const approval = getPluginApproval(pluginId);
  if (!approval?.enabled) return null;
  const state = lifecycle.state(pluginId);
  if (state === null) {
    const refusal = lifecycle.launchRefusal(pluginId);
    return refusal === null ? null : { ...refused(refusal.code), action: "review" };
  }
  if (state.status !== "stopped") return null;
  if (state.reason !== null) {
    return hasStopMessage(state.reason)
      ? { reason: { kind: "limit", reason: state.reason }, action: "tryAgain" }
      : null;
  }
  if (state.refusal !== null) {
    if (state.refusal.code === "review-required") {
      return { reason: { kind: "review" }, action: "review" };
    }
    const startupError = startupErrorValue(state.refusal);
    return startupError === null ? null : refused(startupError);
  }
  return approval.startupError === undefined || approval.startupError === "startup-timeout"
    ? null
    : refused(approval.startupError);
}
