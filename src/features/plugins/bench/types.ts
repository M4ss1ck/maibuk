import type { PluginApproval } from "@/features/plugins/types";

export type PluginsBenchMode =
  | "launch"
  | "startToReady"
  | "commandToEffect"
  | "remoteUiEcho"
  | "remoteUiBurst";

export interface PluginsBenchStartTarget {
  pluginId: string;
  pageId: string;
}

export interface PluginsBenchSeed {
  mode: PluginsBenchMode;
  samples: number;
  collectorUrl: string;
  approvals: PluginApproval[];
  startToReady?: PluginsBenchStartTarget;
  echoText?: string;
  stampShortcut?: string;
}

function isMode(value: unknown): value is PluginsBenchMode {
  return (
    value === "launch" ||
    value === "startToReady" ||
    value === "commandToEffect" ||
    value === "remoteUiEcho" ||
    value === "remoteUiBurst"
  );
}

export function isPluginsBenchSeed(value: unknown): value is PluginsBenchSeed {
  if (typeof value !== "object" || value === null) return false;
  const seed = value as Record<string, unknown>;
  return (
    isMode(seed.mode) &&
    typeof seed.samples === "number" &&
    Number.isInteger(seed.samples) &&
    seed.samples >= 1 &&
    typeof seed.collectorUrl === "string" &&
    Array.isArray(seed.approvals)
  );
}
