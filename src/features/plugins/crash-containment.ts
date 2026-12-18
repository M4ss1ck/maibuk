import { toast } from "@/components/ui/Toast";
import { disablePlugin, getPluginApproval, savePluginApproval } from "@/features/plugins/approvals";
import { cancelPluginSystemNotifications } from "@/features/plugins/handlers";
import { getKnownPlugin } from "@/features/plugins/known";
import i18n from "@/i18n";

export const PLUGIN_BLAME_WINDOW_MS = 10_000;

export interface DeathRecordBridge {
  take(): string | null;
}

export function androidDeathRecordBridge(): DeathRecordBridge | undefined {
  return (globalThis.window as { MaibukDeathRecord?: DeathRecordBridge } | undefined)
    ?.MaibukDeathRecord;
}

const takenDeathRecords = new WeakMap<DeathRecordBridge, string | null>();

export function takeDeathRecordOnce(bridge: DeathRecordBridge): string | null {
  const cached = takenDeathRecords.get(bridge);
  if (cached !== undefined) return cached;
  let raw: unknown = null;
  try {
    raw = bridge.take();
  } catch {
    raw = null;
  }
  const record = typeof raw === "string" ? raw : null;
  takenDeathRecords.set(bridge, record);
  return record;
}

interface DeathRecordPlugin {
  pluginId: string;
  lastActivityAt: number;
}

interface DeathRecord {
  at: number;
  foreground: boolean;
  plugins: DeathRecordPlugin[];
}

function isDeathRecordPlugin(value: unknown): value is DeathRecordPlugin {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.pluginId === "string" && typeof record.lastActivityAt === "number";
}

function parseDeathRecord(raw: string): DeathRecord | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.at !== "number" || typeof record.foreground !== "boolean") return null;
    const plugins = Array.isArray(record.plugins) ? record.plugins.filter(isDeathRecordPlugin) : [];
    return { at: record.at, foreground: record.foreground, plugins };
  } catch {
    return null;
  }
}

export function applyDeathRecord(
  options: { bridge?: () => DeathRecordBridge | undefined } = {}
): void {
  const bridge = options.bridge ?? androidDeathRecordBridge;
  const deathRecord = bridge();
  if (!deathRecord) return;
  const raw = takeDeathRecordOnce(deathRecord);
  if (raw === null) return;
  const record = parseDeathRecord(raw);
  if (record === null || !record.foreground) return;

  const names: string[] = [];
  for (const plugin of record.plugins) {
    if (record.at - plugin.lastActivityAt > PLUGIN_BLAME_WINDOW_MS) continue;
    const approval = getPluginApproval(plugin.pluginId);
    if (!approval || !approval.enabled) continue;
    savePluginApproval(disablePlugin(approval));
    void cancelPluginSystemNotifications(plugin.pluginId);
    names.push(getKnownPlugin(plugin.pluginId)?.manifest.name ?? plugin.pluginId);
  }

  if (names.length > 0) {
    toast.error(i18n.t("plugins.outOfMemory.disabled", { names: names.join(", ") }), {
      durationMs: null,
      action: { label: i18n.t("plugins.openSettings"), to: "/settings#plugins" },
    });
    return;
  }
  toast.error(i18n.t("plugins.outOfMemory.restarted"), { durationMs: null });
}
