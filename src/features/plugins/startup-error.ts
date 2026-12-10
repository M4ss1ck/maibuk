import type { PluginActivationRefusal } from "@/features/plugins/types";

export function startupErrorValue(refusal: PluginActivationRefusal): string | null {
  if (refusal.code === "review-required" || refusal.code === "not-installed") return null;
  if ("message" in refusal && typeof refusal.message === "string" && refusal.message.length > 0) {
    return refusal.message;
  }
  return refusal.code;
}
